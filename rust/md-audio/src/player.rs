//! What makes the mixer's decisions heard. The [`crate::mixer`] says "start this loop at that gain" and "play this
//! voice"; a [`Player`] does it: [`KiraPlayer`] natively and in the tests, the browser's own audio on the web
//! (`md-app`'s `web_audio.rs`).

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;

use kira::backend::Backend;
use kira::info::Info;
use kira::sound::static_sound::{StaticSoundData, StaticSoundHandle};
use kira::sound::{PlaybackState, Sound, SoundData};
use kira::track::{TrackBuilder, TrackHandle};
use kira::{interpolate_frame, AudioManager, AudioManagerSettings, Easing, Frame, StartTime, Tween};

use crate::cues::render::VoiceStream;
use crate::mixer::{gain_to_decibels, CUE_RATE, GAIN_GLIDE_MS};

pub trait Player {
    /// A piece of music in memory, ready to loop.
    type Clip: Clone;

    /// Starts a clip looping at a gain. `id` names it from here on.
    fn play_loop(&mut self, id: u64, clip: &Self::Clip, gain: f64) -> Result<(), String>;
    /// Glides a loop to another gain over [`GAIN_GLIDE_MS`].
    fn set_loop_gain(&mut self, id: u64, gain: f64);
    /// Pauses a loop where it is, or goes on from there.
    fn set_loop_playing(&mut self, id: u64, playing: bool);
    fn stop_loop(&mut self, id: u64);

    /// Plays an effect's voice (made at [`CUE_RATE`]) after `wait` seconds.
    fn play_voice(&mut self, id: u64, voice: VoiceStream, wait: f64) -> Result<(), String>;
    /// Fades a voice out over `seconds` and drops it.
    fn stop_voice(&mut self, id: u64, seconds: f64);
    /// The voices playing or waiting to.
    fn voices(&self) -> usize;

    /// Once a frame.
    fn tick(&mut self) {}
    /// The player pressed something: a browser lets sound start only then.
    fn unlock(&mut self) {}
}

impl<P: Player + ?Sized> Player for Box<P> {
    type Clip = P::Clip;

    fn play_loop(&mut self, id: u64, clip: &Self::Clip, gain: f64) -> Result<(), String> {
        (**self).play_loop(id, clip, gain)
    }
    fn set_loop_gain(&mut self, id: u64, gain: f64) {
        (**self).set_loop_gain(id, gain)
    }
    fn set_loop_playing(&mut self, id: u64, playing: bool) {
        (**self).set_loop_playing(id, playing)
    }
    fn stop_loop(&mut self, id: u64) {
        (**self).stop_loop(id)
    }
    fn play_voice(&mut self, id: u64, voice: VoiceStream, wait: f64) -> Result<(), String> {
        (**self).play_voice(id, voice, wait)
    }
    fn stop_voice(&mut self, id: u64, seconds: f64) {
        (**self).stop_voice(id, seconds)
    }
    fn voices(&self) -> usize {
        (**self).voices()
    }
    fn tick(&mut self) {
        (**self).tick()
    }
    fn unlock(&mut self) {
        (**self).unlock()
    }
}

fn over(duration: Duration) -> Tween {
    Tween { start_time: StartTime::Immediate, duration, easing: Easing::Linear }
}

/// kira, on the device backend (cargo feature `device`) or on its mock backend, which opens nothing.
pub struct KiraPlayer<B: Backend> {
    manager: AudioManager<B>,
    music_bus: TrackHandle,
    cue_bus: TrackHandle,
    loops: BTreeMap<u64, StaticSoundHandle>,
    voices: BTreeMap<u64, Arc<VoiceControl>>,
}

impl<B: Backend> KiraPlayer<B> {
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
        Ok(Self { manager, music_bus, cue_bus, loops: BTreeMap::new(), voices: BTreeMap::new() })
    }

    pub fn manager_mut(&mut self) -> &mut AudioManager<B> {
        &mut self.manager
    }

    pub fn loop_state(&self, id: u64) -> Option<PlaybackState> {
        self.loops.get(&id).map(StaticSoundHandle::state)
    }
}

impl<B: Backend> Player for KiraPlayer<B> {
    type Clip = StaticSoundData;

    fn play_loop(&mut self, id: u64, clip: &StaticSoundData, gain: f64) -> Result<(), String> {
        let data = clip.clone().loop_region(..).volume(gain_to_decibels(gain));
        let handle = self.music_bus.play(data).map_err(|e| format!("{e:?}"))?;
        self.loops.insert(id, handle);
        Ok(())
    }

    fn set_loop_gain(&mut self, id: u64, gain: f64) {
        if let Some(handle) = self.loops.get_mut(&id) {
            handle.set_volume(gain_to_decibels(gain), over(Duration::from_millis(GAIN_GLIDE_MS)));
        }
    }

    fn set_loop_playing(&mut self, id: u64, playing: bool) {
        match self.loops.get_mut(&id) {
            Some(handle) if playing => handle.resume(Tween::default()),
            Some(handle) => handle.pause(Tween::default()),
            None => {}
        }
    }

    fn stop_loop(&mut self, id: u64) {
        if let Some(mut handle) = self.loops.remove(&id) {
            handle.stop(Tween::default());
        }
    }

