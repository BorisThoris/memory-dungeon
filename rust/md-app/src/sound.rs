//! The game's sound: it owns md-audio's mixer, and is told what is pressed and what the run did.
//!
//! - The files are read and decoded on the loading screen ([`Sound::open`], [`Sound::load`]); nothing loads in play. A
//!   sound that is missing is logged and the game goes on without it, and without an audio device the game is silent.
//! - The day's music is made off the main thread, natively on threads and on the web in workers
//!   (`web/day-worker.js`), from the moment the menu is up. A run waits for it ([`Sound::ready_for_run`]), at most
//!   [`DAY_WAIT_MS`].
//! - [`Sound::update`] runs once a frame. What was pressed and what happened since the last frame is one moment: it
//!   goes to the mixer in one `effect` call.
//! - The web may start sound only after a press: [`Sound::unlock`].

use std::collections::VecDeque;
use std::sync::mpsc::{channel, Receiver, Sender};

use md_audio::adaptive::{fever_break, game_music, MusicSettings};
use md_audio::assets::{sound_files, SoundFile};
use md_audio::composer::daily_music_salt;
use md_audio::cues::render::{warm, Recording};
use md_audio::director::{MusicInput, TrackKey, REALM_IDS};
use md_audio::mixer::{Bus, MixerOn, CUE_RATE};
use md_audio::player::Player;
use md_ui::{MenuPress, Press, Tool};
use serde_json::{json, Value};

use crate::cues::{arm_level, drops, play_moment, Drop};
use crate::game::Game;
use crate::platform::{self, log, Pending};
use crate::shell::Sheet;

#[cfg(not(target_arch = "wasm32"))]
use native as host;
#[cfg(target_arch = "wasm32")]
use crate::web_audio as host;

/// `PREPARE_TIMEOUT_MS`: a run does not wait longer than this for the day's music.
const DAY_WAIT_MS: f64 = 12_000.0;
/// The loading screen does not wait longer than this for the sounds.
const LOAD_WAIT_MS: f64 = 20_000.0;
/// The study's last stretch ticks (`STUDY_CLOSING_PROGRESS`).
const STUDY_CLOSING: f64 = 0.86;
/// How many started sounds [`Sound::heard`] keeps.
const HEARD: usize = 512;

pub type GamePlayer = Box<dyn Player<Clip = host::Clip>>;

/// What the threads and the browser hand back.
pub enum Arrived {
    Loop(TrackKey, host::Clip),
    Cue(String, Recording),
    Piece(TrackKey, host::Clip),
    Failed(String),
    /// A piece of the day's music will not come.
    NoPiece(String),
}

struct Settings {
    music: MusicSettings,
    effects: f64,
}

pub struct Sound {
    /// Every effect and loop is in, or was waited for long enough.
    pub loaded: bool,
    mixer: Option<MixerOn<GamePlayer>>,
    settings: Settings,
    inbox: (Sender<Arrived>, Receiver<Arrived>),
    fetching: Vec<(SoundFile, String, Pending<Vec<u8>>)>,
    decoding: usize,
    warmed: usize,
    opened_at: f64,

    /// This install's own key: the day's music is its and the date's.
    player_key: Option<String>,
    salt: String,
    pieces_left: usize,
    crew: Option<host::Crew>,

    /// The game's clock, in ms.
    now: f64,
    visible: bool,
    music: Option<MusicInput>,
    pressed: Vec<&'static str>,
    sheet: Sheet,
    armed: Option<(Tool, bool)>,
    study_second: f64,
    fever: Option<String>,
    drops: VecDeque<Drop>,
    drop_until: f64,
    /// The last sounds started, oldest first: a track (`menu`, `realm:frost`), or a cue's recording, `tone` or `noise`.
    pub heard: VecDeque<(Bus, String)>,
}

impl Sound {
    /// Plays nothing.
    pub fn silent() -> Self {
        Sound {
            loaded: false,
            mixer: None,
            settings: Settings { music: MusicSettings { master_volume: 0.8, music_volume: 0.55, daily_music: true }, effects: 0.8 },
            inbox: channel(),
            fetching: Vec::new(),
            decoding: 0,
            warmed: 0,
            opened_at: 0.0,
            player_key: None,
            salt: String::new(),
            pieces_left: 0,
            crew: None,
            now: 0.0,
            visible: true,
            music: None,
            pressed: Vec::new(),
            sheet: Sheet::None,
            armed: None,
            study_second: 0.0,
            fever: None,
            drops: VecDeque::new(),
            drop_until: 0.0,
            heard: VecDeque::new(),
        }
    }

