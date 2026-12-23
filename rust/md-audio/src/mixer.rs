//! The mixer on kira: a music bus that plays what the [`MusicDirector`] says, and a cue bus that plays what [`Sfx`]
//! decides.
//!
//! Everything is decoded into memory by [`Mixer::preload`] when the run loads (the music, the day's pieces handed in
//! with [`Mixer::add_daily_piece`], every cue); after that nothing is read or decoded in play (`decodes` counts it).
//! The music bus is the only place a track plays: an effect can only name a recording of the cue manifests, which hold
//! no music file (AGENTS.md rule 1: a realm loop is not also played anywhere else).
//!
//! The effects' volume ([`Mixer::set_effects_volume`]) is in each cue's own level, as in the TypeScript, and not a gain on
//! the cue bus: a cue at next to no volume is not played at all, or silences the others, so the decision needs it.
//!
//! Generic over the kira backend: the game builds it on the device backend (cargo feature `device`); every test
//! builds it on kira's `MockBackend`, which opens nothing, so no sound leaves the machine.

use std::collections::BTreeMap;
use std::time::Duration;

use kira::backend::Backend;
use kira::sound::static_sound::{StaticSoundData, StaticSoundHandle};
use kira::sound::PlaybackState;
use kira::track::{TrackBuilder, TrackHandle};
use kira::{AudioManager, AudioManagerSettings, Decibels, Easing, StartTime, Tween};

use crate::assets::AudioAssets;
use crate::cues::render::{render_voice, Recording};
use crate::cues::{manifest, sfx_gain_from_settings, CueEvent, Sfx, Source as CueSource, Voice, FADE_SECONDS};
use crate::decode::{decode_ogg, resample};
use crate::director::{MusicDirector, MusicInput, Source, TrackKey, VoiceState};

/// The music volume follows the director in steps this long (the TS fade timer's tick, `FADE_TICK_MS`), so a duck
/// or a fade step never clicks.
pub const GAIN_GLIDE_MS: u64 = 50;

/// The sample rate the effects are made at; kira turns it into the device's.
pub const CUE_RATE: u32 = 48_000;
/// A voice cut short glides out over this long, so the cut does not click.
const CUT_MS: u64 = 3;

/// Linear gain to kira's decibels; at or below -60 dB it is silence.
pub fn gain_to_decibels(gain: f64) -> Decibels {
    if gain <= 0.001 {
        Decibels::SILENCE
    } else {
        Decibels((20.0 * gain.log10()) as f32)
    }
}

fn over(duration: Duration) -> Tween {
    Tween { start_time: StartTime::Immediate, duration, easing: Easing::Linear }
}

fn glide() -> Tween {
    over(Duration::from_millis(GAIN_GLIDE_MS))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Bus {
    Music,
    Cue,
}

/// What the mixer last told kira about one music voice.
#[derive(Clone, Debug, PartialEq)]
pub struct AppliedVoice {
    pub key: TrackKey,
    pub source: Source,
    pub gain: f64,
    pub playing: bool,
}

/// What was preloaded.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PreloadReport {
    pub tracks: usize,
    pub cues: usize,
    pub failed: Vec<String>,
}

pub struct Mixer<B: Backend> {
    manager: AudioManager<B>,
    music_bus: TrackHandle,
    cue_bus: TrackHandle,
    director: MusicDirector,
    loops: BTreeMap<TrackKey, StaticSoundData>,
    daily: BTreeMap<TrackKey, StaticSoundData>,
    /// The recordings, by manifest key, at [`CUE_RATE`].
    recordings: BTreeMap<String, StaticSoundData>,
    voices: BTreeMap<u64, (StaticSoundHandle, AppliedVoice)>,
    sfx: Sfx,
    sfx_gain: f64,
    cue_voices: BTreeMap<u64, StaticSoundHandle>,
    /// Files decoded so far: all of them in `preload`, none after.
    pub decodes: usize,
    /// Every sound started, and on which bus: the track's key, or the cue's recording (`sfx/flip`), `tone` or `noise`.
    pub started: Vec<(Bus, String)>,
}

