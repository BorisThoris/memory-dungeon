//! The music bus's state, with no audio in it: which track plays, from which source, at what gain, and what is
//! fading. A port of the behaviour of `gameplayMusic.ts` (`useGameplayMusic`, `musicTrackKey`, `fadeProgress`,
//! `musicGainFromSettings`), `feverDuck.ts` and `resolutionGapDuck.ts`, driven by an explicit clock in milliseconds
//! so the rules of AGENTS.md rule 1 are tested on it (`tests/music_rules.rs`) without an audio device.
//! The kira mixer ([`crate::mixer`]) only mirrors what this says.
//!
//! - On a floor in a realm, that realm's track plays; `run` is the fallback for a realm without a loop; the menu
//!   keeps `menu`.
//! - The day's piece goes ahead of the recorded loop when Today's Music is on and the piece was prepared.
//! - Gain: `clamp01(master) * clamp01(music * layer * fever duck * gap duck)`.
//! - A run-family track handing to another run-family track crossfades over [`MUSIC_CROSSFADE_MS`]; it never cuts.
//! - Nothing streams: a track is played only from what was preloaded; a key that was not is silent and recorded.

use std::collections::BTreeSet;

/// `MUSIC_CROSSFADE_MS`.
pub const MUSIC_CROSSFADE_MS: f64 = 1200.0;
/// `FEVER_DUCK_MS`.
pub const FEVER_DUCK_MS: f64 = 900.0;
/// The `fever_break` row of the REG-114 ducking table.
pub const FEVER_DUCK_MULTIPLIER: f64 = 0.6;
/// The `resolution_gap` row of the REG-114 ducking table.
pub const RESOLUTION_GAP_DUCK_MULTIPLIER: f64 = 0.78;

/// The realms (`REALM_IDS`).
pub const REALM_IDS: [&str; 5] = ["frost", "ember", "tide", "storm", "grove"];

/// `MusicTrackKey`: the menu loop, the plain run loop, or a realm's music.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum TrackKey {
    Menu,
    Run,
    Realm(String),
}

impl TrackKey {
    /// Everything but the menu: the tracks that crossfade into each other.
    pub fn is_run_family(&self) -> bool {
        !matches!(self, TrackKey::Menu)
    }

    /// The composer's piece name for this key (`run` or a realm id); the menu has no day's piece.
    pub fn daily_piece(&self) -> Option<&str> {
        match self {
            TrackKey::Menu => None,
            TrackKey::Run => Some("run"),
            TrackKey::Realm(realm) => Some(realm),
        }
    }
}

impl std::fmt::Display for TrackKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            TrackKey::Menu => write!(f, "menu"),
            TrackKey::Run => write!(f, "run"),
            TrackKey::Realm(realm) => write!(f, "realm:{realm}"),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Track {
    Menu,
    Run,
}

/// `musicTrackKey`: on the run track a realm with its own loop plays it; otherwise the plain track.
pub fn music_track_key(track: Track, realm: Option<&str>, has_realm_loop: impl Fn(&str) -> bool) -> TrackKey {
    match (track, realm) {
        (Track::Run, Some(realm)) if has_realm_loop(realm) => TrackKey::Realm(realm.to_string()),
        (Track::Run, _) => TrackKey::Run,
        (Track::Menu, _) => TrackKey::Menu,
    }
}

/// `musicGainFromSettings`.
pub fn music_gain_from_settings(master_volume: f64, music_volume: f64) -> f64 {
    clamp01(master_volume) * clamp01(music_volume)
}

fn clamp01(v: f64) -> f64 {
    0f64.max(1f64.min(v))
}

/// `fadeProgress`: 0 to 1, clamped at both ends (a clock that steps back never makes it negative).
pub fn fade_progress(started_at: f64, now: f64) -> f64 {
    0f64.max(1f64.min((now - started_at) / MUSIC_CROSSFADE_MS))
}

/// Where a voice's audio comes from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    /// The day's piece for this key, rendered for this player today.
    Daily,
    /// The recorded loop (the fallback).
    Loop,
}