    /// The game's sound on this machine, its files under `folder` on their way. `player_key` seeds the day's music.
    pub fn open(folder: &str, player_key: String) -> Self {
        match host::player() {
            Ok(player) => Self::with_player(player, folder, Some(player_key)),
            Err(e) => {
                log(&format!("SOUND off: {e}"));
                Self::silent()
            }
        }
    }

    pub fn with_player(player: GamePlayer, folder: &str, player_key: Option<String>) -> Self {
        let fetching = sound_files().into_iter().map(|(file, path)| {
            let path = format!("{folder}/{path}");
            let bytes = platform::load_bytes(&path);
            (file, path, bytes)
        });
        Sound { mixer: Some(MixerOn::on(player)), fetching: fetching.collect(), player_key, opened_at: platform::now_ms(), ..Self::silent() }
    }

    /// One step of the loading screen; true once every sound is in memory (or will not come).
    pub fn load(&mut self) -> bool {
        if self.loaded || self.mixer.is_none() {
            self.loaded = true;
            return true;
        }
        let mut here = Vec::new();
        self.fetching.retain(|(file, path, bytes)| match bytes.borrow_mut().take() {
            None => true,
            Some(Ok(bytes)) => {
                here.push((file.clone(), path.clone(), bytes));
                false
            }
            Some(Err(e)) => {
                log(&format!("SOUND missing: {e}"));
                false
            }
        });
        self.decoding += here.len();
        if !here.is_empty() {
            host::decode(here, &self.inbox.0);
        }
        self.receive();
        // The wave tables take a few ms each: one a frame.
        if self.warmed < 5 {
            warm(self.warmed, CUE_RATE);
            self.warmed += 1;
        }
        let waited = platform::now_ms() - self.opened_at;
        let loaded = self.fetching.is_empty() && self.decoding == 0 && self.warmed == 5;
        if loaded || waited > LOAD_WAIT_MS {
            log(&format!("LOADING sounds ready {waited:.0} ms after they were asked for{}", if loaded { "" } else { " (not all)" }));
            self.prepare_day();
            self.loaded = true;
        }
        self.loaded
    }

    fn receive(&mut self) {
        let Some(mixer) = self.mixer.as_mut() else { return };
        while let Ok(arrived) = self.inbox.1.try_recv() {
            match arrived {
                Arrived::Loop(key, clip) => {
                    mixer.add_loop(key, clip);
                    self.decoding = self.decoding.saturating_sub(1);
                }
                Arrived::Cue(cue, recording) => {
                    mixer.add_recording(&cue, recording);
                    self.decoding = self.decoding.saturating_sub(1);
                }
                Arrived::Failed(e) => {
                    log(&format!("SOUND not decoded: {e}"));
                    self.decoding = self.decoding.saturating_sub(1);
                }
                Arrived::Piece(key, clip) => {
                    mixer.add_daily_piece(key, clip);
                    self.pieces_left = self.pieces_left.saturating_sub(1);
                }
                Arrived::NoPiece(e) => {
                    log(&format!("SOUND today's music: {e}"));
                    self.pieces_left = self.pieces_left.saturating_sub(1);
                }
            }
            if self.pieces_left == 0 && self.crew.take().is_some() {
                log(&format!("SOUND today's music written at {:.0} ms", platform::now_ms()));
            }
        }
    }

    /// Starts making today's pieces, if they are wanted and not made (or being made) already.
    fn prepare_day(&mut self) {
        let Some(key) = self.player_key.as_ref().filter(|_| self.settings.music.daily_music && self.mixer.is_some()) else { return };
        let salt = daily_music_salt(key, &platform::local_date());
        if salt == self.salt {
            return;
        }
        let mut names = vec!["run"];
        names.extend(REALM_IDS);
        self.pieces_left = names.len();
        self.crew = Some(host::compose(&salt, &names, &self.inbox.0));
        self.salt = salt;
    }

    /// Whether a run may start: the sounds are in, and today's music is in memory, or is not wanted, or `waited` ms were long enough.
    pub fn ready_for_run(&mut self, waited: f64) -> bool {
        if !self.load() {
            return false;
        }
        self.prepare_day();
        self.receive();
        self.pieces_left == 0 || !self.settings.music.daily_music || waited > DAY_WAIT_MS
    }

    /// A setting, by its key in the save: `masterVolume`, `musicVolume`, `sfxVolume` (0 to 1) or `dailyMusicEnabled`.
    /// Any other key is ignored.
    pub fn set(&mut self, key: &str, value: &Value) {
        let music = &mut self.settings.music;
        match (key, value.as_f64(), value.as_bool()) {
            ("masterVolume", Some(v), _) => music.master_volume = v,
            ("musicVolume", Some(v), _) => music.music_volume = v,
            ("sfxVolume", Some(v), _) => self.settings.effects = v,
            ("dailyMusicEnabled", _, Some(on)) => music.daily_music = on,
            _ => {}
        }
    }

