//! The winit loop: the window, the GPU, the loading screen (pipelines first, then the card atlas), the play scene,
//! input (mouse and touch), the frame cap and the frame-time statistics.

use crate::autoplay::{Autoplay, Mode};
use crate::game::{new_run, with_bench_board, Game};
use crate::platform::{self, log, now_ms, Config, Pending};
use crate::rooms::RoomHost;
use md_render::layout::Rect;
use md_render::renderer::is_software_adapter;
use md_render::{atlas, hud, srgb, CardInstance, Renderer, UiInstance};
use std::sync::Arc;
use winit::application::ApplicationHandler;
use winit::event::{ElementState, MouseButton, TouchPhase, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow};
use winit::window::{Window, WindowId};

/// Natively the loop is capped at this rate (no uncapped frame loops on the shared machine); the web runs on rAF.
const FRAME_MS: f64 = 1000.0 / 60.0;
/// The bench skips its first frames (the board dealing, caches warming).
const BENCH_WARM_MS: f64 = 1500.0;

pub struct Gpu {
    surface: wgpu::Surface<'static>,
    device: wgpu::Device,
    queue: wgpu::Queue,
    config: wgpu::SurfaceConfiguration,
    adapter: String,
}

async fn init_gpu(desc: wgpu::InstanceDescriptor, window: Arc<Window>, cfg: Config) -> Result<Gpu, String> {
    #[cfg(target_arch = "wasm32")]
    let instance = if cfg.backend == "gl" { wgpu::Instance::new(desc) } else { wgpu::util::new_instance_with_webgpu_detection(desc).await };
    #[cfg(not(target_arch = "wasm32"))]
    let instance = wgpu::Instance::new(desc);
    let surface = instance.create_surface(window.clone()).map_err(|e| format!("surface: {e}"))?;
    let adapter = instance
        .request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: Some(&surface),
            ..Default::default()
        })
        .await
        .map_err(|e| format!("adapter: {e}"))?;
    let info = adapter.get_info();
    let adapter_line = format!("{} ({:?}, {:?}, driver {} {})", info.name, info.backend, info.device_type, info.driver, info.driver_info);
    log(&format!("ADAPTER {adapter_line} at {:.0} ms", now_ms()));
    if let Some(want) = &cfg.require_gpu {
        if is_software_adapter(&info) || !info.name.to_ascii_lowercase().contains(&want.to_ascii_lowercase()) {
            return Err(format!("ADAPTER REFUSED: wanted one named *{want}*, got {adapter_line}"));
        }
    }
    let (device, queue) = adapter
        .request_device(&wgpu::DeviceDescriptor {
            label: Some("md-app"),
            required_limits: wgpu::Limits::downlevel_webgl2_defaults().using_resolution(adapter.limits()),
            ..Default::default()
        })
        .await
        .map_err(|e| format!("device: {e}"))?;
    let size = window.inner_size();
    let (w, h) = (size.width.max(1), size.height.max(1));
    let mut config = surface.get_default_config(&adapter, w, h).ok_or("surface not supported by the adapter")?;
    let caps = surface.get_capabilities(&adapter);
    if let Some(srgb) = caps.formats.iter().find(|f| f.is_srgb()) {
        config.format = *srgb;
    }
    config.present_mode = wgpu::PresentMode::AutoVsync;
    surface.configure(&device, &config);
    log(&format!("SURFACE {:?} {}x{}", config.format, config.width, config.height));
    Ok(Gpu { surface, device, queue, config, adapter: adapter_line })
}

#[derive(Default)]
struct FrameStats {
    /// The frame's own work: rules update, instance build and upload, encoding and submit.
    work: Vec<f64>,
    /// Acquiring the next swap-chain image and presenting it (on Xvfb this is a copy back to the X server).
    present: Vec<f64>,
    /// The part of `work` spent in the test player and md-core (actions and the re-read after them).
    rules: Vec<f64>,
    interval: Vec<f64>,
    since: f64,
}

