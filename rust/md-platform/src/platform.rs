//! Where the save lives: one trait, a native implementation (the file Electron writes today) and a web one (the
//! `localStorage` keys the TS web build uses, behind a small key-value trait so it runs natively in tests; the
//! wasm binding to `window.localStorage` comes with the web build).
//!
//! Native (`src/main/saveRepository.ts`, `src/shared/save-location.ts`): `electron-store` keeps
//! `<app data>/Memory Dungeon/memory-dungeon-save.json` as `{"saveData": <save without the machine-local
//! settings>}`, tab-indented, and this machine's settings and window placement in the sibling
//! `memory-dungeon-machine-local.json`. Steam Auto-Cloud's rows (`docs/STEAM_CLOUD_SETUP.md`) match the first file
//! only (WinAppDataRoaming, MacAppSupport, LinuxXdgConfigHome / `Memory Dungeon` / `memory-dungeon-save.json`),
//! so the native build keeps exactly those names.
//!
//! `save_guard.rs` wraps the native store and notices the file changing under the running game; Steam is `steam.rs`.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

use crate::js;
use crate::machine_local::{normalize_machine_local_settings, overlay_machine_local_settings, split_machine_local_settings, without_machine_local_settings};
use crate::normalize::{create_default_save_data, normalize_unknown_save_data, normalize_unknown_save_data_or_throw, SaveRefusal};

/// `SAVE_STORE_NAME` / `SAVE_FILE_NAME` (`save-location.ts`).
pub const SAVE_FILE_NAME: &str = "memory-dungeon-save.json";
/// `MACHINE_STORE_NAME` / `MACHINE_FILE_NAME`.
pub const MACHINE_FILE_NAME: &str = "memory-dungeon-machine-local.json";
/// `PACKAGED_APP_DIR_NAME`: the directory a packaged (Steam) build keeps its files in.
pub const PACKAGED_APP_DIR_NAME: &str = "Memory Dungeon";
/// `UNPACKAGED_APP_DIR_NAME`: a dev build's directory.
pub const UNPACKAGED_APP_DIR_NAME: &str = "memory-dungeon";
/// `<stem><QUARANTINE_MARKER>` (`save-recovery.ts`): an unreadable save file kept aside.
const QUARANTINE_PREFIX: &str = "memory-dungeon-save.unreadable-";
/// `QUARANTINE_KEEP_COUNT`.
const QUARANTINE_KEEP_COUNT: usize = 5;
/// The web build's key (`src/renderer/desktop-client.ts`).
pub const WEB_STORAGE_KEY: &str = "memory-dungeon-save-data";
/// Where an unreadable web save is set aside, `<prefix><ISO time>` (`UNREADABLE_SAVE_KEY_PREFIX`).
pub const WEB_UNREADABLE_KEY_PREFIX: &str = "memory-dungeon-save-data.unreadable.";
/// `UNREADABLE_SAVES_KEPT`.
pub const WEB_UNREADABLE_SAVES_KEPT: usize = 3;

#[derive(Debug)]
pub enum StorageError {
    /// The storage itself failed (disk, permissions, quota).
    Io(io::Error),
    /// Something is stored, but it is not JSON.
    Unparseable(String),
    /// It is JSON, but the save boundary refuses it.
    Refused(SaveRefusal),
    /// The file is gone or damaged, perhaps still being written by someone else: ask again in a moment.
    Busy,
    /// Another save has arrived from outside, and this one was kept beside it instead of written over it.
    Replaced,
}

/// What the storage found when asked whether the save changed under the running game (`checkSaveFile`).
pub enum SaveCheck {
    Unchanged,
    /// A save from outside, loaded: the game goes on with this one.
    Reloaded(Value),
    /// The file is gone or damaged: the game should store its profile again.
    Rewrite,
    /// It changed to one this build cannot read, and is left alone.
    Unreadable,
}