/// What the game asks of the music, each frame (App.tsx's `useGameplayMusic` call).
#[derive(Clone, Debug, PartialEq)]
pub struct MusicInput {
    /// Music should play (the shell is up and the adaptive state is active).
    pub active: bool,
    pub track: Track,
    /// The floor's realm.
    pub realm: Option<String>,
    pub master_volume: f64,
    /// The settings' music volume.
    pub music_volume: f64,
    /// The adaptive layer's `volumeMultiplier` (`resolveAdaptiveMusicState`).
    pub layer_multiplier: f64,
    /// Today's Music (Settings, Audio; `dailyMusicEnabled`).
    pub daily_music: bool,
    pub suppressed: bool,
    pub page_visible: bool,
    /// The run is `resolving` (the resolution-gap duck).
    pub resolving: bool,
    /// The latest resolved turn's event id when it broke a chunk at Fever (`feverDuckEventId`), else None.
    pub fever_event: Option<String>,
}

impl Default for MusicInput {
    fn default() -> Self {
        Self {
            active: true,
            track: Track::Menu,
            realm: None,
            master_volume: 1.0,
            music_volume: 1.0,
            layer_multiplier: 1.0,
            daily_music: true,
            suppressed: false,
            page_visible: true,
            resolving: false,
            fever_event: None,
        }
    }
}

/// What the music bus holds right now: one voice per playing (or paused) track.
#[derive(Clone, Debug, PartialEq)]
pub struct VoiceState {
    /// A new id for every start: the same track coming back is a new voice, as TS makes a new element.
    pub id: u64,
    pub key: TrackKey,
    /// None: nothing was preloaded for this key, so it is silent (it never streams).
    pub source: Option<Source>,
    /// Linear gain, 0..1.
    pub gain: f64,
    pub playing: bool,
    pub fade: Fade,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fade {
    None,
    In,
    Out,
}

#[derive(Clone, Debug)]
struct Current {
    id: u64,
    key: TrackKey,
    daily_music: bool,
    source: Option<Source>,
    fade_in_from: Option<f64>,
    playing: bool,
}

#[derive(Clone, Debug)]
struct Outgoing {
    id: u64,
    key: TrackKey,
    source: Option<Source>,
    from: f64,
    started_at: f64,
}

/// `useFeverDuck`: keyed to the event that earned it, held for [`FEVER_DUCK_MS`], never twice for one event.
#[derive(Clone, Debug, Default)]
struct FeverDuck {
    event: Option<String>,
    since: f64,
    expired: Option<String>,
}

impl FeverDuck {
    fn observe(&mut self, event: Option<String>, now: f64) {
        if event != self.event {
            self.event = event;
            self.since = now;
        }
    }

    fn advance(&mut self, now: f64) {
        if let Some(event) = &self.event {
            if now - self.since >= FEVER_DUCK_MS {
                self.expired = Some(event.clone());
            }
        }
    }

    /// `feverDuckMultiplier`.
    fn multiplier(&self) -> f64 {
        match &self.event {
            Some(event) if self.expired.as_ref() != Some(event) => FEVER_DUCK_MULTIPLIER,
            _ => 1.0,
        }
    }
}

/// The music bus's director.
#[derive(Clone, Debug, Default)]
pub struct MusicDirector {
    /// Keys whose recorded loop was preloaded.
    loops: BTreeSet<TrackKey>,
    /// Keys whose day's piece was prepared.
    daily: BTreeSet<TrackKey>,
    input: Option<MusicInput>,
    current: Option<Current>,
    previous_key: Option<TrackKey>,
    outgoing: Vec<Outgoing>,
    fever: FeverDuck,
    next_id: u64,
    now: f64,
    /// Every key asked for that had nothing preloaded (it would have streamed): kept so a test can require none.
    pub unpreloaded: Vec<TrackKey>,
}

impl MusicDirector {
    pub fn new() -> Self {
        Self::default()
    }

    /// A recorded loop is in memory for this key.
    pub fn register_loop(&mut self, key: TrackKey) {
        self.loops.insert(key);
    }

    /// The day's piece for this key is rendered and in memory.
    pub fn register_daily(&mut self, key: TrackKey) {
        self.daily.insert(key);
    }

    pub fn has_loop(&self, key: &TrackKey) -> bool {
        self.loops.contains(key)
    }

    pub fn has_realm_loop(&self, realm: &str) -> bool {
        self.loops.contains(&TrackKey::Realm(realm.to_string()))
    }

    /// The key the input asks for.
    pub fn key_for(&self, input: &MusicInput) -> TrackKey {
        music_track_key(input.track, input.realm.as_deref(), |realm| self.has_realm_loop(realm))
    }