impl<B: Backend> Mixer<B> {
    pub fn new(backend_settings: B::Settings) -> Result<Self, String> {
        let settings = AudioManagerSettings::<B> {
            capacities: Default::default(),
            main_track_builder: Default::default(),
            internal_buffer_size: 128,
            backend_settings,
        };
        let mut manager = AudioManager::<B>::new(settings).map_err(|_| "the audio backend did not start".to_string())?;
        let music_bus = manager.add_sub_track(TrackBuilder::new()).map_err(|e| format!("music bus: {e:?}"))?;
        let cue_bus = manager.add_sub_track(TrackBuilder::new()).map_err(|e| format!("cue bus: {e:?}"))?;
        Ok(Self {
            manager,
            music_bus,
            cue_bus,
            director: MusicDirector::new(),
            loops: BTreeMap::new(),
            daily: BTreeMap::new(),
            recordings: BTreeMap::new(),
            voices: BTreeMap::new(),
            sfx: Sfx::new(),
            sfx_gain: 1.0,
            cue_voices: BTreeMap::new(),
            decodes: 0,
            started: Vec::new(),
        })
    }

    /// Decodes every track and cue into memory, once. Call with the run's loading step.
    pub fn preload(&mut self, assets: &AudioAssets) -> PreloadReport {
        let mut report = PreloadReport::default();
        for (key, path) in &assets.music {
            if self.loops.contains_key(key) {
                continue;
            }
            self.decodes += 1;
            match decode_ogg(path) {
                Ok(data) => {
                    self.loops.insert(key.clone(), data);
                    self.director.register_loop(key.clone());
                    report.tracks += 1;
                }
                Err(e) => report.failed.push(e),
            }
        }
        for sample in manifest::samples() {
            let Some(path) = assets.cues.get(&sample.cue).filter(|_| !self.recordings.contains_key(&sample.key)) else { continue };
            self.decodes += 1;
            match decode_ogg(path) {
                Ok(data) => {
                    self.recordings.insert(sample.key.clone(), resample(data, CUE_RATE));
                    report.cues += 1;
                }
                Err(e) => report.failed.push(e),
            }
        }
        let seconds = |data: &StaticSoundData| data.frames.len() as f64 / f64::from(data.sample_rate);
        self.sfx.set_samples(self.recordings.iter().map(|(key, data)| (key.clone(), seconds(data))).collect());
        report
    }

    /// The day's piece for a key, rendered: it plays ahead of the recorded loop while Today's Music is on.
    pub fn add_daily_piece(&mut self, key: TrackKey, data: StaticSoundData) {
        self.daily.insert(key.clone(), data);
        self.director.register_daily(key);
    }

    pub fn director(&self) -> &MusicDirector {
        &self.director
    }

    /// The game's music request at `now` ms; the music bus follows.
    pub fn update(&mut self, input: MusicInput, now: f64) {
        self.director.set_input(input, now);
        self.sync();
    }

    /// The clock moves on to `now` ms: fades and the fever duck progress, and the effects queued by then play.
    pub fn advance(&mut self, now: f64) {
        self.director.advance(now);
        self.sync();
        self.sfx.advance(now);
        self.play_cue_events(now);
    }

    /// The settings' effects volume (`sfxGainFromSettings`). Like the TS, it is the level of the cues from here on; one
    /// already sounding keeps its own.
    pub fn set_effects_volume(&mut self, master_volume: f64, sfx_volume: f64) {
        self.sfx_gain = sfx_gain_from_settings(master_volume, sfx_volume);
    }

    /// Plays an effect at `now` ms: `play` calls the [`Sfx`] method for it, with the settings' gain it is handed, as in
    /// `mixer.effect(now, |sfx, gain| sfx.play_flip(gain, tier))`. Effects of one moment go in one call: a second call
    /// first plays what the first queued for "now", as a browser does between two tasks.
    pub fn effect<T>(&mut self, now: f64, play: impl FnOnce(&mut Sfx, f64) -> T) -> T {
        self.sfx.advance(now);
        let result = play(&mut self.sfx, self.sfx_gain);
        self.play_cue_events(now);
        result
    }

    /// The effects' voices kira is playing, or holds for later.
    pub fn cue_voices(&self) -> usize {
        self.cue_voices.values().filter(|handle| handle.state() != PlaybackState::Stopped).count()
    }

