//! What outlives the window: the profile (`md_platform::platform`, the save the TypeScript game reads too), the run put
//! down mid-way (`suspendedRun.ts`) and the language (`bootLocale.ts`), under the names the TypeScript game uses. In a
//! browser they sit in `localStorage`; natively in the save's folder. The test player keeps everything in memory, so it
//! never touches a real profile.

use crate::platform::{self, log};
use md_core::RunState;
use md_platform::platform::{KeyValueStorage, MemoryStorage, SaveStorage, SaveCheck, StorageError, WebSaveStore};
use md_platform::progress::{record_run_start, record_step, Moment};
use md_platform::steam::Steam;
use md_platform::steam_rules::record_trial_rank;
use md_platform::SaveData;
use serde_json::{json, Value};

const SUSPENDED_RUN_KEY: &str = "memory-dungeon.suspended-run";
const SUSPENDED_RUN_FORMAT: u32 = 1;
const LANGUAGE_KEY: &str = "memory-dungeon.locale";
/// A crash this soon after Continue blames the kept run, and drops it (`CONTINUED_RUN_CRASH_WINDOW_MS`).
const CONTINUE_PROVES_ITSELF_MS: f64 = 15_000.0;
/// `SAVE_FILE_CHECK_INTERVAL_MS`: how often the save on disk is looked at (`save_guard.rs`).
const SAVE_CHECK_MS: f64 = 10_000.0;
const CONTINUED_KEY: &str = "memory-dungeon.continued-run";

pub struct Keeper {
    saves: Box<dyn SaveStorage>,
    items: Box<dyn KeyValueStorage>,
    pub save: Value,
    /// Why nothing is written: a stored profile that could not be read must not be overwritten.
    pub unreadable: Option<String>,
    session: String,
    /// When the kept run was continued, until it has played long enough to be trusted.
    continued_at: Option<f64>,
    checked_at: f64,
    /// Seen-card marks were on at some point in this run (`runAssist.ts`): it is labelled, and ranks nowhere.
    assisted: bool,
    /// Does nothing unless this is the player's own profile and Steam is running.
    pub steam: Steam,
}

/// The run waiting on the menu.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Waiting {
    pub floor: u32,
    pub score: f64,
}

/// What a frame brought from outside the game.
pub struct News {
    /// The Steam overlay has just opened over the game.
    pub overlay_opened: bool,
    pub save_changed: bool,
}

impl Keeper {
    pub fn new(mut saves: Box<dyn SaveStorage>, mut items: Box<dyn KeyValueStorage>) -> Self {
        let (save, unreadable) = match saves.load() {
            Ok(save) => (save, None),
            Err(e) => {
                log(&format!("[save] could not be read: {e}"));
                (None, Some(e.to_string()))
            }
        };
        // The last launch continued a run and never got past its first moments: that run is not offered again.
        if items.get_item(CONTINUED_KEY).is_some() {
            log("[suspended-run] the game stopped just after continuing; the kept run is dropped");
            items.remove_item(CONTINUED_KEY);
            items.remove_item(SUSPENDED_RUN_KEY);
        }
        Keeper {
            saves,
            items,
            save: save.unwrap_or_else(md_platform::normalize::create_default_save_data),
            unreadable,
            session: platform::session_id(),
            continued_at: None,
            checked_at: platform::now_ms(),
            assisted: false,
            steam: Steam::default(),
        }
    }

    /// The player's own profile.
    pub fn open(folder: Option<&str>) -> Self {
        let (saves, items) = platform::storage(folder);
        let mut keeper = Self::new(saves, items);
        keeper.steam = crate::steam::take();
        // What the profile holds and Steam does not: unlocked while Steam was away.
        let held = keeper.save["achievements"].as_object().into_iter().flatten().filter(|(_, held)| **held == Value::Bool(true));
        keeper.steam.unlock(held.map(|(id, _)| id.as_str()));
        keeper
    }

    /// Nothing kept past this launch.
    pub fn in_memory() -> Self {
        Self::new(Box::new(WebSaveStore::new(MemoryStorage::default())), Box::new(MemoryStorage::default()))
    }

    fn store(&mut self) {
        if self.unreadable.is_some() {
            return;
        }
        if let Err(e) = self.saves.store(&self.save) {
            log(&format!("[save] could not be written: {e}"));
        }
    }

    /// A save that arrived on disk while the game runs replaces the profile held here, before anything is added to it.
    /// True when it did: the caller reads the profile again.
    #[must_use]
    pub fn look_at_disk(&mut self) -> bool {
        self.checked_at = platform::now_ms();
        if self.unreadable.is_some() {
            return false;
        }
        match self.saves.check() {
            SaveCheck::Unchanged | SaveCheck::Unreadable => {}
            SaveCheck::Reloaded(save) => {
                log("[save] changed on disk (Steam Cloud or another device): loaded, and this session's copy kept beside it");
                self.save = save;
                return true;
            }
            SaveCheck::Rewrite => self.store(),
        }
        false
    }