impl std::fmt::Display for StorageError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            StorageError::Io(e) => write!(f, "save storage failed: {e}"),
            StorageError::Unparseable(e) => write!(f, "the stored save is not JSON: {e}"),
            StorageError::Refused(e) => write!(f, "{e}"),
            StorageError::Busy => write!(f, "the save file is missing or damaged; it is given a moment to arrive"),
            StorageError::Replaced => write!(f, "another save arrived on disk; this one was kept beside it"),
        }
    }
}

impl std::error::Error for StorageError {}

impl From<io::Error> for StorageError {
    fn from(e: io::Error) -> Self {
        StorageError::Io(e)
    }
}

/// The save's storage, as the TS `DesktopApi`'s save half sees it.
pub trait SaveStorage {
    /// The stored save, normalized; `None` on a first launch (nothing stored). A stored value that cannot be read
    /// is an error, so the caller can offer to set it aside (`recover_unreadable`) rather than overwrite it.
    fn load(&mut self) -> Result<Option<Value>, StorageError>;
    /// Normalizes and stores a save; returns what was stored.
    fn store(&mut self, save: &Value) -> Result<Value, StorageError>;
    /// Keeps the unreadable stored value aside and starts again from the default save.
    fn recover_unreadable(&mut self, now_iso: &str) -> Result<Value, StorageError>;
    /// Whether the stored save changed since it was last loaded or stored. Only the guarded native file can.
    fn check(&mut self) -> SaveCheck {
        SaveCheck::Unchanged
    }
}

/// `fileSafeTimestamp`: Windows refuses `:` in a name.
pub(crate) fn sidecar_stamp(now_iso: &str) -> String {
    now_iso.chars().map(|c| if c == ':' || c == '.' { '-' } else { c }).collect()
}

/// `pruneQuarantinedSaves`: drops the oldest copies with this prefix; their names sort by time.
pub(crate) fn keep_newest_sidecars(dir: &Path, prefix: &str) -> io::Result<()> {
    let names = fs::read_dir(dir)?.filter_map(|entry| entry.ok()?.file_name().into_string().ok());
    let mut kept: Vec<String> = names.filter(|name| name.starts_with(prefix)).collect();
    kept.sort();
    for name in &kept[..kept.len().saturating_sub(QUARANTINE_KEEP_COUNT)] {
        fs::remove_file(dir.join(name))?;
    }
    Ok(())
}

/// The directory Electron's `app.getPath('userData')` gives a build: `<app data root>/<app name>`.
/// Windows `%APPDATA%`, macOS `~/Library/Application Support`, Linux `$XDG_CONFIG_HOME` or `~/.config`.
pub fn default_save_dir(packaged: bool) -> Option<PathBuf> {
    let name = if packaged { PACKAGED_APP_DIR_NAME } else { UNPACKAGED_APP_DIR_NAME };
    let env = |key: &str| std::env::var_os(key).filter(|v| !v.is_empty()).map(PathBuf::from);
    let root = if cfg!(target_os = "windows") {
        env("APPDATA")?
    } else if cfg!(target_os = "macos") {
        env("HOME")?.join("Library").join("Application Support")
    } else {
        env("XDG_CONFIG_HOME").or_else(|| env("HOME").map(|home| home.join(".config")))?
    };
    Some(root.join(name))
}

/// The native save: the two `electron-store` files, read and written as the Electron build does.
pub struct NativeSaveStore {
    dir: PathBuf,
}