    fn play_voice(&mut self, id: u64, voice: VoiceStream, wait: f64) -> Result<(), String> {
        let control = self.cue_bus.play(VoiceSound::new(voice, wait)).map_err(|e| format!("{e:?}"))?;
        self.voices.retain(|_, voice| !voice.finished.load(Ordering::Relaxed));
        self.voices.insert(id, control);
        Ok(())
    }

    fn stop_voice(&mut self, id: u64, seconds: f64) {
        if let Some(voice) = self.voices.remove(&id) {
            voice.fade.store((seconds as f32).max(0.001).to_bits(), Ordering::Relaxed);
        }
    }

    fn voices(&self) -> usize {
        self.voices.values().filter(|voice| !voice.finished.load(Ordering::Relaxed)).count()
    }
}

/// What the game and the audio callback tell each other about a voice.
struct VoiceControl {
    /// Seconds to fade out over, as the bits of an `f32`; 0 while it plays on.
    fade: AtomicU32,
    finished: AtomicBool,
}

/// A voice made while it sounds, in kira's audio callback, at the device's own rate.
struct VoiceSound {
    stream: VoiceStream,
    control: Arc<VoiceControl>,
    /// Seconds until it starts.
    wait: f64,
    made: [Frame; 128],
    made_len: usize,
    made_at: usize,
    /// The samples around the one being played, which is `around[1]`, and how far on from it the device is.
    around: [Frame; 4],
    along: f64,
    /// Samples of silence read after the voice's own.
    past_end: usize,
    level: f32,
}

impl VoiceSound {
    fn new(stream: VoiceStream, wait: f64) -> Self {
        let control = Arc::new(VoiceControl { fade: AtomicU32::new(0), finished: AtomicBool::new(false) });
        let mut sound = Self { stream, control, wait, made: [Frame::ZERO; 128], made_len: 0, made_at: 0, around: [Frame::ZERO; 4], along: 0.0, past_end: 0, level: 1.0 };
        for slot in 1..4 {
            sound.around[slot] = sound.next_sample();
        }
        sound
    }

    fn next_sample(&mut self) -> Frame {
        if self.made_at == self.made_len {
            self.made_len = self.stream.next(&mut self.made);
            self.made_at = 0;
            if self.made_len == 0 {
                self.past_end += 1;
                return Frame::ZERO;
            }
        }
        self.made_at += 1;
        self.made[self.made_at - 1]
    }
}

impl Sound for VoiceSound {
    fn process(&mut self, out: &mut [Frame], dt: f64, _: &Info) {
        let fade = f32::from_bits(self.control.fade.load(Ordering::Relaxed));
        for slot in out {
            *slot = Frame::ZERO;
            if self.wait > 0.0 && fade == 0.0 {
                self.wait -= dt;
                continue;
            }
            if fade > 0.0 {
                self.level -= dt as f32 / fade;
            }
            if self.level <= 0.0 || self.past_end > 3 {
                self.control.finished.store(true, Ordering::Relaxed);
                continue;
            }
            let [a, b, c, d] = self.around;
            *slot = interpolate_frame(a, b, c, d, self.along as f32) * self.level;
            self.along += dt * f64::from(CUE_RATE);
            while self.along >= 1.0 - 1e-9 {
                self.along = (self.along - 1.0).max(0.0);
                let next = self.next_sample();
                self.around = [self.around[1], self.around[2], self.around[3], next];
            }
        }
    }

    fn finished(&self) -> bool {
        self.control.finished.load(Ordering::Relaxed)
    }
}

impl SoundData for VoiceSound {
    type Error = std::convert::Infallible;
    type Handle = Arc<VoiceControl>;

    fn into_sound(self) -> Result<(Box<dyn Sound>, Self::Handle), Self::Error> {
        let control = self.control.clone();
        Ok((Box::new(self), control))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cues::render::render_voice;
    use crate::cues::{CueEvent, Sfx};
    use kira::info::MockInfoBuilder;

    /// What the audio callback makes, a little at a time, is the voice as it is made whole.
    #[test]
    fn a_voice_made_while_it_sounds_is_the_voice_made_whole() {
        let mut sfx = Sfx::new();
        sfx.advance(1234.5);
        sfx.play_item_drop(1.0, "legendary");
        sfx.play_relic_fire(1.0, "big");
        sfx.advance(3000.0);
        let info = MockInfoBuilder::new().build();
        let mut compared = 0;
        for event in sfx.take_events() {
            let CueEvent::Start(voice) = event else { continue };
            let whole = render_voice(&voice, None, CUE_RATE);
            let mut sound = VoiceSound::new(VoiceStream::new(voice, None, CUE_RATE), 0.0);
            let mut parts = vec![Frame::ZERO; whole.len()];
            for part in parts.chunks_mut(100) {
                sound.process(part, 1.0 / f64::from(CUE_RATE), &info);
            }
            let worst = whole.iter().zip(&parts).map(|(a, b)| (a.left - b.left).abs()).fold(0.0, f32::max);
            assert!(worst < 1e-5, "{worst}");
            assert!(whole.iter().any(|f| f.left.abs() > 1e-3));
            compared += 1;
        }
        assert!(compared > 3, "{compared}");
    }
}