    fn put(&mut self, key: &str, text: &str) {
        match self.items.set_item(key, text) {
            Ok(()) => {}
            // A board too large for the browser's storage: the run plays on, unsaved.
            Err(e) => log(&format!("[storage] {key} could not be written: {e}")),
        }
    }

    pub fn setting(&self, key: &str) -> &Value {
        &self.save["settings"][key]
    }

    /// The profile as the pages read it.
    pub fn typed(&self) -> SaveData {
        SaveData::from_unknown(&self.save)
    }

    /// The profile a page has changed.
    pub fn put_save(&mut self, save: &SaveData) {
        let save = md_platform::normalize_unknown_save_data(&save.to_value());
        if self.save != save {
            self.save = save;
            self.store();
        }
    }

    pub fn language(&self) -> Option<String> {
        self.items.get_item(LANGUAGE_KEY)
    }

    pub fn set_language(&mut self, id: &str) {
        self.put(LANGUAGE_KEY, id);
    }

    fn moment<R>(&self, then: impl FnOnce(&Moment) -> R) -> R {
        let now_ms = platform::unix_ms();
        then(&Moment { now_ms, now_iso: &platform::iso_time(now_ms), session: &self.session, assisted: self.assisted })
    }

    /// Folds a resolved step into the profile. At the run's end it answers the run with its summary.
    pub fn record(&mut self, before: &str, run: &RunState) -> Option<RunState> {
        // The shell reads the profile again after every step.
        let _ = self.look_at_disk();
        let done = match self.moment(|moment| record_step(&self.save, Some(before), run, moment)) {
            Ok(done) => done,
            Err(feature) => {
                log(&format!("the profile cannot record this run: {feature}"));
                return None;
            }
        };
        for id in &done.unlocked {
            log(&format!("ACHIEVEMENT {id}"));
        }
        if done.save != self.save {
            self.save = done.save;
            self.store();
        }
        self.steam.unlock(done.unlocked.iter().copied());
        if done.run.status != "gameOver" {
            return None;
        }
        self.steam.run_ended(&self.save, &done.run, platform::unix_ms());
        Some(done.run)
    }

    /// The day's or the week's attempt is spent as its run starts.
    pub fn spend_attempt(&mut self, save: Value) {
        self.save = save;
        self.store();
    }

    /// A new run starts: the last one learns that it was followed.
    pub fn run_started(&mut self, from_results: bool) {
        self.forget_run();
        self.assisted = false;
        if let Some(save) = self.moment(|moment| record_run_start(&self.save, from_results, moment)) {
            self.save = save;
            self.store();
        }
    }

    /// Keeps a run to be continued. It is handed over paused, with the time its clocks had left.
    pub fn put_down(&mut self, paused: &RunState) {
        if paused.status == "gameOver" || paused.board.is_none() {
            return;
        }
        let kept = json!({ "format": SUSPENDED_RUN_FORMAT, "savedAt": platform::unix_ms(), "run": paused, "runStartSaveData": null });
        self.put(SUSPENDED_RUN_KEY, &kept.to_string());
    }

    pub fn forget_run(&mut self) {
        self.items.remove_item(SUSPENDED_RUN_KEY);
        self.items.remove_item(CONTINUED_KEY);
        self.continued_at = None;
    }

    fn kept_run(&self) -> Option<RunState> {
        let kept: Value = md_platform::js::parse_json_text(&self.items.get_item(SUSPENDED_RUN_KEY)?).ok()?;
        if kept.get("format").and_then(Value::as_u64) != Some(u64::from(SUSPENDED_RUN_FORMAT)) {
            return None;
        }
        let run: RunState = serde_json::from_value(kept.get("run")?.clone()).ok()?;
        // A run of rules this build does not play cannot go on.
        let playable = run.board.is_some() && run.status != "gameOver" && md_core::SUPPORTED_RULES.contains(&run.rules());
        playable.then_some(run)
    }

    pub fn waiting(&self) -> Option<Waiting> {
        let run = self.kept_run()?;
        Some(Waiting { floor: run.board.as_ref()?.level as u32, score: md_core::common::stat(&run, "totalScore") })
    }

    /// The kept run, picked up. Until it has played a while it is on trial (`watch`).
    pub fn pick_up(&mut self) -> Option<RunState> {
        let run = self.kept_run();
        if run.is_some() {
            self.put(CONTINUED_KEY, "1");
            self.continued_at = Some(platform::now_ms());
        }
        run
    }

