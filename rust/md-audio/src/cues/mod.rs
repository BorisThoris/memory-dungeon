//! The game's sound effects (`gameSfx.ts`, `sampledSfx.ts`, `uiSfx.ts`), split in two.
//!
//! [`Sfx`] decides: which voices a moment of the game starts, at what pitch and level, which older voice each one
//! takes the place of, and what is queued for later. It runs on a clock it is told and makes no sound; what it
//! decided comes out as [`CueEvent`]s. [`render`] turns a voice into samples, and the mixer plays them.
//!
//! A [`Voice`] is written down as the TypeScript's Web Audio nodes were: every ramp on its pitch, filter and gain. So
//! `tests/cue_parity.rs` compares the decisions with the TypeScript's number for number.

// `min` then `max`, as the TypeScript writes its limits.
#![allow(clippy::manual_clamp)]

pub mod combo_voicing;
pub mod game_sfx;
pub mod manifest;
pub mod musical_scale;
pub mod realm_bed;
pub mod render;
pub mod ui_sfx;

use std::collections::BTreeMap;

use crate::webaudio::{buffer_frame, tone_frame, FilterKind, Param, Wave};
use combo_voicing::RoundRobin;
use manifest::Category;

/// Near enough to silence for an exponential ramp, which cannot reach zero.
pub(crate) const SILENCE: f64 = 0.0001;
/// A cue quieter than this is not played.
pub(crate) const INAUDIBLE: f64 = 0.001;