fn percentile(values: &[f64], p: f64) -> f64 {
    if values.is_empty() {
        return 0.0;
    }
    let mut v = values.to_vec();
    v.sort_by(|a, b| a.total_cmp(b));
    v[((v.len() as f64 - 1.0) * p).round() as usize]
}

enum Loading {
    /// Waiting for the adapter and device.
    Gpu(Pending<Gpu>),
    /// Pipelines built and warmed; the atlas is on its way.
    Atlas(Pending<Vec<u8>>),
    /// The atlas bytes are here; the next frame decodes them (one frame shows "preparing" first).
    Decode(Vec<u8>),
    Done,
}

pub struct App {
    cfg: Config,
    window: Option<Arc<Window>>,
    gpu: Option<Gpu>,
    renderer: Option<Renderer>,
    loading: Option<Loading>,
    game: Option<Game>,
    rooms: RoomHost,
    autoplay: Option<Autoplay>,
    cursor: (f32, f32),
    cards: Vec<CardInstance>,
    ui: Vec<UiInstance>,
    last_frame: f64,
    next_frame: f64,
    play_started: f64,
    first_frame_logged: bool,
    stats: FrameStats,
    bench_reported: bool,
    done_at: Option<f64>,
    failed: Option<String>,
}

impl App {
    pub fn new(cfg: Config) -> Self {
        App {
            rooms: RoomHost::new(cfg.room.clone()),
            cfg,
            window: None,
            gpu: None,
            renderer: None,
            loading: None,
            game: None,
            autoplay: None,
            cursor: (0.0, 0.0),
            cards: Vec::new(),
            ui: Vec::new(),
            last_frame: now_ms(),
            next_frame: 0.0,
            play_started: 0.0,
            first_frame_logged: false,
            stats: FrameStats::default(),
            bench_reported: false,
            done_at: None,
            failed: None,
        }
    }

    fn fail(&mut self, message: String) {
        log(&format!("FATAL {message}"));
        self.failed = Some(message);
        platform::exit(3);
    }

    fn bar_height(h: f32) -> f32 {
        (h * 0.075).clamp(36.0, 96.0)
    }

    /// Steps the loading screen: GPU, then pipelines and warm-up, then the atlas, then the run.
    fn step_loading(&mut self) {
        let Some(loading) = self.loading.take() else { return };
        self.loading = Some(match loading {
            Loading::Gpu(slot) => {
                let ready = slot.borrow_mut().take();
                match ready {
                    None => Loading::Gpu(slot),
                    Some(Err(e)) => return self.fail(e),
                    Some(Ok(gpu)) => {
                        let t = now_ms();
                        let mut renderer = Renderer::new(&gpu.device, &gpu.queue, gpu.config.format);
                        renderer.warm_up(&gpu.device, &gpu.queue);
                        log(&format!("LOADING pipelines built and warmed in {:.1} ms", now_ms() - t));
                        self.renderer = Some(renderer);
                        self.rooms.begin(&gpu.device, &gpu.queue, gpu.config.format);
                        self.gpu = Some(gpu);
                        Loading::Atlas(platform::load_bytes(&self.cfg.atlas))
                    }
                }
            }
            Loading::Atlas(slot) => {
                let ready = slot.borrow_mut().take();
                match ready {
                    None => Loading::Atlas(slot),
                    Some(Err(e)) => return self.fail(format!("atlas: {e} (bake it: rust/md-app/web/build.sh)")),
                    Some(Ok(bytes)) => {
                        log(&format!("LOADING atlas fetched ({} bytes) at {:.0} ms", bytes.len(), now_ms()));
                        Loading::Decode(bytes)
                    }
                }
            }
            Loading::Decode(bytes) => {
                let gpu = self.gpu.as_ref().unwrap();
                match self.rooms.load(&gpu.device, &gpu.queue, (gpu.config.width, gpu.config.height)) {
                    Ok(true) => {}
                    Ok(false) => {
                        self.loading = Some(Loading::Decode(bytes));
                        return;
                    }
                    Err(e) => return self.fail(e),
                }
                let t = now_ms();
                let image = match atlas::decode_png(&bytes) {
                    Ok(image) => image,
                    Err(e) => return self.fail(format!("atlas: {e}")),
                };
                let decoded = now_ms();
                let (gpu, renderer) = (self.gpu.as_ref().unwrap(), self.renderer.as_mut().unwrap());
                renderer.set_atlas(&gpu.device, &gpu.queue, &image);
                log(&format!("LOADING atlas: png decoded in {:.1} ms, mips built and uploaded in {:.1} ms", decoded - t, now_ms() - decoded));
                let run = match new_run(self.cfg.seed) {
                    Ok(run) => run,
                    Err(e) => return self.fail(format!("md-core refused the run: {e}")),
                };
                let run = match self.cfg.bench_pairs {
                    Some(pairs) => with_bench_board(run, pairs),
                    None => run,
                };
                self.game = Some(Game::new(run));
                self.autoplay = match self.cfg.autoplay.as_deref() {
                    Some("slice") => Some(Autoplay::new(Mode::Slice)),
                    Some("bench") => Some(Autoplay::new(Mode::Bench)),
                    _ => None,
                };
                self.play_started = now_ms();
                log(&format!("STARTUP play at {:.0} ms", self.play_started));
                Loading::Done
            }
            Loading::Done => Loading::Done,
        });
        if matches!(self.loading, Some(Loading::Done)) {
            self.loading = None;
        }
    }

