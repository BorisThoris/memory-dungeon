//! The little the game needs from its host, native or web: a clock, a log line, the launch options and the bytes of
//! an asset. (Saves, settings and Steam are Phase 5's `md-platform`.)

use std::cell::RefCell;
use std::rc::Rc;

/// A value that arrives later (an async fetch on the web); natively it is filled at once.
pub type Pending<T> = Rc<RefCell<Option<Result<T, String>>>>;

pub fn pending<T>() -> Pending<T> {
    Rc::new(RefCell::new(None))
}

/// Launch options: `--key=value` arguments natively, `?key=value` on the web page.
#[derive(Clone, Debug)]
pub struct Config {
    pub seed: f64,
    /// `tour` shows every screen; `bench` matches forever on a bench board.
    pub autoplay: Option<String>,
    /// The bench board's pair count (md-core's `createTiles` on floor 1).
    pub bench_pairs: Option<usize>,
    pub bench_seconds: f64,
    /// Abort unless the adapter's name contains this (for example `3090`); software adapters are refused with it.
    pub require_gpu: Option<String>,
    /// `vulkan`, `gl` (natively) or `webgpu`, `gl` (web); empty lets wgpu choose.
    pub backend: String,
    /// Where the baked art, the fonts and the language catalogs are.
    pub assets: String,
    pub language: String,
    /// Design pixels are this many device pixels; 0 asks the window.
    pub scale: f32,
    /// The painted room behind the board: `--room...` (`rooms.rs`).
    pub room: crate::rooms::RoomOptions,
    /// Lay out one card per marking with its name (`cards/gallery.rs`), or a test-hall room after so many steps.
    pub marks: bool,
    pub hall: Option<String>,
    pub hall_step: usize,
    /// Mark the cards already seen this floor, until Settings has it.
    pub mark_seen: bool,
    pub width: u32,
    pub height: u32,
}

impl Config {
    fn from_pairs(pairs: impl Iterator<Item = (String, String)>) -> Self {
        let mut c = Config {
            seed: 1.0,
            autoplay: None,
            bench_pairs: None,
            bench_seconds: 8.0,
            require_gpu: None,
            backend: String::new(),
            assets: default_assets(),
            language: "en".into(),
            scale: 0.0,
            room: Default::default(),
            marks: false,
            hall: None,
            hall_step: 0,
            mark_seen: false,
            width: 1280,
            height: 800,
        };
        for (k, v) in pairs {
            match k.as_str() {
                "seed" => c.seed = v.parse().unwrap_or(c.seed),
                "autoplay" => c.autoplay = Some(v),
                "bench" | "bench-pairs" | "benchPairs" => {
                    c.bench_pairs = v.parse().ok();
                    c.autoplay.get_or_insert_with(|| "bench".into());
                }
                "bench-seconds" | "benchSeconds" => c.bench_seconds = v.parse().unwrap_or(c.bench_seconds),
                "require-gpu" | "requireGpu" => c.require_gpu = Some(v),
                "backend" => c.backend = v,
                "assets" => c.assets = v,
                "lang" => c.language = v,
                "scale" => c.scale = v.parse().unwrap_or(c.scale),
                "marks" => c.marks = v != "0",
                "hall" => c.hall = Some(v),
                "step" => c.hall_step = v.parse().unwrap_or(0),
                "seen" => c.mark_seen = v != "0",
                "width" => c.width = v.parse().unwrap_or(c.width),
                "height" => c.height = v.parse().unwrap_or(c.height),
                _ if c.room.set(&k, &v) => {}
                _ => log(&format!("unknown option {k}")),
            }
        }
        c
    }
}

/// A language's catalog, beside the other assets.
pub fn locale_path(language: &str) -> String {
    format!("{}/locales/{language}.json", default_assets())
}

#[cfg(not(target_arch = "wasm32"))]
mod imp {
    use super::*;
    use std::io::Write;
    use std::sync::OnceLock;
    use std::time::Instant;

    static START: OnceLock<Instant> = OnceLock::new();

    pub fn now_ms() -> f64 {
        START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
    }

    pub fn log(line: &str) {
        let mut out = std::io::stdout().lock();
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
    }

    pub fn default_assets() -> String {
        concat!(env!("CARGO_MANIFEST_DIR"), "/web/assets").to_string()
    }

    pub fn default_rooms() -> String {
        concat!(env!("CARGO_MANIFEST_DIR"), "/web/assets/rooms.pack").to_string()
    }

    pub fn config() -> Config {
        now_ms();
        Config::from_pairs(std::env::args().skip(1).filter_map(|a| {
            let a = a.trim_start_matches('-').to_string();
            match a.split_once('=') {
                Some((k, v)) => Some((k.to_string(), v.to_string())),
                None => Some((a, "1".to_string())),
            }
        }))
    }

    pub fn load_bytes(path: &str) -> Pending<Vec<u8>> {
        Rc::new(RefCell::new(Some(std::fs::read(path).map_err(|e| format!("{path}: {e}")))))
    }

    pub fn canvas_css_width() -> Option<f32> {
        None
    }

    pub fn exit(code: i32) {
        std::process::exit(code);
    }
}

#[cfg(target_arch = "wasm32")]
mod imp {
    use super::*;
    use wasm_bindgen::JsCast;
    use wasm_bindgen_futures::JsFuture;

    pub fn now_ms() -> f64 {
        web_sys::window().and_then(|w| w.performance()).map_or(0.0, |p| p.now())
    }

    pub fn log(line: &str) {
        web_sys::console::log_1(&line.into());
    }

    pub fn default_assets() -> String {
        "assets".to_string()
    }

    pub fn default_rooms() -> String {
        "assets/rooms.pack".to_string()
    }

    pub fn config() -> Config {
        let search = web_sys::window().and_then(|w| w.location().search().ok()).unwrap_or_default();
        Config::from_pairs(search.trim_start_matches('?').split('&').filter(|s| !s.is_empty()).map(|kv| match kv.split_once('=') {
            Some((k, v)) => (k.to_string(), v.to_string()),
            None => (kv.to_string(), "1".to_string()),
        }))
    }

    async fn fetch(url: String) -> Result<Vec<u8>, String> {
        let window = web_sys::window().ok_or("no window")?;
        let response = JsFuture::from(window.fetch_with_str(&url)).await.map_err(|e| format!("{url}: {e:?}"))?;
        let response: web_sys::Response = response.dyn_into().map_err(|_| "not a Response")?;
        if !response.ok() {
            return Err(format!("{url}: HTTP {}", response.status()));
        }
        let buffer = JsFuture::from(response.array_buffer().map_err(|e| format!("{e:?}"))?).await.map_err(|e| format!("{e:?}"))?;
        Ok(js_sys::Uint8Array::new(&buffer).to_vec())
    }

    pub fn load_bytes(url: &str) -> Pending<Vec<u8>> {
        let slot = pending();
        let fill = slot.clone();
        let url = url.to_string();
        wasm_bindgen_futures::spawn_local(async move {
            *fill.borrow_mut() = Some(fetch(url).await);
        });
        slot
    }

    pub fn canvas_css_width() -> Option<f32> {
        let canvas = web_sys::window()?.document()?.get_element_by_id("md-canvas")?;
        Some(canvas.client_width() as f32)
    }

    pub fn exit(_code: i32) {}
}

pub use imp::*;
