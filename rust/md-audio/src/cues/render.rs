//! A [`Voice`] turned into samples: the tone, the filtered noise or the recording, under its gain.
//!
//! [`VoiceStream`] makes a voice a stretch at a time: the longest takes over 10 ms to make whole, which would be a
//! late frame. [`render_voice`] is the same thing all at once.
//!
//! The nodes are Chrome's (`webaudio`), so an effect sounds as the TypeScript's does; `tests/cue_render.rs` compares
//! every cue with Chrome's render of it. Recordings are decoded by `decode` before this runs, never here.

use std::sync::{Arc, Mutex, OnceLock};

use kira::Frame;

use super::{Source, Voice, FADE_SECONDS, SILENCE};
use crate::webaudio::{Biquad, Param, RampedTone, Wave, WaveTables};

/// Noise from a xorshift generator, between -1 and 1: the same samples as the TS (`getNoiseBuffer`).
pub fn xorshift_noise(seed: u32, length: usize) -> Vec<f32> {
    let mut x = seed;
    (0..length)
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            (f64::from(x) / 4_294_967_295.0 * 2.0 - 1.0) as f32
        })
        .collect()
}

/// The effects' second of noise at a sample rate, made once.
fn effect_noise(rate: u32) -> Arc<Vec<f32>> {
    static MADE: OnceLock<Mutex<Vec<(u32, Arc<Vec<f32>>)>>> = OnceLock::new();
    let mut made = MADE.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, noise)) = made.iter().find(|(r, _)| *r == rate) {
        return noise.clone();
    }
    let noise = Arc::new(xorshift_noise(0x9e37_79b9, rate as usize));
    made.push((rate, noise.clone()));
    noise
}

/// Makes the wave tables and the noise at a sample rate, which the first voice would otherwise wait for: one of
/// them at each `step` from 0, until it answers false.
pub fn warm(step: usize, rate: u32) -> bool {
    match [Wave::Sine, Wave::Square, Wave::Sawtooth, Wave::Triangle].get(step) {
        Some(&wave) => drop(WaveTables::get(wave, rate)),
        None => drop(effect_noise(rate)),
    }
    step < 4
}

/// A recording in memory.
#[derive(Clone, Debug)]
pub struct Recording {
    pub frames: Arc<[Frame]>,
    pub sample_rate: u32,
}

impl Recording {
    pub fn seconds(&self) -> f64 {
        self.frames.len() as f64 / f64::from(self.sample_rate)
    }
}

enum Signal {
    Tone(RampedTone),
    /// Looped noise. The loop starts at its own first sample, a fraction of a frame `late` if the voice does.
    Noise { noise: Arc<Vec<f32>>, late: f32, filter: Biquad },
    /// A recording, read `step` of its frames at a time.
    Recorded { recording: Recording, step: f64 },
    /// A recorded voice whose recording is not in memory.
    Silent,
}

/// The samples made at a time.
const BLOCK: usize = 128;

/// A voice being made sound, from its first frame (`Voice::frame` of its start) on.
pub struct VoiceStream {
    voice: Voice,
    signal: Signal,
    rate: u32,
    first: usize,
    length: usize,
    done: usize,
}

impl VoiceStream {
    /// `recording` is the one the voice's source names.
    pub fn new(voice: Voice, recording: Option<Recording>, rate: u32) -> Self {
        let sample_rate = f64::from(rate);
        let first = voice.frame(voice.start, sample_rate);
        let length = voice.frame(voice.stop, sample_rate).saturating_sub(first);
        let signal = match (&voice.source, recording) {
            (Source::Tone { wave, .. }, _) => Signal::Tone(RampedTone::new(*wave, 0.0, first, rate)),
            (Source::Noise { filter, hz, q }, _) => Signal::Noise {
                noise: effect_noise(rate),
                late: (first as f64 - voice.start * sample_rate).max(0.0) as f32,
                filter: Biquad::new(*filter, hz, *q, rate),
            },
            (Source::Sample { rate: speed, detune_cents, .. }, Some(recording)) => {
                let step = speed * 2f64.powf(detune_cents / 1200.0) * f64::from(recording.sample_rate) / sample_rate;
                Signal::Recorded { recording, step }
            }
            (Source::Sample { .. }, None) => Signal::Silent,
        };
        Self { voice, signal, rate, first, length, done: 0 }
    }