/// What a voice plays.
#[derive(Clone, Debug, PartialEq)]
pub enum Source {
    Tone { wave: Wave, hz: Param },
    /// Looped noise through a filter.
    Noise { filter: FilterKind, hz: Param, q: f64 },
    /// A recorded cue (`manifest::sample(key)`), played faster or slower to change its pitch.
    Sample { key: &'static str, rate: f64, detune_cents: f64 },
}

/// One voice, with its times in seconds on the clock.
#[derive(Clone, Debug, PartialEq)]
pub struct Voice {
    pub id: u64,
    pub source: Source,
    pub gain: Param,
    pub start: f64,
    pub stop: f64,
}

impl Voice {
    /// The frame a moment of this voice falls on.
    pub fn frame(&self, time: f64, sample_rate: f64) -> usize {
        match self.source {
            Source::Tone { .. } => tone_frame(time, sample_rate),
            _ => buffer_frame(time, sample_rate),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum CueEvent {
    Start(Voice),
    /// The voice is cut at `at`; with `fade_from`, it falls from that gain to silence over [`FADE_SECONDS`] instead.
    Stop { id: u64, at: f64, fade_from: Option<f64> },
}

/// How long a stopped realm voice takes to fade (a noise cut short clicks).
pub const FADE_SECONDS: f64 = 0.015;

/// Which voices share a limit: the synthesised effects, the recorded ones, and the interface's.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Pool {
    Synth,
    Sampled,
    Ui,
}

impl Pool {
    /// `MAX_POLYPHONY`.
    fn cap(self, category: Category) -> usize {
        match category {
            Category::Flip | Category::Power | Category::Ui => 5,
            Category::Match | Category::Mismatch | Category::Shuffle => 4,
            Category::Menu => 3,
            Category::Realm if self == Pool::Sampled => 6,
            Category::Realm => 16,
        }
    }
}

struct Playing {
    id: u64,
    pool: Pool,
    category: Category,
    start: f64,
    gain: Param,
}

type QueuedCue = Box<dyn FnOnce(&mut Sfx) + Send>;

enum Job {
    Cue(QueuedCue),
    /// The voice came to its end by itself.
    Ended(u64),
}

struct Queued {
    due_ms: f64,
    order: u64,
    job: Job,
}

/// The effects' decisions: the voices playing, the cues queued, and the few counters that vary a sound.
#[derive(Default)]
pub struct Sfx {
    /// The clock, in milliseconds (the game's) and in seconds (the audio's).
    now_ms: f64,
    time: f64,
    playing: Vec<Playing>,
    queue: Vec<Queued>,
    count: u64,
    events: Vec<CueEvent>,
    /// The length in seconds of every recorded cue in memory, by key. A cue without one falls back to its synth.
    durations: BTreeMap<String, f64>,
    round_robin: RoundRobin,
    realm_turn: usize,
    item_turn: usize,
    last_relic_fire_ms: Option<f64>,
}

impl Sfx {
    pub fn new() -> Self {
        Self::default()
    }

    /// The recorded cues that are in memory, with their lengths in seconds.
    pub fn set_samples(&mut self, durations: BTreeMap<String, f64>) {
        self.durations = durations;
    }

    /// Moves the clock to `now_ms`, playing each queued cue at its own time on the way.
    pub fn advance(&mut self, now_ms: f64) {
        while let Some(due) = self.next_due().filter(|due| *due <= now_ms) {
            self.run_due(due.max(self.now_ms), due.max(self.now_ms) / 1000.0);
        }
        self.now_ms = now_ms;
        self.time = now_ms / 1000.0;
    }

    /// When the next queued thing is due, in milliseconds.
    pub fn next_due(&self) -> Option<f64> {
        self.queue.iter().map(|q| q.due_ms).min_by(f64::total_cmp)
    }

    /// Sets the clock and runs everything due by then at that one moment (`time` is the same moment in seconds).
    pub fn run_due(&mut self, now_ms: f64, time: f64) {
        self.now_ms = now_ms;
        self.time = time;
        while let Some(index) = (0..self.queue.len())
            .filter(|&i| self.queue[i].due_ms <= now_ms)
            .min_by(|&a, &b| self.queue[a].due_ms.total_cmp(&self.queue[b].due_ms).then(self.queue[a].order.cmp(&self.queue[b].order)))
        {
            match self.queue.remove(index).job {
                Job::Cue(cue) => cue(self),
                Job::Ended(id) => self.playing.retain(|v| v.id != id),
            }
        }
    }

    /// What was decided since the last call.
    pub fn take_events(&mut self) -> Vec<CueEvent> {
        std::mem::take(&mut self.events)
    }

    /// How many voices are sounding or about to.
    pub fn voices(&self) -> usize {
        self.playing.len()
    }

    fn enqueue(&mut self, due_ms: f64, job: Job) {
        self.count += 1;
        self.queue.push(Queued { due_ms, order: self.count, job });
    }

    /// `scheduleCue`.
    fn later(&mut self, delay_ms: f64, cue: impl FnOnce(&mut Sfx) + Send + 'static) {
        self.enqueue(self.now_ms + delay_ms, Job::Cue(Box::new(cue)));
    }

    /// `stopVoice`.
    fn stop(&mut self, id: u64) {
        let Some(index) = self.playing.iter().position(|v| v.id == id) else { return };
        let voice = self.playing.remove(index);
        let fades = voice.pool == Pool::Synth && voice.category == Category::Realm;
        let fade_from = fades.then(|| voice.gain.at(self.time).max(SILENCE));
        self.events.push(CueEvent::Stop { id, at: self.time, fade_from });
    }

    /// `stealOldestInCategory`: makes room for one more voice.
    fn make_room(&mut self, pool: Pool, category: Category) {
        loop {
            let family: Vec<&Playing> = self.playing.iter().filter(|v| v.pool == pool && v.category == category).collect();
            if family.len() < pool.cap(category) {
                return;
            }
            // The first of the oldest: a later voice with the same start does not count as older.
            let oldest = family.iter().fold(family[0], |old, v| if v.start < old.start { v } else { old }).id;
            self.stop(oldest);
        }
    }

    fn start(&mut self, pool: Pool, category: Category, source: Source, gain: Param, start: f64, stop: f64) {
        self.count += 1;
        let id = self.count;
        self.playing.push(Playing { id, pool, category, start, gain: gain.clone() });
        self.enqueue(stop * 1000.0, Job::Ended(id));
        self.events.push(CueEvent::Start(Voice { id, source, gain, start, stop }));
    }

    fn silence(&mut self, pool: Pool) {
        let ids: Vec<u64> = self.playing.iter().filter(|v| v.pool == pool).map(|v| v.id).collect();
        for id in ids {
            self.stop(id);
        }
    }

    /// `silenceAllVoices` and `silenceAllSampleVoices`: every effect stops and everything queued is dropped.
    pub fn silence_all(&mut self) {
        self.queue.retain(|q| !matches!(q.job, Job::Cue(_)));
        self.silence(Pool::Synth);
        self.silence(Pool::Sampled);
    }

    /// `silenceAllUiSampleVoices`.
    pub fn silence_ui(&mut self) {
        self.silence(Pool::Ui);
    }
}

/// `sfxGainFromSettings` (and `uiSfxGainFromSettings`): the level every cue is played at.
pub fn sfx_gain_from_settings(master_volume: f64, sfx_volume: f64) -> f64 {
    crate::director::music_gain_from_settings(master_volume, sfx_volume)
}