    pub fn setting(&self, key: &str) -> Value {
        match key {
            "masterVolume" => json!(self.settings.music.master_volume),
            "musicVolume" => json!(self.settings.music.music_volume),
            "sfxVolume" => json!(self.settings.effects),
            "dailyMusicEnabled" => json!(self.settings.music.daily_music),
            _ => Value::Null,
        }
    }

    /// The player touched, clicked or typed: the browser lets sound start now.
    pub fn unlock(&mut self) {
        if let Some(mixer) = self.mixer.as_mut() {
            mixer.player_mut().unlock();
        }
    }

    /// The page was hidden or shown. No frame runs on a hidden page, so the music is paused here.
    pub fn set_visible(&mut self, visible: bool) {
        self.visible = visible;
        if let (Some(mixer), Some(music)) = (self.mixer.as_mut(), self.music.as_ref()) {
            mixer.update(MusicInput { page_visible: visible, ..music.clone() }, self.now);
        }
    }

    /// A button pressed, with what was on screen then: its sound plays with this frame's.
    pub fn press(&mut self, press: &Press, sheet: Sheet) {
        self.pressed.extend(match press {
            Press::Play | Press::Start(_) | Press::PlayAgain | Press::Rematch | Press::Continue => Some("runStart"),
            Press::MainMenu | Press::Back | Press::Abandon | Press::SaveAndLeave => Some("back"),
            Press::Settings if sheet == Sheet::None => Some("menuOpen"),
            Press::Pause => Some("pauseOpen"),
            Press::Resume => Some("pauseResume"),
            Press::Language(_) => Some("click"),
            Press::Menu(MenuPress::Toggle(_) | MenuPress::Wear(_) | MenuPress::Ban(_) | MenuPress::Pick(_)) => Some("counter"),
            Press::Menu(MenuPress::Slide(_)) => None,
            Press::Menu(_) => Some("click"),
            Press::Open(_) => Some("menuOpen"),
            Press::Buy(_) | Press::Sell(_) | Press::Reroll | Press::Door(_) => Some("menuOpen"),
            _ => None,
        });
    }

    /// The frame's sound: what was pressed, what the run did, and the music for what is on screen now.
    pub fn update(&mut self, dt: f64, game: Option<&mut Game>, sheet: Sheet, reduce_motion: bool) {
        self.now += dt;
        self.receive();
        let mut game = game;
        let moments = game.as_mut().map(|game| std::mem::take(&mut game.moments)).unwrap_or_default();
        let game = game.map(|game| &*game);
        let opened = (sheet != self.sheet).then_some(sheet);
        self.sheet = sheet;
        let armed = game.and_then(|game| Some((game.armed?, game.has_choice())));
        let arming = armed.filter(|_| armed != self.armed).and_then(|(tool, chosen)| arm_level(tool, chosen));
        self.armed = armed;
        let tick = game.and_then(|game| self.study_tick(game));
        if let Some(game) = game {
            for (i, moment) in moments.iter().enumerate() {
                let after = moments.get(i + 1).map_or(&game.run, |next| &next.before);
                self.drops.extend(drops(moment, after));
                if let Some(turn) = moment.events.iter().find(|e| e["type"] == "board.turn_resolved") {
                    // Event ids start over with each run, and the duck does not answer the same one twice.
                    self.fever = fever_break(turn).map(|id| format!("{}:{id}", after.run_seed));
                }
            }
        } else {
            self.fever = None;
            self.drops.clear();
        }
        let drop = if self.now >= self.drop_until && sheet != Sheet::Pause { self.drops.pop_front() } else { None };
        if let Some(drop) = &drop {
            self.drop_until = self.now + drop.hold_ms();
        }
        let pressed = std::mem::take(&mut self.pressed);
        let Some(mixer) = self.mixer.as_mut() else { return };

        mixer.set_effects_volume(self.settings.music.master_volume, self.settings.effects);
        if !(pressed.is_empty() && moments.is_empty() && opened.is_none() && arming.is_none() && tick.is_none() && drop.is_none()) {
            mixer.effect(self.now, |sfx, gain| {
                for cue in pressed {
                    sfx.play_ui(cue, gain);
                }
                if let Some(level) = arming {
                    sfx.play_power_arm(gain * level);
                }
                if let Some(game) = game {
                    for (i, moment) in moments.iter().enumerate() {
                        let after = moments.get(i + 1).map_or(&game.run, |next| &next.before);
                        play_moment(sfx, gain, moment, after, reduce_motion);
                    }
                }
                if let Some(seconds) = tick {
                    sfx.play_study_closing_tick(gain, seconds);
                }
                match opened {
                    Some(Sheet::Store) => { sfx.play_store_open(gain); },
                    Some(Sheet::Results) => sfx.play_ui("gameOverOpen", gain),
                    _ => {}
                }
                if let Some(drop) = drop {
                    sfx.play_item_drop(gain, drop.rarity);
                }
            });
        }

        let view = match (game, sheet) {
            (None, Sheet::Settings) => "settings",
            (None, _) => "menu",
            (Some(_), Sheet::Results) => "gameOver",
            (Some(_), _) => "playing",
        };
        let mut music = game_music(view, game.map(|game| &game.run), &self.settings.music, true, self.visible);
        music.fever_event = self.fever.clone();
        if game.is_some() && matches!(sheet, Sheet::Pause | Sheet::Settings) {
            (music.active, music.suppressed) = (false, true);
        }
        if self.music.as_ref() != Some(&music) {
            mixer.update(music.clone(), self.now);
            self.music = Some(music);
        }
        mixer.advance(self.now);
        self.heard.extend(mixer.started.drain(..));
        let extra = self.heard.len().saturating_sub(HEARD);
        self.heard.drain(..extra);
    }

