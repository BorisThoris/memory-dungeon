//! The mixer on kira: a music bus that plays what the [`MusicDirector`] says, and a cue bus for the game's sounds.
//!
//! Everything is decoded into memory by [`Mixer::preload`] when the run loads (the music, the day's pieces handed in
//! with [`Mixer::add_daily_piece`], every cue); after that nothing is read or decoded in play (`decodes` counts it).
//! The music bus is the only place a track plays: cues are looked up by cue name only, and the cue set holds no music
//! file (AGENTS.md rule 1: a realm loop is not also played anywhere else).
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
use crate::decode::decode_ogg;
use crate::director::{music_gain_from_settings, MusicDirector, MusicInput, Source, TrackKey, VoiceState};

/// The music volume follows the director in steps this long (the TS fade timer's tick, `FADE_TICK_MS`), so a duck
/// or a fade step never clicks.
pub const GAIN_GLIDE_MS: u64 = 50;

/// Linear gain to kira's decibels; at or below -60 dB it is silence.
pub fn gain_to_decibels(gain: f64) -> Decibels {
    if gain <= 0.001 {
        Decibels::SILENCE
    } else {
        Decibels((20.0 * gain.log10()) as f32)
    }
}

fn glide() -> Tween {
    Tween { start_time: StartTime::Immediate, duration: Duration::from_millis(GAIN_GLIDE_MS), easing: Easing::Linear }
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
    cues: BTreeMap<String, StaticSoundData>,
    voices: BTreeMap<u64, (StaticSoundHandle, AppliedVoice)>,
    cue_handles: Vec<StaticSoundHandle>,
    /// Files decoded so far: all of them in `preload`, none after.
    pub decodes: usize,
    /// Every sound started, and on which bus (the key or the cue name).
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
            cues: BTreeMap::new(),
            voices: BTreeMap::new(),
            cue_handles: Vec::new(),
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
        for (name, path) in &assets.cues {
            if self.cues.contains_key(name) {
                continue;
            }
            self.decodes += 1;
            match decode_ogg(path) {
                Ok(data) => {
                    self.cues.insert(name.clone(), data);
                    report.cues += 1;
                }
                Err(e) => report.failed.push(e),
            }
        }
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

    /// The clock moves on: fades and the fever duck progress.
    pub fn advance(&mut self, now: f64) {
        self.director.advance(now);
        self.sync();
    }

    /// The sound-effects level (`master x sfx`, as `gameSfx` stacks it) on the cue bus.
    pub fn set_cue_volume(&mut self, master_volume: f64, sfx_volume: f64) {
        self.cue_bus.set_volume(gain_to_decibels(music_gain_from_settings(master_volume, sfx_volume)), glide());
    }

    /// Plays a preloaded cue (`sfx/<name>` or `ui/<name>`) on the cue bus.
    pub fn play_cue(&mut self, name: &str) -> Result<(), String> {
        let data = self.cues.get(name).ok_or_else(|| format!("no preloaded cue {name:?}"))?.clone();
        let handle = self.cue_bus.play(data).map_err(|e| format!("cue {name}: {e:?}"))?;
        self.started.push((Bus::Cue, name.to_string()));
        self.cue_handles.retain(|h| h.state() != PlaybackState::Stopped);
        self.cue_handles.push(handle);
        Ok(())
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
