//! Noticing that the save changed under the running game (`save-file-guard.ts` and its half of `persistence.ts`): Steam
//! Auto-Cloud after a Deck wakes, or a second device. The game holds the profile it read at start-up and writes all of
//! it at every change, so without this the next write would put the stale profile over what had arrived.
//!
//! The file's text as the game last read or wrote it is the baseline; anything else on disk is an outside change. The
//! save on disk wins, never a merge, and this session's copy is kept beside it as `memory-dungeon-save.replaced-<time>`.

use crate::normalize::normalize_unknown_save_data;
use crate::platform::{keep_newest_sidecars, sidecar_stamp, NativeSaveStore, SaveCheck, SaveStorage, StorageError};
use serde_json::Value;
use std::{fs, io};

const REPLACED_PREFIX: &str = "memory-dungeon-save.replaced-";
/// `BROKEN_SAVE_SETTLE_MS`: how long a missing or damaged file must stand before it is written over. It may still be on
/// its way.
const BROKEN_SETTLE_MS: f64 = 5_000.0;

/// The time in ms since 1970, and as `Date.toISOString` writes it.
pub type Clock = fn() -> (f64, String);

/// What stands on disk against the baseline; the text is `None` when the file is gone.
enum Disk {
    Unchanged,
    Broken(Option<String>),
    Changed(String),
}

/// The native save behind the guard.
pub struct GuardedSaveStore {
    store: NativeSaveStore,
    clock: Clock,
    /// Unset until the first read or write: nothing to compare with yet.
    baseline: Option<Option<String>>,
    /// The outside text this session's copy was set aside for, and the copy's name: a later copy replaces it.
    kept: Option<(String, String)>,
    /// A broken file seen, and when it was first seen so.
    broken: Option<(Option<String>, f64)>,
}

impl GuardedSaveStore {
    pub fn new(store: NativeSaveStore, clock: Clock) -> Self {
        GuardedSaveStore { store, clock, baseline: None, kept: None, broken: None }
    }

