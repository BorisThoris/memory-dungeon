//! The little the game needs from its host, native or web: a clock, a log line, the launch options and the bytes of
//! an asset, the date, and where saves are kept (`keeper.rs`). Steam is `steam.rs`.

use md_platform::platform::{KeyValueStorage, SaveStorage};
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
    /// For a repeatable run; without it every run draws its own.
    pub seed: Option<f64>,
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
    /// Where the sound files are.
    pub sounds: String,
    /// Empty: the one the player chose.
    pub language: String,
    /// Where the native build keeps its save; empty for the usual folder.
    pub save_dir: Option<String>,
    /// A save file to start from, for pictures and tests; it is read, never written.
    pub save: Option<String>,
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
            seed: None,
            autoplay: None,
            bench_pairs: None,
            bench_seconds: 8.0,
            require_gpu: None,
            backend: String::new(),
            assets: default_assets(),
            sounds: default_sounds(),
            language: String::new(),
            save_dir: None,
            save: None,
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
                "seed" => c.seed = v.parse().ok(),
                "autoplay" => c.autoplay = Some(v),
                "bench" | "bench-pairs" | "benchPairs" => {
                    c.bench_pairs = v.parse().ok();
                    c.autoplay.get_or_insert_with(|| "bench".into());
                }
                "bench-seconds" | "benchSeconds" => c.bench_seconds = v.parse().unwrap_or(c.bench_seconds),
                "require-gpu" | "requireGpu" => c.require_gpu = Some(v),
                "backend" => c.backend = v,
                "assets" => c.assets = v,
                "sounds" => c.sounds = v,
                "lang" => c.language = v,
                "save-dir" => c.save_dir = Some(v),
                "save" => c.save = Some(v),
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

type Storage = (Box<dyn SaveStorage>, Box<dyn KeyValueStorage>);

/// `Date.toISOString` for a time in ms since 1970 (`civil_from_days`, Howard Hinnant's algorithm).
pub fn iso_time(unix_ms: f64) -> String {
    let ms = unix_ms.max(0.0) as i64;
    let (days, ms) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000));
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (day, month) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z", ms / 3_600_000, ms / 60_000 % 60, ms / 1000 % 60, ms % 1000)
}

/// A seed for a new run, as the TypeScript game draws one: any 32-bit number.
pub fn random_seed() -> f64 {
    // The clock to the microsecond, mixed (splitmix64): runs need to differ, not to be secret.
    let mut x = (unix_ms() as u64).wrapping_mul(1_000_003) ^ (now_ms() * 1000.0) as u64;
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    f64::from((x ^ (x >> 31)) as u32)
}

/// One launch of the game, for the replay record: the time it began.
pub fn session_id() -> String {
    format!("{:x}-{:x}", unix_ms() as u64, (now_ms() * 1000.0) as u64)
}

/// A language's catalog, beside the other assets.
pub fn locale_path(language: &str) -> String {
    format!("{}/locales/{language}.json", default_assets())
}

