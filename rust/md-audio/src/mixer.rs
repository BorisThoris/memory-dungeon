//! The mixer: a music bus that plays what the [`MusicDirector`] says, and a cue bus that plays what [`Sfx`]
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
//! What makes it heard is a [`Player`]: kira natively, the browser on the web. Every test builds it on kira's
//! `MockBackend`, which opens nothing, so no sound leaves the machine. An effect's voice is made while it sounds
//! (`VoiceStream`), so starting one never holds a frame up.

use std::collections::BTreeMap;

use kira::backend::Backend;
use kira::sound::PlaybackState;
use kira::{AudioManager, Decibels};

use crate::assets::AudioAssets;
use crate::cues::render::{Recording, VoiceStream};
use crate::cues::{manifest, sfx_gain_from_settings, CueEvent, Sfx, Source as CueSource, Voice, FADE_SECONDS};
use crate::decode::{decode_ogg, resample};
use crate::director::{MusicDirector, MusicInput, Source, TrackKey, VoiceState};
use crate::player::{KiraPlayer, Player};

/// The music volume follows the director in steps this long (the TS fade timer's tick, `FADE_TICK_MS`), so a duck
/// or a fade step never clicks.
pub const GAIN_GLIDE_MS: u64 = 50;

/// The sample rate the effects are made at; kira turns it into the device's.
pub const CUE_RATE: u32 = 48_000;
/// A voice cut short glides out over this long, so the cut does not click.
const CUT_SECONDS: f64 = 0.003;

/// Linear gain to kira's decibels; at or below -60 dB it is silence.
pub fn gain_to_decibels(gain: f64) -> Decibels {
    if gain <= 0.001 {
        Decibels::SILENCE
    } else {
        Decibels((20.0 * gain.log10()) as f32)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Bus {
    Music,
    Cue,
}

/// What the mixer last told the player about one music voice.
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

/// The mixer on kira.
pub type Mixer<B> = MixerOn<KiraPlayer<B>>;

pub struct MixerOn<P: Player> {
    player: P,
    director: MusicDirector,
    loops: BTreeMap<TrackKey, P::Clip>,
    daily: BTreeMap<TrackKey, P::Clip>,
    /// The recordings, by manifest key, at [`CUE_RATE`].
    recordings: BTreeMap<String, Recording>,
    voices: BTreeMap<u64, AppliedVoice>,
    sfx: Sfx,
    sfx_gain: f64,
    /// Files decoded so far by `preload`; nothing after it adds to them.
    pub decodes: usize,
    /// Every sound started, and on which bus: the track's key, or the cue's recording (`sfx/flip`), `tone` or `noise`.
    pub started: Vec<(Bus, String)>,
}

impl<B: Backend> MixerOn<KiraPlayer<B>> {
    pub fn new(backend_settings: B::Settings) -> Result<Self, String> {
        KiraPlayer::new(backend_settings).map(Self::on)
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
                    self.add_loop(key.clone(), data);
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
                    let data = resample(data, CUE_RATE);
                    self.recordings.insert(sample.key.clone(), Recording { frames: data.frames, sample_rate: data.sample_rate });
                    report.cues += 1;
                }
                Err(e) => report.failed.push(e),
            }
        }
        self.name_recordings();
        report
    }

    /// kira's playback state of each music voice (after the backend has processed the commands).
    pub fn music_playback_states(&self) -> Vec<(TrackKey, PlaybackState)> {
        self.voices.iter().filter_map(|(id, applied)| Some((applied.key.clone(), self.player.loop_state(*id)?))).collect()
    }

    pub fn manager_mut(&mut self) -> &mut AudioManager<B> {
        self.player.manager_mut()
    }
}

impl<P: Player> MixerOn<P> {
    pub fn on(player: P) -> Self {
        Self {
            player,
            director: MusicDirector::new(),
            loops: BTreeMap::new(),
            daily: BTreeMap::new(),
            recordings: BTreeMap::new(),
            voices: BTreeMap::new(),
            sfx: Sfx::new(),
            sfx_gain: 1.0,
            decodes: 0,
            started: Vec::new(),
        }
    }