    fn read(&self) -> io::Result<Option<String>> {
        match fs::read(self.store.save_file_path()) {
            Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// What is on disk now is what the game holds.
    fn accept(&mut self) {
        match self.read() {
            Ok(text) => self.baseline = Some(text),
            Err(e) => eprintln!("[save] the file could not be noted: {e}"),
        }
        self.kept = None;
        self.broken = None;
    }

    /// The guard never stands between the player and a save: a file it cannot read is no change.
    fn inspect(&self) -> Disk {
        let Some(baseline) = &self.baseline else { return Disk::Unchanged };
        match self.read() {
            Err(e) => {
                eprintln!("[save] the file could not be checked: {e}");
                Disk::Unchanged
            }
            Ok(text) if text == *baseline => Disk::Unchanged,
            Ok(Some(text)) if crate::js::parse_json_text(&text).is_ok() => Disk::Changed(text),
            Ok(text) => Disk::Broken(text),
        }
    }

    fn settled(&mut self, text: Option<String>) -> bool {
        let now = (self.clock)().0;
        match &self.broken {
            Some((seen, since)) if *seen == text => now - since >= BROKEN_SETTLE_MS,
            _ => {
                self.broken = Some((text, now));
                false
            }
        }
    }

    /// Keeps a copy the game is about to lose, one per outside version, and drops the oldest past the limit.
    fn keep(&mut self, text: &str, outside: &str) -> io::Result<()> {
        let dir = self.store.dir();
        let name = match &self.kept {
            Some((held, name)) if held == outside => name.clone(),
            _ => {
                let stamp = sidecar_stamp(&(self.clock)().1);
                let names = (1..).map(|n| if n == 1 { format!("{REPLACED_PREFIX}{stamp}.json") } else { format!("{REPLACED_PREFIX}{stamp}-{n}.json") });
                names.into_iter().find(|name| !dir.join(name).exists()).unwrap_or_default()
            }
        };
        let part = dir.join(format!("{name}.tmp"));
        fs::write(&part, text)?;
        fs::rename(part, dir.join(&name))?;
        eprintln!("[save] the save changed on disk; this session's copy is kept as {name}");
        self.kept = Some((outside.to_string(), name));
        keep_newest_sidecars(dir, REPLACED_PREFIX)
    }

    /// Keeps the profile as the game last wrote it, unless a newer copy was already kept for this outside save.
    fn keep_baseline(&mut self, outside: &str) {
        let already = self.kept.as_ref().is_some_and(|(held, _)| held == outside);
        if let Some(text) = self.baseline.clone().flatten().filter(|_| !already) {
            if let Err(e) = self.keep(&text, outside) {
                eprintln!("[save] this session's copy could not be kept: {e}");
            }
        }
    }

    fn write(&mut self, save: &Value) -> Result<Value, StorageError> {
        let stored = self.store.store(save)?;
        self.accept();
        Ok(stored)
    }
}

impl SaveStorage for GuardedSaveStore {
    fn load(&mut self) -> Result<Option<Value>, StorageError> {
        let loaded = self.store.load();
        // After the load: it may have moved this machine's settings out of the file.
        self.accept();
        loaded
    }

    /// `saveGame`: a save that arrived from outside is not written over; this one is kept beside it.
    fn store(&mut self, save: &Value) -> Result<Value, StorageError> {
        match self.inspect() {
            Disk::Unchanged => self.write(save),
            Disk::Broken(text) => {
                let damaged = text.is_some();
                if !self.settled(text) {
                    return Err(StorageError::Busy);
                }
                if damaged {
                    self.store.set_unreadable_aside(&(self.clock)().1)?;
                }
                self.write(save)
            }
            Disk::Changed(outside) => {
                let ours = NativeSaveStore::save_file_text(&normalize_unknown_save_data(save));
                self.keep(&ours, &outside)?;
                Err(StorageError::Replaced)
            }
        }
    }

    fn recover_unreadable(&mut self, now_iso: &str) -> Result<Value, StorageError> {
        let fresh = self.store.recover_unreadable(now_iso);
        self.accept();
        fresh
    }

    /// `checkSaveFile`.
    fn check(&mut self) -> SaveCheck {
        match self.inspect() {
            Disk::Unchanged => {
                self.broken = None;
                SaveCheck::Unchanged
            }
            Disk::Broken(text) => {
                if self.settled(text) {
                    SaveCheck::Rewrite
                } else {
                    SaveCheck::Unchanged
                }
            }
            Disk::Changed(outside) => {
                self.broken = None;
                self.keep_baseline(&outside);
                match self.store.load() {
                    Ok(Some(save)) => {
                        self.accept();
                        SaveCheck::Reloaded(save)
                    }
                    // JSON with no save in it: this session's is the only one.
                    Ok(None) => {
                        self.accept();
                        SaveCheck::Rewrite
                    }
                    // Another version's: left alone, and every write refused, until it can be read again.
                    Err(_) => SaveCheck::Unreadable,
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::normalize::create_default_save_data;
    use serde_json::json;
    use std::cell::Cell;
    use std::path::{Path, PathBuf};

    thread_local!(static NOW: Cell<f64> = const { Cell::new(0.0) });
    fn clock() -> (f64, String) {
        let now = NOW.get();
        (now, format!("2026-12-23T00:00:{:02}.000Z", (now / 1000.0) as u32))
    }

    fn started(name: &str, best: u32) -> (PathBuf, GuardedSaveStore) {
        let dir = std::env::temp_dir().join(format!("md-platform-guard-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        NOW.set(0.0);
        let mut store = GuardedSaveStore::new(NativeSaveStore::new(&dir), clock);
        store.load().unwrap();
        store.store(&with_best(best)).unwrap();
        (dir, store)
    }
    fn with_best(best: u32) -> Value {
        let mut save = create_default_save_data();
        save["bestScore"] = json!(best);
        save
    }
    fn replaced(dir: &Path) -> Vec<String> {
        let names = fs::read_dir(dir).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap());
        names.filter(|n| n.starts_with(REPLACED_PREFIX)).collect()
    }

    #[test]
    fn a_save_from_outside_is_loaded_and_ours_kept() {
        let (dir, mut game) = started("outside", 1);
        assert!(matches!(game.check(), SaveCheck::Unchanged), "the game's own write is no change");
        NativeSaveStore::new(&dir).store(&with_best(50)).unwrap();
        // A write that comes before the check keeps its newer copy, and writes nothing.
        assert!(matches!(game.store(&with_best(2)), Err(StorageError::Replaced)));
        let SaveCheck::Reloaded(save) = game.check() else { panic!("not reloaded") };
        assert_eq!(save["bestScore"], json!(50));
        let kept = replaced(&dir);
        assert_eq!(kept.len(), 1);
        assert_eq!(fs::read_to_string(dir.join(&kept[0])).unwrap(), NativeSaveStore::save_file_text(&normalize_unknown_save_data(&with_best(2))));
        assert!(game.store(&with_best(51)).is_ok());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_torn_file_is_given_time_and_then_written_again() {
        let (dir, mut game) = started("torn", 7);
        let path = NativeSaveStore::new(&dir).save_file_path();
        fs::write(&path, "{ torn").unwrap();
        assert!(matches!(game.store(&with_best(8)), Err(StorageError::Busy)));
        assert!(matches!(game.check(), SaveCheck::Unchanged));
        NOW.set(6_000.0);
        assert!(matches!(game.check(), SaveCheck::Rewrite));
        game.store(&with_best(8)).unwrap();
        assert!(fs::read_to_string(&path).unwrap().contains("\"bestScore\": 8"));
        let aside = fs::read_dir(&dir).unwrap().any(|f| f.unwrap().file_name().to_string_lossy().starts_with("memory-dungeon-save.unreadable-"));
        assert!(aside, "the torn file is kept");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_newer_versions_save_is_never_written_over() {
        let (dir, mut game) = started("newer", 1);
        let path = NativeSaveStore::new(&dir).save_file_path();
        let newer = r#"{"saveData":{"schemaVersion":9999}}"#;
        fs::write(&path, newer).unwrap();
        assert!(matches!(game.check(), SaveCheck::Unreadable));
        assert!(game.store(&with_best(2)).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), newer);
        assert_eq!(replaced(&dir).len(), 1);
        fs::remove_dir_all(dir).unwrap();
    }
}