    fn loading_quads(&mut self, w: f32, h: f32) {
        self.ui.clear();
        let px = ((h * 0.05 / 8.0).floor() * 8.0).max(16.0);
        hud::text_centered(&mut self.ui, w / 2.0, h * 0.38, px, srgb(240, 196, 110, 255), "MEMORY DUNGEON");
        let (label, progress) = match &self.loading {
            Some(Loading::Gpu(_)) => ("OPENING THE GPU", 0.1),
            Some(Loading::Atlas(_)) => ("LOADING CARD ART", 0.5),
            Some(Loading::Decode(_)) => ("PREPARING THE CARDS", 0.85),
            _ => ("", 1.0),
        };
        let small = (px / 2.0).max(8.0).round();
        hud::text_centered(&mut self.ui, w / 2.0, h * 0.38 + px * 2.0, small, srgb(200, 190, 170, 255), label);
        let (bw, bh) = (w * 0.4, small * 0.75);
        let (bx, by) = ((w - bw) / 2.0, h * 0.38 + px * 2.0 + small * 2.0);
        hud::rect(&mut self.ui, bx, by, bw, bh, srgb(40, 34, 44, 255));
        hud::rect(&mut self.ui, bx, by, bw * progress, bh, srgb(200, 150, 70, 255));
    }