/// The characters Chinese needs, loaded only for it.
pub fn chinese_path() -> String {
    format!("{}/noto-sans-sc.otf", default_assets())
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

    /// Beside the binary in a packaged game, in the repo in a development build.
    pub fn default_assets() -> String {
        if cfg!(feature = "packaged") {
            let exe = std::env::current_exe().unwrap_or_default();
            return exe.with_file_name("assets").to_string_lossy().into_owned();
        }
        concat!(env!("CARGO_MANIFEST_DIR"), "/web/assets").to_string()
    }

    /// The TypeScript game's own files, in place.
    pub fn default_sounds() -> String {
        if cfg!(feature = "packaged") {
            return format!("{}/audio", default_assets());
        }
        concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/renderer/assets/audio").to_string()
    }

    /// The player's date, which today's music is written for.
    pub fn local_date() -> String {
        chrono::Local::now().format("%Y-%m-%d").to_string()
    }

    /// This install's key for today's music (`dailyMusicPlayerKey`): made once and kept beside the save. A test player's
    /// is made up, so it leaves nothing behind.
    pub fn music_key(kept: bool, save_dir: Option<&str>) -> String {
        use std::hash::{BuildHasher, Hasher};
        const KEY: &str = "memory-dungeon.daily-music.player";
        let made = || format!("{:016x}", std::collections::hash_map::RandomState::new().build_hasher().finish());
        if !kept {
            return made();
        }
        let (_, mut items) = storage(save_dir);
        items.get_item(KEY).filter(|key| !key.is_empty()).unwrap_or_else(|| {
            let key = made();
            if let Err(e) = items.set_item(KEY, &key) {
                super::log(&format!("[storage] the music key could not be kept: {e}"));
            }
            key
        })
    }

    pub fn default_rooms() -> String {
        format!("{}/rooms.pack", default_assets())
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

    thread_local! {
        // Kept open: on X11 a text lives only as long as the program that copied it.
        static CLIPBOARD: RefCell<Option<arboard::Clipboard>> = const { RefCell::new(None) };
    }

    fn clipboard<T>(then: impl FnOnce(&mut arboard::Clipboard) -> Result<T, arboard::Error>) -> Pending<T> {
        let answer = CLIPBOARD.with_borrow_mut(|kept| {
            if kept.is_none() {
                *kept = Some(arboard::Clipboard::new()?);
            }
            kept.as_mut().map_or(Err(arboard::Error::ContentNotAvailable), then)
        });
        Rc::new(RefCell::new(Some(answer.map_err(|e| e.to_string()))))
    }

    pub fn copy_text(text: &str) -> Pending<()> {
        clipboard(|c| c.set_text(text))
    }

    pub fn paste_text() -> Pending<String> {
        clipboard(|c| c.get_text())
    }

    pub fn unix_ms() -> f64 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_millis() as f64)
    }

    fn save_clock() -> (f64, String) {
        let now = unix_ms();
        (now, iso_time(now))
    }

    /// The save's folder: `folder` when given, else the shipped game's (the one Steam Cloud syncs) in a packaged build
    /// and a development build's own otherwise.
    pub fn storage(folder: Option<&str>) -> Storage {
        use md_platform::platform::{default_save_dir, NativeSaveStore};
        use md_platform::save_guard::GuardedSaveStore;
        let dir = folder.map(std::path::PathBuf::from).or_else(|| default_save_dir(cfg!(feature = "packaged")));
        let dir = dir.unwrap_or_else(|| std::path::PathBuf::from("."));
        (Box::new(GuardedSaveStore::new(NativeSaveStore::new(&dir), save_clock)), Box::new(crate::keeper::FolderStorage { folder: dir.join("local") }))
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

    pub fn default_sounds() -> String {
        "assets/audio".to_string()
    }

    /// The player's date, which today's music is written for.
    pub fn local_date() -> String {
        let now = js_sys::Date::new_0();
        format!("{:04}-{:02}-{:02}", now.get_full_year(), now.get_month() + 1, now.get_date())
    }

    /// This install's key for today's music (`dailyMusicPlayerKey`): made once and kept in the browser.
    pub fn music_key(_kept: bool, _save_dir: Option<&str>) -> String {
        const KEY: &str = "memory-dungeon.daily-music.player";
        let storage = web_sys::window().and_then(|w| w.local_storage().ok().flatten());
        if let Some(kept) = storage.as_ref().and_then(|s| s.get_item(KEY).ok().flatten()).filter(|k| !k.is_empty()) {
            return kept;
        }
        let made: String = (0..8).map(|_| format!("{:02x}", (js_sys::Math::random() * 256.0) as u8)).collect();
        if let Some(storage) = storage {
            let _ = storage.set_item(KEY, &made);
        }
        made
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

    /// The browser's clipboard; a page not served over https (or from this machine) has none.
    fn clipboard() -> Result<web_sys::Clipboard, String> {
        let navigator = web_sys::window().ok_or("no window")?.navigator();
        let held = js_sys::Reflect::get(&navigator, &"clipboard".into()).map_err(|e| format!("{e:?}"))?;
        if held.is_undefined() { Err("no clipboard here".into()) } else { Ok(held.unchecked_into()) }
    }

    fn answered<T: 'static>(promise: Result<js_sys::Promise, String>, read: impl FnOnce(wasm_bindgen::JsValue) -> T + 'static) -> Pending<T> {
        let slot = pending();
        let fill = slot.clone();
        match promise {
            Ok(promise) => wasm_bindgen_futures::spawn_local(async move {
                *fill.borrow_mut() = Some(JsFuture::from(promise).await.map(read).map_err(|e| format!("{e:?}")));
            }),
            Err(e) => *slot.borrow_mut() = Some(Err(e)),
        }
        slot
    }

    pub fn copy_text(text: &str) -> Pending<()> {
        answered(clipboard().map(|c| c.write_text(text).unchecked_into()), |_| ())
    }

    pub fn paste_text() -> Pending<String> {
        answered(clipboard().map(|c| c.read_text().unchecked_into()), |text| text.as_string().unwrap_or_default())
    }

    pub fn unix_ms() -> f64 {
        js_sys::Date::now()
    }

    /// `window.localStorage`. Where the browser refuses it, reads find nothing and writes say so.
    struct LocalStorage;

    impl LocalStorage {
        fn get() -> Option<web_sys::Storage> {
            web_sys::window()?.local_storage().ok()?
        }
    }

    impl KeyValueStorage for LocalStorage {
        fn get_item(&self, key: &str) -> Option<String> {
            Self::get()?.get_item(key).ok()?
        }
        fn set_item(&mut self, key: &str, value: &str) -> Result<(), md_platform::platform::StorageError> {
            let refused = |why: &str| md_platform::platform::StorageError::Io(std::io::Error::other(why.to_string()));
            Self::get().ok_or_else(|| refused("no localStorage"))?.set_item(key, value).map_err(|_| refused("localStorage is full or closed"))
        }
        fn remove_item(&mut self, key: &str) {
            if let Some(storage) = Self::get() {
                let _ = storage.remove_item(key);
            }
        }
        fn keys(&self) -> Vec<String> {
            let Some(storage) = Self::get() else { return Vec::new() };
            (0..storage.length().unwrap_or(0)).filter_map(|i| storage.key(i).ok()?).collect()
        }
    }

    pub fn storage(_folder: Option<&str>) -> Storage {
        (Box::new(md_platform::platform::WebSaveStore::new(LocalStorage)), Box::new(LocalStorage))
    }

    pub fn canvas_css_width() -> Option<f32> {
        let canvas = web_sys::window()?.document()?.get_element_by_id("md-canvas")?;
        Some(canvas.client_width() as f32)
    }

    pub fn exit(_code: i32) {}
}

pub use imp::*;

#[cfg(test)]
mod tests {
    #[test]
    fn times_read_as_javascript_writes_them() {
        assert_eq!(super::iso_time(0.0), "1970-01-01T00:00:00.000Z");
        assert_eq!(super::iso_time(1_798_021_230_456.0), "2026-12-23T10:20:30.456Z");
        assert_eq!(super::iso_time(1_709_164_800_000.0), "2024-02-29T00:00:00.000Z");
    }
}