impl NativeSaveStore {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        NativeSaveStore { dir: dir.into() }
    }

    /// The packaged build's directory on this platform.
    pub fn packaged() -> Option<Self> {
        default_save_dir(true).map(Self::new)
    }

    pub(crate) fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn save_file_path(&self) -> PathBuf {
        self.dir.join(SAVE_FILE_NAME)
    }

    pub fn machine_file_path(&self) -> PathBuf {
        self.dir.join(MACHINE_FILE_NAME)
    }

    /// An `electron-store` file's object; a missing file is empty.
    fn read_store(path: &Path) -> Result<Map<String, Value>, StorageError> {
        let text = match fs::read_to_string(path) {
            Ok(text) => text,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Map::new()),
            Err(e) => return Err(e.into()),
        };
        if text.trim().is_empty() {
            return Ok(Map::new());
        }
        match js::parse_json_text(&text) {
            Ok(Value::Object(map)) => Ok(map),
            Ok(_) => Ok(Map::new()),
            Err(e) => Err(StorageError::Unparseable(e.to_string())),
        }
    }

    /// Writes a store's object as `electron-store` does (`JSON.stringify(store, undefined, '\t')`), through a
    /// temporary file and a rename so a crash never leaves half a save.
    fn write_store(path: &Path, store: &Map<String, Value>) -> Result<(), StorageError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, js::stringify_tabs(&Value::Object(store.clone())))?;
        fs::rename(&tmp, path)?;
        Ok(())
    }

    /// `migrateMachineLocalState` (`saveRepository.ts`): once per machine, the window placement and the machine-local
    /// settings move out of the synced file, the local copy written first.
    fn migrate_machine_local_state(&self) -> Result<(), StorageError> {
        let mut machine = Self::read_store(&self.machine_file_path())?;
        if machine.get("migratedFromSave") == Some(&Value::Bool(true)) {
            return Ok(());
        }
        let mut save = Self::read_store(&self.save_file_path())?;
        let legacy_window = save.get("windowState").cloned();
        if let Some(window) = &legacy_window {
            if !machine.contains_key("windowState") {
                machine.insert("windowState".into(), window.clone());
            }
        }
        let raw_save = save.get("saveData").cloned();
        let legacy_settings = normalize_machine_local_settings(raw_save.as_ref().and_then(|s| s.get("settings")));
        if !legacy_settings.is_empty() {
            let mut merged = legacy_settings;
            for (key, value) in normalize_machine_local_settings(machine.get("settings")) {
                merged.insert(key, value);
            }
            machine.insert("settings".into(), Value::Object(merged));
        }
        machine.insert("migratedFromSave".into(), Value::Bool(true));
        Self::write_store(&self.machine_file_path(), &machine)?;

        let mut changed = false;
        if legacy_window.is_some() {
            save.shift_remove("windowState");
            changed = true;
        }
        if let Some(stripped) = raw_save.as_ref().and_then(without_machine_local_settings) {
            save.insert("saveData".into(), stripped);
            changed = true;
        }
        if changed {
            Self::write_store(&self.save_file_path(), &save)?;
        }
        Ok(())
    }

    /// `quarantineSaveFile` (`save-recovery.ts`): the unreadable file is copied aside as
    /// `memory-dungeon-save.unreadable-<time>.json` (never the save's own name, so Auto-Cloud never syncs it), and the
    /// oldest copies past `QUARANTINE_KEEP_COUNT` are pruned.
    pub(crate) fn set_unreadable_aside(&self, now_iso: &str) -> Result<(), StorageError> {
        let path = self.save_file_path();
        if path.exists() {
            fs::copy(&path, self.dir.join(format!("{QUARANTINE_PREFIX}{}.json", sidecar_stamp(now_iso))))?;
            keep_newest_sidecars(&self.dir, QUARANTINE_PREFIX)?;
        }
        Ok(())
    }

    /// The text the save file holds for a (normalized) save (`saveFileText`, `persistence.ts`).
    pub fn save_file_text(save: &Value) -> String {
        let (synced, _) = split_machine_local_settings(save);
        let mut store = Map::new();
        store.insert("saveData".into(), synced);
        js::stringify_tabs(&Value::Object(store))
    }
}