    /// The seconds left, once for each whole second of the study's last stretch.
    fn study_tick(&mut self, game: &Game) -> Option<f64> {
        let (left, window) = (game.memorize_left_ms()?, game.memorize_window_ms);
        let seconds = (left / 1000.0).ceil();
        let new = window > 0.0 && 1.0 - left / window >= STUDY_CLOSING && seconds > 0.0 && seconds != self.study_second;
        self.study_second = if 1.0 - left / window.max(1.0) >= STUDY_CLOSING { seconds } else { 0.0 };
        new.then_some(seconds)
    }

    /// What the music bus plays now.
    pub fn music_bus(&self) -> Vec<md_audio::mixer::AppliedVoice> {
        self.mixer.as_ref().map(MixerOn::music_bus).unwrap_or_default()
    }
}

/// The track a piece of the day's music is for (`run` or a realm).
pub fn piece_key(name: &str) -> TrackKey {
    if name == "run" { TrackKey::Run } else { TrackKey::Realm(name.to_string()) }
}

/// Natively: kira, lewton, and threads.
#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use md_audio::composer::compose_daily_piece;
    use md_audio::daily_render::daily_piece_sound;
    use md_audio::decode::{decode_ogg_bytes, resample};
    use std::sync::{Arc, Mutex};

    pub type Clip = kira::sound::static_sound::StaticSoundData;
    /// The threads end by themselves.
    pub struct Crew;

    #[cfg(feature = "device")]
    pub fn player() -> Result<GamePlayer, String> {
        Ok(Box::new(md_audio::player::KiraPlayer::<kira::DefaultBackend>::new(Default::default())?))
    }

    #[cfg(not(feature = "device"))]
    pub fn player() -> Result<GamePlayer, String> {
        Err("built without the `device` feature".into())
    }

    type Job = Box<dyn FnOnce() -> Arrived + Send>;

    /// Runs the jobs on half the machine's threads, at most six.
    fn hand_out(jobs: Vec<Job>, done: &Sender<Arrived>) {
        let hands = std::thread::available_parallelism().map_or(2, |n| n.get() / 2).clamp(1, 6).min(jobs.len());
        let jobs = Arc::new(Mutex::new(jobs));
        for _ in 0..hands {
            let (jobs, done) = (jobs.clone(), done.clone());
            std::thread::spawn(move || loop {
                let job = jobs.lock().unwrap_or_else(|e| e.into_inner()).pop();
                let Some(job) = job else { return };
                if done.send(job()).is_err() {
                    return;
                }
            });
        }
    }

    pub fn decode(files: Vec<(SoundFile, String, Vec<u8>)>, done: &Sender<Arrived>) {
        let job = |(file, path, bytes): (SoundFile, String, Vec<u8>)| -> Job {
            Box::new(move || match (decode_ogg_bytes(&bytes, &path), file) {
                (Err(e), _) => Arrived::Failed(e),
                (Ok(sound), SoundFile::Music(key)) => Arrived::Loop(key, sound),
                (Ok(sound), SoundFile::Cue(cue)) => {
                    let sound = resample(sound, CUE_RATE);
                    Arrived::Cue(cue, Recording { frames: sound.frames, sample_rate: sound.sample_rate })
                }
            })
        };
        hand_out(files.into_iter().map(job).collect(), done);
    }

    pub fn compose(salt: &str, names: &[&str], done: &Sender<Arrived>) -> Crew {
        let job = |name: &&str| -> Job {
            let (salt, name) = (salt.to_string(), name.to_string());
            Box::new(move || Arrived::Piece(piece_key(&name), daily_piece_sound(&compose_daily_piece(&salt, &name))))
        };
        hand_out(names.iter().map(job).collect(), done);
        Crew
    }
}