    /// Hands kira what the effects have decided.
    fn play_cue_events(&mut self, now: f64) {
        for event in self.sfx.take_events() {
            match event {
                CueEvent::Start(voice) => self.start_cue_voice(&voice, now),
                CueEvent::Stop { id, fade_from, .. } => {
                    if let Some(mut handle) = self.cue_voices.remove(&id) {
                        handle.stop(over(if fade_from.is_some() { Duration::from_secs_f64(FADE_SECONDS) } else { Duration::from_millis(CUT_MS) }));
                    }
                }
            }
        }
        self.cue_voices.retain(|_, handle| handle.state() != PlaybackState::Stopped);
    }

    fn start_cue_voice(&mut self, voice: &Voice, now: f64) {
        let (name, recording) = match &voice.source {
            CueSource::Tone { .. } => ("tone".to_string(), None),
            CueSource::Noise { .. } => ("noise".to_string(), None),
            CueSource::Sample { key, .. } => (manifest::sample(key).map_or_else(String::new, |s| s.cue.clone()), self.recordings.get(*key)),
        };
        let recording = recording.map(|data| Recording { frames: &data.frames, sample_rate: data.sample_rate });
        let sound = StaticSoundData {
            sample_rate: CUE_RATE,
            frames: render_voice(voice, recording, CUE_RATE).into(),
            settings: Default::default(),
            slice: None,
        };
        // A noise may be asked for a moment ahead.
        let wait = Duration::from_secs_f64((voice.start - now / 1000.0).max(0.0));
        let sound = if wait.is_zero() { sound } else { sound.start_time(StartTime::Delayed(wait)) };
        match self.cue_bus.play(sound) {
            Ok(handle) => {
                self.started.push((Bus::Cue, name));
                self.cue_voices.insert(voice.id, handle);
            }
            Err(e) => eprintln!("cue {name}: {e:?}"),
        }
    }

    /// The music bus as kira was last told it.
    pub fn music_bus(&self) -> Vec<AppliedVoice> {
        self.voices.values().map(|(_, applied)| applied.clone()).collect()
    }

    /// kira's playback state of each music voice (after the backend has processed the commands).
    pub fn music_playback_states(&self) -> Vec<(TrackKey, PlaybackState)> {
        self.voices.values().map(|(handle, applied)| (applied.key.clone(), handle.state())).collect()
    }

    pub fn manager_mut(&mut self) -> &mut AudioManager<B> {
        &mut self.manager
    }

    fn data_for(&self, voice: &VoiceState) -> Option<(Source, StaticSoundData)> {
        let source = voice.source?;
        let data = match source {
            Source::Daily => self.daily.get(&voice.key),
            Source::Loop => self.loops.get(&voice.key),
        }?;
        Some((source, data.clone()))
    }

    /// Brings the music bus in line with the director: start, glide, pause, resume, stop.
    fn sync(&mut self) {
        let wanted = self.director.voices();
        let live: Vec<u64> = wanted.iter().map(|v| v.id).collect();
        let gone: Vec<u64> = self.voices.keys().copied().filter(|id| !live.contains(id)).collect();
        for id in gone {
            if let Some((mut handle, _)) = self.voices.remove(&id) {
                handle.stop(Tween::default());
            }
        }
        for voice in &wanted {
            if let Some((handle, applied)) = self.voices.get_mut(&voice.id) {
                if applied.gain != voice.gain {
                    handle.set_volume(gain_to_decibels(voice.gain), glide());
                    applied.gain = voice.gain;
                }
                if applied.playing != voice.playing {
                    if voice.playing {
                        handle.resume(Tween::default());
                    } else {
                        handle.pause(Tween::default());
                    }
                    applied.playing = voice.playing;
                }
                continue;
            }
            let Some((source, data)) = self.data_for(voice) else { continue };
            if !voice.playing && voice.fade != crate::director::Fade::Out {
                // Not started until it should be heard: a paused track costs nothing.
                continue;
            }
            let data = data.loop_region(..).volume(gain_to_decibels(voice.gain));
            match self.music_bus.play(data) {
                Ok(handle) => {
                    self.started.push((Bus::Music, voice.key.to_string()));
                    self.voices.insert(voice.id, (handle, AppliedVoice { key: voice.key.clone(), source, gain: voice.gain, playing: true }));
                }
                Err(e) => eprintln!("music {}: {e:?}", voice.key),
            }
        }
    }
}