impl SaveStorage for NativeSaveStore {
    fn load(&mut self) -> Result<Option<Value>, StorageError> {
        if let Err(e) = self.migrate_machine_local_state() {
            // As the TS: never worth refusing to boot over; the next launch retries.
            if matches!(e, StorageError::Io(_)) {
                eprintln!("[persistence] machine settings migration failed: {e}");
            }
        }
        let save = Self::read_store(&self.save_file_path())?;
        let Some(raw) = save.get("saveData") else { return Ok(None) };
        let machine = Self::read_store(&self.machine_file_path()).unwrap_or_default();
        let overlaid = overlay_machine_local_settings(raw, machine.get("settings"));
        normalize_unknown_save_data_or_throw(&overlaid).map(Some).map_err(StorageError::Refused)
    }

    fn store(&mut self, save: &Value) -> Result<Value, StorageError> {
        let normalized = normalize_unknown_save_data(save);
        let (synced, local) = split_machine_local_settings(&normalized);
        let mut store = match Self::read_store(&self.save_file_path()) {
            Ok(store) => store,
            Err(StorageError::Unparseable(_)) => Map::new(),
            Err(e) => return Err(e),
        };
        store.insert("saveData".into(), synced);
        Self::write_store(&self.save_file_path(), &store)?;
        // The profile went first, so a failure here never costs the player their progress.
        let mut machine = Self::read_store(&self.machine_file_path()).unwrap_or_default();
        machine.insert("settings".into(), local);
        if let Err(e) = Self::write_store(&self.machine_file_path(), &machine) {
            eprintln!("[persistence] machine settings write failed: {e}");
        }
        Ok(normalized)
    }

    fn recover_unreadable(&mut self, now_iso: &str) -> Result<Value, StorageError> {
        self.set_unreadable_aside(now_iso)?;
        self.store(&create_default_save_data())
    }
}

/// The browser's `Storage`, as far as the save uses it.
pub trait KeyValueStorage {
    fn get_item(&self, key: &str) -> Option<String>;
    fn set_item(&mut self, key: &str, value: &str) -> Result<(), StorageError>;
    fn remove_item(&mut self, key: &str);
    fn keys(&self) -> Vec<String>;
}

/// An in-memory `Storage`, for tests and for a host without one.
#[derive(Default)]
pub struct MemoryStorage {
    items: indexmap::IndexMap<String, String>,
}

impl KeyValueStorage for MemoryStorage {
    fn get_item(&self, key: &str) -> Option<String> {
        self.items.get(key).cloned()
    }
    fn set_item(&mut self, key: &str, value: &str) -> Result<(), StorageError> {
        self.items.insert(key.into(), value.into());
        Ok(())
    }
    fn remove_item(&mut self, key: &str) {
        self.items.shift_remove(key);
    }
    fn keys(&self) -> Vec<String> {
        self.items.keys().cloned().collect()
    }
}

/// The web save (`desktop-client.ts`'s fallback client): the whole normalized save as `JSON.stringify` text under
/// one key. On wasm the storage is `window.localStorage`; that binding is still to come (`PLAN.md` section 5).
pub struct WebSaveStore<S: KeyValueStorage> {
    pub storage: S,
}

impl<S: KeyValueStorage> WebSaveStore<S> {
    pub fn new(storage: S) -> Self {
        WebSaveStore { storage }
    }
}

impl<S: KeyValueStorage> SaveStorage for WebSaveStore<S> {
    fn load(&mut self) -> Result<Option<Value>, StorageError> {
        let Some(raw) = self.storage.get_item(WEB_STORAGE_KEY).filter(|raw| !raw.is_empty()) else { return Ok(None) };
        let parsed: Value = js::parse_json_text(&raw).map_err(|e| StorageError::Unparseable(e.to_string()))?;
        normalize_unknown_save_data_or_throw(&parsed).map(Some).map_err(StorageError::Refused)
    }

    fn store(&mut self, save: &Value) -> Result<Value, StorageError> {
        let normalized = normalize_unknown_save_data(save);
        self.storage.set_item(WEB_STORAGE_KEY, &js::stringify(&normalized))?;
        Ok(normalized)
    }