    pub fn player_mut(&mut self) -> &mut P {
        &mut self.player
    }

    /// A track's recorded loop, decoded.
    pub fn add_loop(&mut self, key: TrackKey, clip: P::Clip) {
        self.loops.insert(key.clone(), clip);
        self.director.register_loop(key);
    }

    /// A recorded cue (`sfx/<stem>`), decoded, at [`CUE_RATE`]. Two manifest keys may name one recording.
    pub fn add_recording(&mut self, cue: &str, recording: Recording) {
        for sample in manifest::samples().iter().filter(|s| s.cue == cue) {
            self.recordings.insert(sample.key.clone(), recording.clone());
        }
        self.name_recordings();
    }

    /// Tells the effects which recordings there are.
    fn name_recordings(&mut self) {
        self.sfx.set_samples(self.recordings.iter().map(|(key, recording)| (key.clone(), recording.seconds())).collect());
    }

    /// The day's piece for a key, rendered: it plays ahead of the recorded loop while Today's Music is on.
    pub fn add_daily_piece(&mut self, key: TrackKey, data: P::Clip) {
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
        self.player.tick();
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

    /// The effects' voices playing, or held for later.
    pub fn cue_voices(&self) -> usize {
        self.player.voices()
    }

    /// Hands the player what the effects have decided.
    fn play_cue_events(&mut self, now: f64) {
        for event in self.sfx.take_events() {
            match event {
                CueEvent::Start(voice) => self.start_cue_voice(voice, now),
                CueEvent::Stop { id, fade_from, .. } => self.player.stop_voice(id, if fade_from.is_some() { FADE_SECONDS } else { CUT_SECONDS }),
            }
        }
    }

    fn start_cue_voice(&mut self, voice: Voice, now: f64) {
        let (name, recording) = match &voice.source {
            CueSource::Tone { .. } => ("tone".to_string(), None),
            CueSource::Noise { .. } => ("noise".to_string(), None),
            CueSource::Sample { key, .. } => (manifest::sample(key).map_or_else(String::new, |s| s.cue.clone()), self.recordings.get(*key).cloned()),
        };
        // A noise may be asked for a moment ahead.
        let wait = (voice.start - now / 1000.0).max(0.0);
        match self.player.play_voice(voice.id, VoiceStream::new(voice, recording, CUE_RATE), wait) {
            Ok(()) => self.started.push((Bus::Cue, name)),
            Err(e) => eprintln!("cue {name}: {e}"),
        }
    }

    /// The music bus as the player was last told it.
    pub fn music_bus(&self) -> Vec<AppliedVoice> {
        self.voices.values().cloned().collect()
    }

    fn clip_for(&self, voice: &VoiceState) -> Option<(Source, P::Clip)> {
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
            self.voices.remove(&id);
            self.player.stop_loop(id);
        }
        for voice in &wanted {
            if let Some(applied) = self.voices.get_mut(&voice.id) {
                if applied.gain != voice.gain {
                    self.player.set_loop_gain(voice.id, voice.gain);
                    applied.gain = voice.gain;
                }
                if applied.playing != voice.playing {
                    self.player.set_loop_playing(voice.id, voice.playing);
                    applied.playing = voice.playing;
                }
                continue;
            }
            let Some((source, clip)) = self.clip_for(voice) else { continue };
            if !voice.playing && voice.fade != crate::director::Fade::Out {
                // Not started until it should be heard: a paused track costs nothing.
                continue;
            }
            match self.player.play_loop(voice.id, &clip, voice.gain) {
                Ok(()) => {
                    self.started.push((Bus::Music, voice.key.to_string()));
                    self.voices.insert(voice.id, AppliedVoice { key: voice.key.clone(), source, gain: voice.gain, playing: true });
                }
                Err(e) => eprintln!("music {}: {e}", voice.key),
            }
        }
    }
}