    /// The source a key plays from: the day's piece ahead of the loop (never on the menu: the composer writes the run
    /// and the realms only), nothing if neither was preloaded.
    pub fn source_for(&self, key: &TrackKey, daily_music: bool) -> Option<Source> {
        if daily_music && key.daily_piece().is_some() && self.daily.contains(key) {
            Some(Source::Daily)
        } else if self.loops.contains(key) {
            Some(Source::Loop)
        } else {
            None
        }
    }

    /// What the game wants now, at `now` ms. Call each frame (or on change), then read [`Self::voices`].
    pub fn set_input(&mut self, input: MusicInput, now: f64) {
        self.now = now;
        self.fever.observe(input.fever_event.clone(), now);
        let key = self.key_for(&input);
        let changed = match &self.current {
            None => true,
            Some(current) => current.key != key || current.daily_music != input.daily_music,
        };
        self.input = Some(input);
        if changed {
            self.switch_to(key, now);
        }
        self.apply_playback();
        self.advance(now);
    }

    /// Moves the clock on without a new input: fades progress, the fever duck releases.
    pub fn advance(&mut self, now: f64) {
        self.now = now;
        self.fever.advance(now);
        self.outgoing.retain(|o| fade_progress(o.started_at, now) < 1.0);
        if let Some(current) = &mut self.current {
            if let Some(from) = current.fade_in_from {
                if fade_progress(from, now) >= 1.0 {
                    current.fade_in_from = None;
                }
            }
        }
    }

    /// The gain the current track is aimed at: settings x layer x the ducks.
    pub fn target_gain(&self) -> f64 {
        let Some(input) = &self.input else { return 0.0 };
        let gap = if input.resolving { RESOLUTION_GAP_DUCK_MULTIPLIER } else { 1.0 };
        music_gain_from_settings(input.master_volume, input.music_volume * input.layer_multiplier * self.fever.multiplier() * gap)
    }

    /// The fever duck's multiplier now.
    pub fn fever_multiplier(&self) -> f64 {
        self.fever.multiplier()
    }

    fn current_gain(&self, current: &Current, now: f64) -> f64 {
        let target = self.target_gain();
        match current.fade_in_from {
            Some(from) => target * fade_progress(from, now),
            None => target,
        }
    }

    /// The effect keyed on the track: retire the old voice (fading it if a realm hands to a realm), start the new.
    fn switch_to(&mut self, key: TrackKey, now: f64) {
        let handed_over = self.previous_key.as_ref().is_some_and(TrackKey::is_run_family) && key.is_run_family();
        self.previous_key = Some(key.clone());
        if let Some(old) = self.current.take() {
            let gain = self.current_gain(&old, now);
            if old.key.is_run_family() && key.is_run_family() && old.key != key && old.playing && gain > 0.0 {
                self.outgoing.push(Outgoing { id: old.id, key: old.key, source: old.source, from: gain, started_at: now });
            }
        }
        let daily_music = self.input.as_ref().is_some_and(|i| i.daily_music);
        let source = self.source_for(&key, daily_music);
        if source.is_none() {
            self.unpreloaded.push(key.clone());
        }
        self.next_id += 1;
        self.current = Some(Current {
            id: self.next_id,
            key,
            daily_music,
            source,
            fade_in_from: if handed_over { Some(now) } else { None },
            playing: false,
        });
    }

    /// The effect keyed on the settings: play when active, not suppressed, visible and there is audio.
    fn apply_playback(&mut self) {
        let Some(input) = &self.input else { return };
        let wanted = input.active && !input.suppressed && input.page_visible;
        if let Some(current) = &mut self.current {
            current.playing = wanted && current.source.is_some();
        }
    }

    /// Everything on the music bus now: the outgoing voices fading out, then the current one.
    pub fn voices(&self) -> Vec<VoiceState> {
        let now = self.now;
        let mut out: Vec<VoiceState> = self
            .outgoing
            .iter()
            .map(|o| VoiceState {
                id: o.id,
                key: o.key.clone(),
                source: o.source,
                gain: o.from * (1.0 - fade_progress(o.started_at, now)),
                playing: true,
                fade: Fade::Out,
            })
            .collect();
        if let Some(current) = &self.current {
            out.push(VoiceState {
                id: current.id,
                key: current.key.clone(),
                source: current.source,
                gain: self.current_gain(current, now),
                playing: current.playing,
                fade: if current.fade_in_from.is_some() { Fade::In } else { Fade::None },
            });
        }
        out
    }

    pub fn now(&self) -> f64 {
        self.now
    }
}