    fn recover_unreadable(&mut self, now_iso: &str) -> Result<Value, StorageError> {
        if let Some(raw) = self.storage.get_item(WEB_STORAGE_KEY).filter(|raw| !raw.is_empty()) {
            self.storage.set_item(&format!("{WEB_UNREADABLE_KEY_PREFIX}{now_iso}"), &raw)?;
            let mut kept: Vec<String> = self.storage.keys().into_iter().filter(|k| k.starts_with(WEB_UNREADABLE_KEY_PREFIX)).collect();
            kept.sort();
            let drop = kept.len().saturating_sub(WEB_UNREADABLE_SAVES_KEPT);
            for key in &kept[..drop] {
                self.storage.remove_item(key);
            }
        }
        self.store(&create_default_save_data())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("md-platform-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn native_store_writes_electron_files_and_reads_them_back() {
        let dir = scratch("native");
        let mut store = NativeSaveStore::new(&dir);
        assert!(store.load().unwrap().is_none());
        let mut save = create_default_save_data();
        save["bestScore"] = json!(1200);
        save["settings"]["uiScale"] = json!(1.1);
        let written = store.store(&save).unwrap();
        let text = fs::read_to_string(store.save_file_path()).unwrap();
        assert_eq!(text, NativeSaveStore::save_file_text(&written));
        assert!(!text.contains("uiScale"), "machine-local settings stay out of the synced file");
        let machine: Value = serde_json::from_str(&fs::read_to_string(store.machine_file_path()).unwrap()).unwrap();
        assert_eq!(machine["settings"]["uiScale"], json!(1.1));
        assert_eq!(store.load().unwrap().unwrap(), written);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn native_store_migrates_a_pre_sr_a7_file() {
        let dir = scratch("migrate");
        fs::create_dir_all(&dir).unwrap();
        let old = json!({"saveData": {"schemaVersion": 10, "bestScore": 7, "settings": {"displayMode": "fullscreen", "uiScale": 0.9}}, "windowState": {"width": 800}});
        fs::write(dir.join(SAVE_FILE_NAME), js::stringify_tabs(&old)).unwrap();
        let mut store = NativeSaveStore::new(&dir);
        let loaded = store.load().unwrap().unwrap();
        assert_eq!(loaded["settings"]["displayMode"], json!("fullscreen"));
        assert_eq!(loaded["settings"]["uiScale"], json!(0.9));
        let save: Value = serde_json::from_str(&fs::read_to_string(dir.join(SAVE_FILE_NAME)).unwrap()).unwrap();
        assert!(save.get("windowState").is_none());
        assert!(save["saveData"]["settings"].get("displayMode").is_none());
        let machine: Value = serde_json::from_str(&fs::read_to_string(dir.join(MACHINE_FILE_NAME)).unwrap()).unwrap();
        assert_eq!(machine["windowState"], json!({"width": 800}));
        assert_eq!(machine["migratedFromSave"], json!(true));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn web_store_uses_the_ts_key_and_sets_aside_unreadable_saves() {
        let mut web = WebSaveStore::new(MemoryStorage::default());
        assert!(web.load().unwrap().is_none());
        let saved = web.store(&json!({"bestScore": 3})).unwrap();
        assert_eq!(web.storage.get_item(WEB_STORAGE_KEY).unwrap(), js::stringify(&saved));
        assert_eq!(web.load().unwrap().unwrap(), saved);
        web.storage.set_item(WEB_STORAGE_KEY, "{not json").unwrap();
        assert!(matches!(web.load(), Err(StorageError::Unparseable(_))));
        for i in 0..5 {
            web.storage.set_item(WEB_STORAGE_KEY, "{not json").unwrap();
            web.recover_unreadable(&format!("2026-12-2{i}T00:00:00.000Z")).unwrap();
        }
        let kept: Vec<String> = web.storage.keys().into_iter().filter(|k| k.starts_with(WEB_UNREADABLE_KEY_PREFIX)).collect();
        assert_eq!(kept.len(), WEB_UNREADABLE_SAVES_KEPT);
        assert!(web.load().unwrap().is_some());
    }
}
