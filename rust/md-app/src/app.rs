//! The winit loop: the window, the GPU, the loading screen (pipelines first, then the card atlas), the play scene,
//! input (mouse and touch), the frame cap and the frame-time statistics.

use crate::access;
use crate::autoplay::{Autoplay, Mode};
use crate::cards::{gallery, paint};
use crate::game::{new_run, with_bench_board, Game};
use crate::menus::key_code_name;
use crate::shell::{Key, Shell};
use crate::platform::{self, log, now_ms, Config, Pending};
use crate::keeper::Keeper;
use crate::rooms::RoomHost;
use md_render::cards::sheet::Sheet;
use crate::sound::Sound;
use md_render::renderer::is_software_adapter;
use md_render::{atlas, hud, srgb, CardInstance, Renderer, UiInstance};
use std::sync::Arc;
use winit::application::ApplicationHandler;
use winit::event::{ElementState, MouseButton, MouseScrollDelta, TouchPhase, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow};
use winit::keyboard::{Key as WinitKey, NamedKey};
use winit::window::{Window, WindowId};

/// Natively the loop is capped at this rate (no uncapped frame loops on the shared machine); the web runs on rAF.
const FRAME_MS: f64 = 1000.0 / 60.0;
/// The bench skips its first frames (the board dealing, caches warming).
const BENCH_WARM_MS: f64 = 1500.0;
/// How long a frame may decode rooms: behind the menu, which has to answer meanwhile, and while a run waits for them.
const ROOMS_BEHIND_MS: f64 = 8.0;
const ROOMS_WAITED_MS: f64 = 100.0;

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
    /// Pipelines built and warmed; the card atlas, the UI art, the fonts, the cards' marks and a hall room, if one was
    /// asked for, are on their way.
    Assets(Vec<Pending<Vec<u8>>>),
    /// They are here; the next frame decodes them (one frame shows "preparing" first).
    Decode(Vec<Vec<u8>>),
    Done,
}

pub struct App {
    cfg: Config,
    window: Option<Arc<Window>>,
    gpu: Option<Gpu>,
    renderer: Option<Renderer>,
    loading: Option<Loading>,
    shell: Option<Shell>,
    /// The sound while it loads; then the shell has it.
    sound: Sound,
    rooms: RoomHost,
    pad: crate::pad::Pad,
    access: Option<access::Access>,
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
            pad: Default::default(),
            access: None,
            sound: Sound::open(&cfg.sounds, platform::music_key(cfg.autoplay.is_none(), cfg.save_dir.as_deref())),
            cfg,
            window: None,
            gpu: None,
            renderer: None,
            loading: None,
            shell: None,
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

    fn sound(&mut self) -> &mut Sound {
        self.shell.as_mut().map_or(&mut self.sound, |shell| &mut shell.sound)
    }

    fn fail(&mut self, message: String) {
        log(&format!("FATAL {message}"));
        self.failed = Some(message);
        platform::exit(3);
    }