    /// Called each frame with the run on screen: friends see where the player is, Steam's news is heard, the save on disk
    /// is looked at, and a continued run that has played for a while is trusted.
    pub fn watch(&mut self, run: Option<&RunState>) -> News {
        self.steam.presence(run);
        self.assisted |= run.is_some_and(|run| run.status != "gameOver") && self.setting("seenCardMarksEnabled") == &Value::Bool(true);
        let mut news = News { overlay_opened: self.steam.pump(), save_changed: false };
        let ranks: Vec<_> = std::iter::from_fn(|| self.steam.take_rank()).collect();
        if !ranks.is_empty() || platform::now_ms() - self.checked_at > SAVE_CHECK_MS {
            news.save_changed = self.look_at_disk();
        }
        for (key, rank) in ranks {
            if let Some(save) = record_trial_rank(&self.save, &key, rank) {
                self.save = save;
                self.store();
                news.save_changed = true;
            }
        }
        if self.continued_at.is_some_and(|at| platform::now_ms() - at > CONTINUE_PROVES_ITSELF_MS) {
            self.continued_at = None;
            self.items.remove_item(CONTINUED_KEY);
        }
        news
    }
}

/// A folder of small files, one per name: what `localStorage` is to the web build.
#[cfg(not(target_arch = "wasm32"))]
pub struct FolderStorage {
    pub folder: std::path::PathBuf,
}

#[cfg(not(target_arch = "wasm32"))]
impl KeyValueStorage for FolderStorage {
    fn get_item(&self, key: &str) -> Option<String> {
        std::fs::read_to_string(self.folder.join(key)).ok()
    }
    fn set_item(&mut self, key: &str, value: &str) -> Result<(), StorageError> {
        std::fs::create_dir_all(&self.folder)?;
        // Written beside and moved over, so a crash never leaves half a run.
        let part = self.folder.join(format!("{key}.part"));
        std::fs::write(&part, value)?;
        std::fs::rename(part, self.folder.join(key))?;
        Ok(())
    }
    fn remove_item(&mut self, key: &str) {
        let _ = std::fs::remove_file(self.folder.join(key));
    }
    fn keys(&self) -> Vec<String> {
        let files = std::fs::read_dir(&self.folder).into_iter().flatten();
        files.filter_map(|f| f.ok()?.file_name().into_string().ok()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::new_run;
    use md_platform::platform::NativeSaveStore;

    fn folder(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("md-app-keeper-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }
    fn at(dir: &std::path::Path) -> Keeper {
        Keeper::new(Box::new(NativeSaveStore::new(dir)), Box::new(FolderStorage { folder: dir.to_path_buf() }))
    }

    fn still(keeper: &Keeper) -> SaveData {
        let mut save = keeper.typed();
        save.settings.reduce_motion = true;
        save
    }

    #[test]
    fn a_profile_and_a_run_put_down_are_there_at_the_next_launch() {
        let dir = folder("relaunch");
        let mut keeper = at(&dir);
        let run = new_run(3.0).unwrap();
        keeper.put_save(&still(&keeper));
        keeper.set_language("de");
        keeper.put_down(&run);
        let mut again = at(&dir);
        assert_eq!((again.setting("reduceMotion"), again.language().as_deref()), (&Value::Bool(true), Some("de")));
        assert_eq!(again.waiting(), Some(Waiting { floor: 1, score: 0.0 }));
        assert_eq!(again.pick_up().unwrap(), run);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_finished_run_is_in_the_history_and_no_longer_waits() {
        let mut keeper = Keeper::in_memory();
        let mut run = new_run(3.0).unwrap();
        keeper.put_down(&run);
        run.status = "gameOver".into();
        run.set("runEndReason", "miss_budget".into());
        let ended = keeper.record("resolving", &run).expect("the run ended");
        assert_eq!(ended.get("lastRunSummary").and_then(|s| s.get("runEndReason")), Some(&json!("miss_budget")));
        assert_eq!(keeper.save["runHistory"].as_array().map(Vec::len), Some(1));
        assert_eq!(keeper.save["playerStats"]["runsFinished"], json!(1));
        keeper.run_started(true);
        assert_eq!(keeper.waiting(), None);
        assert_eq!(keeper.save["playerStats"]["replayRecord"]["replaysFromResults"], json!(1));
    }

    #[test]
    fn a_run_that_stops_the_game_right_after_continue_is_not_offered_again() {
        let dir = folder("crash");
        let mut keeper = at(&dir);
        keeper.put_down(&new_run(3.0).unwrap());
        keeper.pick_up().unwrap();
        // The process dies here; `watch` never cleared the trial.
        assert_eq!(at(&dir).waiting(), None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn an_unreadable_profile_is_never_written_over() {
        let dir = folder("unreadable");
        std::fs::create_dir_all(&dir).unwrap();
        let file = NativeSaveStore::new(&dir).save_file_path();
        std::fs::write(&file, "{ torn").unwrap();
        let mut keeper = at(&dir);
        assert!(keeper.unreadable.is_some());
        keeper.put_save(&still(&keeper));
        assert_eq!(std::fs::read_to_string(file).unwrap(), "{ torn");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