    /// Samples still to come.
    pub fn left(&self) -> usize {
        self.length - self.done
    }

    /// Makes the next samples and says how many: fewer than asked for at the voice's end. Nothing is allocated here:
    /// it runs in the audio callback.
    pub fn next(&mut self, out: &mut [Frame]) -> usize {
        let total = out.len().min(self.left());
        let sample_rate = f64::from(self.rate);
        for block in out[..total].chunks_mut(BLOCK) {
            let (from, count) = (self.first + self.done, block.len());
            let (mut gain, mut mono) = ([0f32; BLOCK], [0f32; BLOCK]);
            let (gain, mono) = (&mut gain[..count], &mut mono[..count]);
            self.voice.gain.fill(gain, from, sample_rate);
            match (&mut self.signal, &self.voice.source) {
                (Signal::Tone(tone), Source::Tone { hz, .. }) => tone.next(hz, mono),
                (Signal::Noise { noise, late, filter }, Source::Noise { hz, .. }) => {
                    for (i, slot) in (self.done..).zip(mono.iter_mut()) {
                        *slot = noise[i % noise.len()] * (1.0 - *late) + noise[(i + 1) % noise.len()] * *late;
                    }
                    filter.next(mono, hz, from);
                }
                (Signal::Recorded { recording, step }, _) => {
                    let read = |i: usize| recording.frames.get(i).copied().unwrap_or(Frame::ZERO);
                    for (i, (slot, &g)) in (self.done..).zip(block.iter_mut().zip(gain.iter())) {
                        let position = i as f64 * *step;
                        let along = position.fract() as f32;
                        let (a, b) = (read(position as usize), read(position as usize + 1));
                        *slot = (a * (1.0 - along) + b * along) * g;
                    }
                    self.done += count;
                    continue;
                }
                _ => {}
            }
            for (slot, (v, g)) in block.iter_mut().zip(mono.iter().zip(gain.iter())) {
                *slot = Frame { left: v * g, right: v * g };
            }
            self.done += count;
        }
        total
    }
}

/// The voice's samples at `rate`, all at once.
pub fn render_voice(voice: &Voice, recording: Option<Recording>, rate: u32) -> Vec<Frame> {
    let mut stream = VoiceStream::new(voice.clone(), recording, rate);
    let mut out = vec![Frame::ZERO; stream.left()];
    stream.next(&mut out);
    out
}

/// Applies a stop (`CueEvent::Stop`) to a voice's rendered samples: cut at `at`, or faded from `fade_from`.
pub fn cut_voice(frames: &mut Vec<Frame>, voice: &Voice, at: f64, fade_from: Option<f64>, rate: u32) {
    let sample_rate = f64::from(rate);
    let first = voice.frame(voice.start, sample_rate);
    let cut = voice.frame(at, sample_rate).saturating_sub(first);
    let Some(from) = fade_from else {
        frames.truncate(cut);
        return;
    };
    let end = voice.frame(at + FADE_SECONDS + 0.005, sample_rate).saturating_sub(first);
    frames.truncate(end);
    if cut >= frames.len() {
        return;
    }
    let mut was = vec![0f32; frames.len() - cut];
    voice.gain.fill(&mut was, first + cut, sample_rate);
    let mut now = vec![0f32; was.len()];
    Param::new(from).set(from, at).exponential(SILENCE, at + FADE_SECONDS).fill(&mut now, first + cut, sample_rate);
    for ((frame, was), now) in frames[cut..].iter_mut().zip(&was).zip(&now) {
        *frame *= now / was.max(1e-9);
    }
}