    /// Device pixels per design pixel. On the web it is read off the canvas, not `devicePixelRatio`: the two disagree
    /// where a browser emulates a phone, and the canvas is what is drawn on.
    fn scale(&self, width: f32) -> f32 {
        if self.cfg.scale > 0.0 {
            return self.cfg.scale;
        }
        match platform::canvas_css_width() {
            Some(css) if css > 0.0 => width / css,
            _ => self.window.as_ref().map_or(1.0, |w| w.scale_factor() as f32),
        }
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
                    Some(Ok(mut gpu)) => {
                        // A resize that came while the adapter was being asked for.
                        if let Some(size) = self.window.as_ref().map(|w| w.inner_size()).filter(|s| s.width > 0 && s.height > 0) {
                            (gpu.config.width, gpu.config.height) = (size.width, size.height);
                            gpu.surface.configure(&gpu.device, &gpu.config);
                        }
                        let t = now_ms();
                        let mut renderer = Renderer::new(&gpu.device, &gpu.queue, gpu.config.format);
                        renderer.warm_up(&gpu.device, &gpu.queue);
                        log(&format!("LOADING pipelines built and warmed in {:.1} ms", now_ms() - t));
                        self.renderer = Some(renderer);
                        self.rooms.begin(&gpu.device, &gpu.queue, gpu.config.format);
                        self.gpu = Some(gpu);
                        let hall = self.cfg.hall.as_ref().map(|room| format!("hall/{room}.json"));
                        let names = ["cards-atlas.png", "ui-art.png", "ui-fonts.bin", "card-marks.pack"].map(str::to_string);
                        Loading::Assets(names.into_iter().chain(hall).map(|name| platform::load_bytes(&format!("{}/{name}", self.cfg.assets))).collect())
                    }
                }
            }
            Loading::Assets(slots) => {
                if slots.iter().any(|slot| slot.borrow().is_none()) {
                    Loading::Assets(slots)
                } else {
                    let mut bytes = Vec::new();
                    for slot in &slots {
                        match slot.borrow_mut().take() {
                            Some(Ok(asset)) => bytes.push(asset),
                            Some(Err(e)) => return self.fail(format!("asset: {e} (bake it: rust/md-app/web/build.sh)")),
                            None => {}
                        }
                    }
                    log(&format!("LOADING assets fetched ({} bytes) at {:.0} ms", bytes.iter().map(Vec::len).sum::<usize>(), now_ms()));
                    Loading::Decode(bytes)
                }
            }
            Loading::Decode(bytes) => {
                let gpu = self.gpu.as_ref().unwrap();
                // The bench and the room viewer open on a run, so they wait for the rooms here; the menu does not.
                if (self.cfg.bench_pairs.is_some() || self.rooms.is_viewer()) && !self.rooms.ready() {
                    match self.rooms.load_for(&gpu.device, &gpu.queue, (gpu.config.width, gpu.config.height), ROOMS_WAITED_MS) {
                        Ok(()) => self.loading = Some(Loading::Decode(bytes)),
                        Err(e) => self.fail(e),
                    }
                    return;
                }
                let t = now_ms();
                let decoded = atlas::decode_png(&bytes[0]).and_then(|cards| {
                    Ok((cards, atlas::decode_png(&bytes[1])?, md_ui::Fonts::from_pack(&bytes[2])?, Sheet::read(&bytes[3])?))
                });
                let (cards, art, fonts, (sheet, marks)) = match decoded {
                    Ok(all) => all,
                    Err(e) => return self.fail(format!("asset: {e}")),
                };
                let decoded = now_ms();
                let (gpu, renderer) = (self.gpu.as_ref().unwrap(), self.renderer.as_mut().unwrap());
                renderer.set_atlas(&gpu.device, &gpu.queue, &cards);
                renderer.set_marks(&gpu.device, &gpu.queue, &marks);
                paint::keep_sheet(sheet);
                renderer.set_ui_art(&gpu.device, &gpu.queue, &art);
                log(&format!("LOADING art and fonts decoded in {:.1} ms, mips built and uploaded in {:.1} ms", decoded - t, now_ms() - decoded));
                // The test player, the bench, the galleries and the room viewer leave the player's own profile alone.
                let testing = self.cfg.autoplay.is_some() || self.cfg.bench_pairs.is_some() || self.rooms.is_viewer() || self.cfg.marks || self.cfg.save.is_some() || bytes.len() > 4;
                let keeper = if testing { Keeper::in_memory() } else { Keeper::open(self.cfg.save_dir.as_deref()) };
                let language = Some(self.cfg.language.clone()).filter(|id| !id.is_empty()).or_else(|| keeper.language());
                let seed = self.cfg.seed.or(testing.then_some(1.0));
                let mut shell = Shell::new(fonts, keeper, seed);
                if let Some(path) = &self.cfg.save {
                    shell.load_save(platform::load_bytes(path));
                }
                shell.sound = std::mem::replace(&mut self.sound, Sound::silent());
                shell.apply_sound_settings();
                shell.set_language(language.as_deref().unwrap_or("en"));
                // The bench and the room viewer open on a run, not on the menu.
                if let Some(file) = bytes.get(4) {
                    match gallery::hall_step(file, self.cfg.hall_step) {
                        Ok(run) => shell.play(Game::new(run)),
                        Err(e) => return self.fail(format!("hall room: {e}")),
                    }
                } else if self.cfg.marks {
                    match new_run(seed.unwrap_or(1.0)) {
                        Ok(run) => shell.play(gallery::gallery(run)),
                        Err(e) => return self.fail(format!("md-core refused the run: {e}")),
                    }
                } else if self.cfg.bench_pairs.is_some() || self.rooms.is_viewer() {
                    match new_run(seed.unwrap_or(1.0)) {
                        Ok(run) => shell.play(Game::new(match self.cfg.bench_pairs {
                            Some(pairs) => with_bench_board(run, pairs),
                            None => run,
                        })),
                        Err(e) => return self.fail(format!("md-core refused the run: {e}")),
                    }
                }
                self.shell = Some(shell);
                self.autoplay = match self.cfg.autoplay.as_deref() {
                    Some("tour") => Some(Autoplay::new(Mode::Tour)),
                    Some("pages") => Some(Autoplay::new(Mode::Pages)),
                    Some("table") => Some(Autoplay::new(Mode::Table)),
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
            Some(Loading::Assets(_)) => ("LOADING CARD ART", 0.5),
            Some(Loading::Decode(_)) => ("PREPARING THE CARDS", 0.85),
            _ if !self.rooms.ready() => ("LIGHTING THE ROOMS", 0.1 + 0.9 * self.rooms.progress()),
            None if self.shell.as_ref().is_some_and(|shell| !shell.sound.loaded) => ("TUNING THE SOUND", 0.9),
            None if self.shell.is_some() => ("WRITING TODAY'S MUSIC", 0.95),
            _ => ("", 1.0),
        };
        let small = (px / 2.0).max(8.0).round();
        hud::text_centered(&mut self.ui, w / 2.0, h * 0.38 + px * 2.0, small, srgb(200, 190, 170, 255), label);
        let (bw, bh) = (w * 0.4, small * 0.75);
        let (bx, by) = ((w - bw) / 2.0, h * 0.38 + px * 2.0 + small * 2.0);
        hud::rect(&mut self.ui, bx, by, bw, bh, srgb(40, 34, 44, 255));
        hud::rect(&mut self.ui, bx, by, bw * progress, bh, srgb(200, 150, 70, 255));
    }

    /// A run was started before its rooms or its sounds were in: the loading screen is up, and the run has not begun.
    fn run_waits(&self) -> bool {
        self.shell.as_ref().is_some_and(|shell| shell.game.is_some() && !(self.rooms.ready() && shell.sound.loaded))
    }

    /// Loads the rooms behind the menu, or as fast as it can while a run waits for them.
    fn step_rooms(&mut self) {
        let (Some(gpu), true, false) = (self.gpu.as_ref(), self.shell.is_some(), self.rooms.ready()) else { return };
        let budget = if self.run_waits() { ROOMS_WAITED_MS } else { ROOMS_BEHIND_MS };
        if let Err(e) = self.rooms.load_for(&gpu.device, &gpu.queue, (gpu.config.width, gpu.config.height), budget) {
            self.fail(e);
        }
    }

    fn frame(&mut self) {
        let now = now_ms();
        let dt = (now - self.last_frame).clamp(0.0, 100.0);
        let interval = now - self.last_frame;
        self.last_frame = now;
        self.step_loading();
        self.sound().load();
        self.step_rooms();
        if self.failed.is_some() {
            return;
        }
        let Some(gpu) = self.gpu.as_ref() else { return };
        let t0 = now_ms();
        let (w, h) = (gpu.config.width as f32, gpu.config.height as f32);
        let mut measuring = false;
        let mut rules_ms = 0.0;
        let scale = self.scale(w);
        let waits = self.run_waits();
        let asks = self.pad.poll(now);
        let asked = self.access.as_mut().map(|a| a.asked()).unwrap_or_default();
        let listen = self.access.as_mut().is_some_and(|a| a.due(now));
        if let Some(shell) = self.shell.as_mut().filter(|_| !waits) {
            let held = self.autoplay.as_mut().is_some_and(|auto| auto.update(shell, dt));
            if self.autoplay.is_none() {
                asks.into_iter().for_each(|ask| shell.pad(ask));
                asked.into_iter().for_each(|ask| shell.asked(ask));
            }
            shell.voice.listen = listen;
            if let Some(game) = shell.game.as_mut() {
                game.mark_seen(self.cfg.mark_seen || self.cfg.marks);
            }
            shell.update(dt, held || self.cfg.marks || self.cfg.hall.is_some());
            rules_ms = now_ms() - t0;
            shell.draw(&mut self.ui, w, h, scale, cfg!(not(target_arch = "wasm32")));
            match &shell.game {
                Some(game) => {
                    game.card_instances(&mut self.cards);
                    if self.cfg.marks {
                        gallery::draw_names(game, &mut self.ui);
                    }
                }
                None => self.cards.clear(),
            }
            if shell.holding.is_some() {
                self.loading_quads(w, h);
            }
            measuring = self.cfg.bench_pairs.is_some() && now - self.play_started > BENCH_WARM_MS && !self.bench_reported;
        } else {
            self.cards.clear();
            self.loading_quads(w, h);
        }
        if let (true, Some(access), Some(shell)) = (listen, self.access.as_mut(), self.shell.as_mut()) {
            access.show(if waits || shell.holding.is_some() { shell.speak_waiting() } else { shell.speak() });
        }
        self.rooms.update(now, dt, (w, h), scale, self.cursor, self.shell.as_ref().and_then(|shell| shell.game.as_ref()), &mut self.cards, &mut self.ui);
        let (Some(gpu), Some(renderer)) = (self.gpu.as_mut(), self.renderer.as_mut()) else { return };
        renderer.set_cards(&gpu.device, &gpu.queue, &self.cards);
        renderer.set_ui(&gpu.device, &gpu.queue, &self.ui);
        if let Some(fonts) = self.shell.as_mut().map(|shell| &mut shell.fonts) {
            if let Some((from, to)) = fonts.take_dirty() {
                renderer.set_glyph_rows(&gpu.queue, &fonts.sheet, from, to);
            }
        }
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

    /// The player has turned away: the run waits and is kept. The test player never turns away.
    fn put_down(&mut self) {
        if self.autoplay.is_none() {
            if let Some(shell) = self.shell.as_mut() {
                shell.put_down();
            }
        }
    }

    fn report_bench(&mut self) {
        self.bench_reported = true;
        let (Some(game), Some(gpu)) = (self.shell.as_ref().and_then(|s| s.game.as_ref()), self.gpu.as_ref()) else { return };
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
        // The gallery and a hall room are one picture, taken once the cards are dealt.
        if self.done_at.is_none() && self.shell.is_some() && (self.cfg.marks || self.cfg.hall.is_some()) && now - self.play_started > 2500.0 {
            log(&format!("SHOT {}", self.cfg.hall.as_deref().unwrap_or("marks")));
            log("TOUR DONE one picture");
            self.done_at = Some(now);
        }
        if self.done_at.is_none() {
            if let (Some(auto), Some(shell)) = (self.autoplay.as_ref(), self.shell.as_ref()) {
                if auto.done && shell.game.is_none() {
                    log("TOUR DONE menu pages");
                    self.done_at = Some(now);
                } else if let Some(game) = shell.game.as_ref().filter(|_| auto.done) {
                    log(&format!(
                        "TOUR DONE floor={} matches={} misses={} score={} relics={}",
                        game.hud.floor, game.matches_total, game.misses_total, game.hud.score, game.run.relics.join(",")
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
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        let attrs = Window::default_attributes().with_title("Memory Dungeon");
        // On the web the page's own style sizes the canvas; asking for a size here would fix it at that size.
        #[cfg(not(target_arch = "wasm32"))]
        let attrs = attrs.with_inner_size(winit::dpi::PhysicalSize::new(self.cfg.width, self.cfg.height)).with_fullscreen(crate::steam::fullscreen());
        #[cfg(target_arch = "wasm32")]
        let attrs = {
            use wasm_bindgen::JsCast;
            use winit::platform::web::WindowAttributesExtWebSys;
            let canvas = web_sys::window()
                .and_then(|w| w.document())
                .and_then(|d| d.get_element_by_id("md-canvas"))
                .and_then(|e| e.dyn_into::<web_sys::HtmlCanvasElement>().ok());
            attrs.with_canvas(canvas).with_prevent_default(true)
        };
        let window = match event_loop.create_window(access::window_attributes(attrs)) {
            Ok(w) => Arc::new(w),
            Err(e) => return self.fail(format!("window: {e}")),
        };
        self.access = Some(access::Access::new(event_loop, &window));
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
        if matches!(event, WindowEvent::MouseInput { .. } | WindowEvent::Touch(_) | WindowEvent::KeyboardInput { .. }) {
            self.sound().unlock();
        }
        if let (Some(access), Some(window)) = (self.access.as_mut(), self.window.as_ref()) {
            access.window_event(window, &event);
        }
        if matches!(event, WindowEvent::Focused(false)) && access::focus_stayed_here() {
            return;
        }
        if let WindowEvent::Focused(on) = event {
            self.pad.away = !on;
        }
        match event {
            WindowEvent::CloseRequested => {
                self.put_down();
                event_loop.exit();
            }
            WindowEvent::Focused(false) => self.put_down(),
            WindowEvent::Occluded(hidden) => {
                if cfg!(target_arch = "wasm32") {
                    self.sound().set_visible(!hidden);
                }
                if hidden {
                    self.put_down();
                }
            }
            WindowEvent::Resized(size) => {
                if let Some(gpu) = self.gpu.as_mut() {
                    if size.width > 0 && size.height > 0 {
                        log(&format!("RESIZED {}x{}", size.width, size.height));
                        gpu.config.width = size.width;
                        gpu.config.height = size.height;
                        gpu.surface.configure(&gpu.device, &gpu.config);
                    }
                }
            }
            WindowEvent::RedrawRequested => self.frame(),
            // Nothing pressed on the loading screen reaches the run behind it.
            _ if self.run_waits() => {}
            event => {
                if let Some(shell) = self.shell.as_mut() {
                    match event {
                        WindowEvent::CursorMoved { position, .. } => {
                            self.cursor = (position.x as f32, position.y as f32);
                            shell.hover(self.cursor.0, self.cursor.1);
                        }
                        WindowEvent::MouseInput { state: ElementState::Pressed, button: MouseButton::Left, .. } => shell.click(self.cursor.0, self.cursor.1),
                        WindowEvent::MouseInput { state: ElementState::Released, button: MouseButton::Left, .. } => shell.release(),
                        WindowEvent::MouseWheel { delta, .. } => shell.wheel(match delta {
                            MouseScrollDelta::LineDelta(_, y) => y * 60.0,
                            MouseScrollDelta::PixelDelta(p) => p.y as f32,
                        }),
                        WindowEvent::Touch(touch) => {
                            let (x, y) = (touch.location.x as f32, touch.location.y as f32);
                            match touch.phase {
                                TouchPhase::Started => shell.touch_start(x, y),
                                TouchPhase::Moved => shell.touch_move(x, y),
                                TouchPhase::Ended => shell.touch_end(),
                                TouchPhase::Cancelled => {}
                            }
                        }
                        WindowEvent::ModifiersChanged(held) => shell.command_held = held.state().control_key() || held.state().super_key(),
                        WindowEvent::KeyboardInput { event, .. } if event.state == ElementState::Pressed && shell.type_key(&event.logical_key) => {}
                        WindowEvent::KeyboardInput { event, .. } if event.state == ElementState::Pressed && !event.repeat && shell.key_code(&key_code_name(event.physical_key)) => {}
                        WindowEvent::KeyboardInput { event, .. } if event.state == ElementState::Pressed => match event.logical_key {
                            WinitKey::Named(NamedKey::ArrowLeft) => shell.key(Key::Move(-1.0, 0.0)),
                            WinitKey::Named(NamedKey::ArrowRight) => shell.key(Key::Move(1.0, 0.0)),
                            WinitKey::Named(NamedKey::ArrowUp) => shell.key(Key::Move(0.0, -1.0)),
                            WinitKey::Named(NamedKey::ArrowDown) => shell.key(Key::Move(0.0, 1.0)),
                            WinitKey::Named(NamedKey::Enter | NamedKey::Space) if !event.repeat => shell.key(Key::Enter),
                            WinitKey::Named(NamedKey::Escape) if !event.repeat => shell.key(Key::Escape),
                            _ => {}
                        },
                        _ => {}
                    }
                }
            }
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