    fn frame(&mut self) {
        let now = now_ms();
        let dt = (now - self.last_frame).clamp(0.0, 100.0);
        let interval = now - self.last_frame;
        self.last_frame = now;
        self.step_loading();
        if self.failed.is_some() {
            return;
        }
        let Some(gpu) = self.gpu.as_ref() else { return };
        let t0 = now_ms();
        let (w, h) = (gpu.config.width as f32, gpu.config.height as f32);
        let mut measuring = false;
        let mut rules_ms = 0.0;
        if let Some(game) = self.game.as_mut() {
            let held = match self.autoplay.as_mut() {
                Some(auto) => auto.update(game, dt),
                None => false,
            };
            game.update(dt, !held);
            rules_ms = now_ms() - t0;
            let bar = Self::bar_height(h);
            let banner = (bar * 0.42 / 8.0).floor().max(2.0) * 8.0 * 2.8;
            game.set_frame(Rect { x: 12.0, y: bar + 8.0, w: w - 24.0, h: (h - bar - banner - 16.0).max(1.0) });
            game.card_instances(&mut self.cards);
            game.hud_quads(&mut self.ui, w, h, bar);
            measuring = self.cfg.bench_pairs.is_some() && now - self.play_started > BENCH_WARM_MS && !self.bench_reported;
        } else {
            self.cards.clear();
            self.loading_quads(w, h);
        }
        let pixels_per_point = self.window.as_ref().map_or(1.0, |w| w.scale_factor()) as f32;
        self.rooms.update(now, dt, (w, h), pixels_per_point, self.cursor, self.game.as_ref(), &mut self.cards, &mut self.ui);
        let (Some(gpu), Some(renderer)) = (self.gpu.as_mut(), self.renderer.as_mut()) else { return };
        renderer.set_cards(&gpu.device, &gpu.queue, &self.cards);
        renderer.set_ui(&gpu.device, &gpu.queue, &self.ui);
        let t_built = now_ms();
        let frame = match gpu.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(f) | wgpu::CurrentSurfaceTexture::Suboptimal(f) => f,
            wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost => {
                gpu.surface.configure(&gpu.device, &gpu.config);
                return;
            }
            _ => return,
        };
        let t_acquired = now_ms();
        let view = frame.texture.create_view(&Default::default());
        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        let room_drawn = self.rooms.draw(&gpu.device, &gpu.queue, &mut encoder, &view);
        renderer.keep_background(room_drawn);
        renderer.render(&gpu.queue, &mut encoder, &view, (gpu.config.width, gpu.config.height), (now / 1000.0) as f32, wgpu::Color { r: 0.012, g: 0.010, b: 0.018, a: 1.0 });
        gpu.queue.submit([encoder.finish()]);
        let t_submitted = now_ms();
        gpu.queue.present(frame);
        let t_end = now_ms();
        if !self.first_frame_logged {
            self.first_frame_logged = true;
            log(&format!("STARTUP first frame at {:.0} ms", t_end));
        }
        if measuring {
            if self.stats.work.is_empty() {
                self.stats.since = now;
            }
            self.stats.work.push((t_built - t0) + (t_submitted - t_acquired));
            self.stats.rules.push(rules_ms);
            self.stats.present.push((t_acquired - t_built) + (t_end - t_submitted));
            self.stats.interval.push(interval);
            if now - self.stats.since >= self.cfg.bench_seconds * 1000.0 {
                self.report_bench();
            }
        }
        self.check_done(now);
    }

    fn report_bench(&mut self) {
        self.bench_reported = true;
        let (game, gpu) = (self.game.as_ref().unwrap(), self.gpu.as_ref().unwrap());
        let s = &self.stats;
        log(&format!(
            "BENCH pairs={} cards={} frames={} cpu_ms_p50={:.3} cpu_ms_p95={:.3} rules_ms_p50={:.3} rules_ms_p95={:.3} rules_ms_max={:.3} present_ms_p50={:.3} present_ms_p95={:.3} interval_ms_p50={:.2} interval_ms_p95={:.2} matches={} size={}x{} adapter=\"{}\"",
            self.cfg.bench_pairs.unwrap_or(0),
            game.cards.len(),
            s.work.len(),
            percentile(&s.work, 0.5),
            percentile(&s.work, 0.95),
            percentile(&s.rules, 0.5),
            percentile(&s.rules, 0.95),
            percentile(&s.rules, 1.0),
            percentile(&s.present, 0.5),
            percentile(&s.present, 0.95),
            percentile(&s.interval, 0.5),
            percentile(&s.interval, 0.95),
            game.matches_total,
            gpu.config.width,
            gpu.config.height,
            gpu.adapter,
        ));
        log(&format!("SHOT bench-{}", self.cfg.bench_pairs.unwrap_or(0)));
        self.done_at = Some(now_ms());
    }

    fn check_done(&mut self, now: f64) {
        if self.done_at.is_none() {
            if let (Some(auto), Some(game)) = (self.autoplay.as_ref(), self.game.as_ref()) {
                if auto.done && auto.hold_ms <= 0.0 && self.cfg.bench_pairs.is_none() {
                    log(&format!(
                        "SLICE DONE floor={} floors_cleared={} matches={} misses={} misses_charged={} bank={}/{}",
                        game.hud.floor, game.floors_cleared, game.matches_total, game.misses_total, game.misses_charged, game.hud.misses, game.hud.miss_cap
                    ));
                    self.done_at = Some(now);
                }
            }
        }
        if let Some(at) = self.done_at {
            // Long enough for a screenshot of the last frame.
            if now - at > 1500.0 {
                platform::exit(0);
            }
        }
    }

    fn tap(&mut self, x: f32, y: f32) {
        if let Some(game) = self.game.as_mut() {
            game.tap(x, y);
        }
    }
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        #[allow(unused_mut)]
        let mut attrs = Window::default_attributes()
            .with_title("Memory Dungeon")
            .with_inner_size(winit::dpi::PhysicalSize::new(self.cfg.width, self.cfg.height));
        #[cfg(target_arch = "wasm32")]
        {
            use wasm_bindgen::JsCast;
            use winit::platform::web::WindowAttributesExtWebSys;
            let canvas = web_sys::window()
                .and_then(|w| w.document())
                .and_then(|d| d.get_element_by_id("md-canvas"))
                .and_then(|e| e.dyn_into::<web_sys::HtmlCanvasElement>().ok());
            attrs = attrs.with_canvas(canvas).with_prevent_default(true);
        }
        let window = match event_loop.create_window(attrs) {
            Ok(w) => Arc::new(w),
            Err(e) => return self.fail(format!("window: {e}")),
        };
        self.window = Some(window.clone());
        #[cfg(not(target_arch = "wasm32"))]
        let mut desc = wgpu::InstanceDescriptor::new_with_display_handle(Box::new(event_loop.owned_display_handle()));
        #[cfg(target_arch = "wasm32")]
        let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
        desc.backends = match self.cfg.backend.as_str() {
            "vulkan" => wgpu::Backends::VULKAN,
            "gl" => wgpu::Backends::GL,
            "webgpu" => wgpu::Backends::BROWSER_WEBGPU,
            _ => wgpu::Backends::all(),
        };
        let slot = platform::pending();
        #[cfg(not(target_arch = "wasm32"))]
        {
            *slot.borrow_mut() = Some(pollster::block_on(init_gpu(desc, window, self.cfg.clone())));
        }
        #[cfg(target_arch = "wasm32")]
        {
            let fill = slot.clone();
            let cfg = self.cfg.clone();
            wasm_bindgen_futures::spawn_local(async move {
                *fill.borrow_mut() = Some(init_gpu(desc, window, cfg).await);
            });
        }
        self.loading = Some(Loading::Gpu(slot));
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::Resized(size) => {
                if let Some(gpu) = self.gpu.as_mut() {
                    if size.width > 0 && size.height > 0 {
                        gpu.config.width = size.width;
                        gpu.config.height = size.height;
                        gpu.surface.configure(&gpu.device, &gpu.config);
                    }
                }
            }
            WindowEvent::CursorMoved { position, .. } => self.cursor = (position.x as f32, position.y as f32),
            WindowEvent::MouseInput { state: ElementState::Pressed, button: MouseButton::Left, .. } => {
                let (x, y) = self.cursor;
                self.tap(x, y);
            }
            WindowEvent::Touch(touch) if touch.phase == TouchPhase::Started => {
                self.tap(touch.location.x as f32, touch.location.y as f32);
            }
            WindowEvent::RedrawRequested => self.frame(),
            _ => {}
        }
    }

    fn about_to_wait(&mut self, event_loop: &ActiveEventLoop) {
        let Some(window) = self.window.as_ref() else { return };
        if cfg!(target_arch = "wasm32") {
            window.request_redraw();
            event_loop.set_control_flow(ControlFlow::Wait);
            return;
        }
        let now = now_ms();
        if now >= self.next_frame {
            window.request_redraw();
            self.next_frame = (self.next_frame + FRAME_MS).max(now);
        }
        #[cfg(not(target_arch = "wasm32"))]
        {
            let wait = std::time::Duration::from_secs_f64(((self.next_frame - now).max(0.0)) / 1000.0);
            event_loop.set_control_flow(ControlFlow::WaitUntil(std::time::Instant::now() + wait));
        }
    }
}
