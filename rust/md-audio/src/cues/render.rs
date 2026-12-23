//! A [`Voice`] turned into samples: the tone, the filtered noise or the recording, under its gain.
//!
//! The nodes are Chrome's (`webaudio`), so an effect sounds as the TypeScript's does; `tests/cue_render.rs` compares
//! every cue with Chrome's render of it. Recordings are decoded by `decode` before this runs, never here.

use std::sync::{Arc, Mutex, OnceLock};

use kira::Frame;

use super::{Source, Voice, FADE_SECONDS, SILENCE};
use crate::webaudio::{biquad, oscillator, Param, Pitch};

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

/// A recording in memory.
#[derive(Clone, Copy)]
pub struct Recording<'a> {
    pub frames: &'a [Frame],
    pub sample_rate: u32,
}

/// The voice's samples at `rate`, from its first frame (`Voice::frame` of its start) on. `recording` is the one its
/// source names; without it a recorded voice is silent.
pub fn render_voice(voice: &Voice, recording: Option<Recording>, rate: u32) -> Vec<Frame> {
    let sample_rate = f64::from(rate);
    let first = voice.frame(voice.start, sample_rate);
    let length = voice.frame(voice.stop, sample_rate).saturating_sub(first);
    let mut gain = vec![0f32; length];
    voice.gain.fill(&mut gain, first, sample_rate);
    let mono = |signal: Vec<f32>| signal.iter().zip(&gain).map(|(v, g)| Frame { left: v * g, right: v * g }).collect();
    match &voice.source {
        Source::Tone { wave, hz } => mono(oscillator(*wave, &Pitch::Ramped(hz), 0.0, voice.start, voice.stop, rate)),
        Source::Noise { filter, hz, q } => {
            let noise = effect_noise(rate);
            // The loop starts at its own first sample, a fraction of a frame late if the voice does.
            let late = (first as f64 - voice.start * sample_rate).max(0.0) as f32;
            let mut signal: Vec<f32> = (0..length)
                .map(|i| noise[i % noise.len()] * (1.0 - late) + noise[(i + 1) % noise.len()] * late)
                .collect();
            biquad(&mut signal, *filter, hz, *q, first, rate);
            mono(signal)
        }
        Source::Sample { rate: speed, detune_cents, .. } => {
            let Some(recording) = recording else { return vec![Frame::ZERO; length] };
            let step = speed * 2f64.powf(detune_cents / 1200.0) * f64::from(recording.sample_rate) / sample_rate;
            let read = |i: usize| recording.frames.get(i).copied().unwrap_or(Frame::ZERO);
            gain.iter()
                .enumerate()
                .map(|(i, &g)| {
                    let position = i as f64 * step;
                    let along = position.fract() as f32;
                    let (a, b) = (read(position as usize), read(position as usize + 1));
                    (a * (1.0 - along) + b * along) * g
                })
                .collect()
        }
    }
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
