//! The few Web Audio nodes the game's sound is built from, as plain functions over sample buffers.
//!
//! The TypeScript game builds its instruments and effects out of `OscillatorNode`, `GainNode`, `BiquadFilterNode`,
//! `StereoPannerNode` and `DynamicsCompressorNode`, and Chrome turns them into samples. The spec leaves much of that
//! open (how a saw is band-limited, what the compressor's curve is), so to sound the same this file follows what
//! Chrome does. `tests/webaudio_probes.rs` compares each node on its own with samples Chrome rendered.
//!
//! Times are in seconds, on the clock of the buffer being rendered. Nothing here opens an audio device.
//!
//! The wavetables' ranges and the compressor's curve and release follow Chromium's Blink (`periodic_wave.cc`,
//! `dynamics_compressor.cc`), whose licence is this:
//!
//! > Copyright (C) 2011-2012 Google Inc. All rights reserved.
//! >
//! > Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
//! > following conditions are met:
//! >
//! > 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the
//! >    following disclaimer.
//! > 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the
//! >    following disclaimer in the documentation and/or other materials provided with the distribution.
//! > 3. Neither the name of Google Inc. nor the names of its contributors may be used to endorse or promote products
//! >    derived from this software without specific prior written permission.
//! >
//! > THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED
//! > WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A
//! > PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY
//! > DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
//! > PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
//! > CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR
//! > OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

use std::f64::consts::PI;
use std::sync::{Arc, Mutex, OnceLock};

/// Chrome works through a graph in blocks of this many frames.
const BLOCK: usize = 128;

/// The first frame of a tone that starts at `time` (and the frame after the last of one that stops then): strictly
/// the next whole frame, so a start a rounding error past a frame waits for the one after.
pub fn tone_frame(time: f64, rate: f64) -> usize {
    (time * rate).ceil().max(0.0) as usize
}

/// The same for a voice that plays a buffer, which Chrome lets start on the frame just passed if `time` is less than
/// a few ten-thousandths of a frame past it.
pub fn buffer_frame(time: f64, rate: f64) -> usize {
    let frame = time * rate;
    (if frame - frame.floor() < 1.0 / 4096.0 { frame.floor() } else { frame.ceil() }).max(0.0) as usize
}

/// The frame a parameter's event at `time` takes hold on: strictly the next, except that a block takes up every event
/// not after its own start. A burst of noise can so start a frame before its envelope does, in Chrome and here.
fn event_frame(time: f64, rate: f64) -> usize {
    let next = tone_frame(time, rate);
    match next.checked_sub(1) {
        Some(before) if before % BLOCK == 0 && time <= before as f64 / rate => before,
        _ => next,
    }
}

// ---------------------------------------------------------------------------------------------------- AudioParam

#[derive(Clone, Copy, Debug, PartialEq)]
enum Ramp {
    /// `setValueAtTime`.
    Step,
    /// `linearRampToValueAtTime`.
    Linear,
    /// `exponentialRampToValueAtTime`.
    Exponential,
}

/// An `AudioParam`: a value, and the ramps scheduled on it. Events are added in time order.
#[derive(Clone, Debug, PartialEq)]
pub struct Param {
    initial: f64,
    events: Vec<(f64, f64, Ramp)>,
}

impl Param {
    pub fn new(initial: f64) -> Self {
        Self { initial, events: Vec::new() }
    }

    fn push(mut self, value: f64, time: f64, ramp: Ramp) -> Self {
        debug_assert!(self.events.last().is_none_or(|e| e.0 <= time), "events go in time order");
        self.events.push((time, value, ramp));
        self
    }

    pub fn set(self, value: f64, time: f64) -> Self {
        self.push(value, time, Ramp::Step)
    }

    pub fn linear(self, value: f64, time: f64) -> Self {
        self.push(value, time, Ramp::Linear)
    }

    pub fn exponential(self, value: f64, time: f64) -> Self {
        self.push(value, time, Ramp::Exponential)
    }

    /// `cancelScheduledValues`: drops every event from `time` on.
    pub fn cancel(mut self, time: f64) -> Self {
        self.events.retain(|e| e.0 < time);
        self
    }

    /// The events in order, by their Web Audio names: (`set`, `linear` or `exponential`, value, time).
    pub fn events(&self) -> impl Iterator<Item = (&'static str, f64, f64)> + '_ {
        self.events.iter().map(|&(time, value, ramp)| {
            let name = match ramp {
                Ramp::Step => "set",
                Ramp::Linear => "linear",
                Ramp::Exponential => "exponential",
            };
            (name, value, time)
        })
    }

    /// The value at `time`.
    pub fn at(&self, time: f64) -> f64 {
        let next = self.events.partition_point(|e| e.0 <= time);
        let (from_time, from) = if next == 0 { (0.0, self.initial) } else { (self.events[next - 1].0, self.events[next - 1].1) };
        let Some(&(to_time, to, ramp)) = self.events.get(next) else { return from };
        let along = (time - from_time) / (to_time - from_time);
        match ramp {
            Ramp::Step => from,
            Ramp::Linear => from + (to - from) * along,
            Ramp::Exponential if from * to > 0.0 => from * (to / from).powf(along),
            Ramp::Exponential => from,
        }
    }

    /// The value at each frame from `first` on, into `out`.
    pub fn fill(&self, out: &mut [f32], first: usize, rate: f64) {
        let mut i = 0;
        while i < out.len() {
            let time = (first + i) as f64 / rate;
            let next = self.events.iter().position(|e| first + i < event_frame(e.0, rate)).unwrap_or(self.events.len());
            let end = self.events.get(next).map_or(out.len(), |e| (event_frame(e.0, rate) - first).min(out.len()));
            let (from_time, from) = if next == 0 { (0.0, self.initial) } else { (self.events[next - 1].0, self.events[next - 1].1) };
            match self.events.get(next) {
                Some(&(to_time, to, Ramp::Linear)) => {
                    for (k, slot) in out[i..end].iter_mut().enumerate() {
                        let t = (first + i + k) as f64 / rate;
                        *slot = (from + (to - from) * (t - from_time) / (to_time - from_time)) as f32;
                    }
                }
                Some(&(to_time, to, Ramp::Exponential)) if from * to > 0.0 => {
                    // One multiplication a frame instead of a power.
                    let step = (to / from).powf(1.0 / ((to_time - from_time) * rate));
                    let mut value = from * (to / from).powf((time - from_time) / (to_time - from_time));
                    for slot in &mut out[i..end] {
                        *slot = value as f32;
                        value *= step;
                    }
                }
                _ => out[i..end].fill(from as f32),
            }
            i = end;
        }
    }
}

// ------------------------------------------------------------------------------------------------ OscillatorNode

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Wave {
    Sine,
    Square,
    Sawtooth,
    Triangle,
}

impl Wave {
    /// The Web Audio name (`OscillatorType`).
    pub fn as_str(self) -> &'static str {
        match self {
            Wave::Sine => "sine",
            Wave::Square => "square",
            Wave::Sawtooth => "sawtooth",
            Wave::Triangle => "triangle",
        }
    }

    /// The `n`-th sine harmonic of the ideal shape.
    fn harmonic(self, n: usize) -> f64 {
        let factor = 2.0 / (n as f64 * PI);
        match self {
            Wave::Sine => f64::from(n == 1),
            Wave::Square if n % 2 == 1 => 2.0 * factor,
            Wave::Sawtooth => factor * if n % 2 == 1 { 1.0 } else { -1.0 },
            Wave::Triangle if n % 2 == 1 => 2.0 * factor * factor * if (n - 1) / 2 % 2 == 1 { -1.0 } else { 1.0 },
            _ => 0.0,
        }
    }
}

/// A shape as tables of one cycle, each a third of an octave poorer in harmonics than the last, so no note folds
/// back below half the sample rate.
pub struct WaveTables {
    size: usize,
    /// Half the sample rate over the harmonics of the richest table: the pitch it is meant for.
    lowest_hz: f64,
    tables: Vec<Vec<f32>>,
}

const TABLES_PER_OCTAVE: f64 = 3.0;

impl WaveTables {
    /// The tables for a shape at a sample rate, built once and shared.
    pub fn get(wave: Wave, rate: u32) -> Arc<WaveTables> {
        type Cache = Mutex<Vec<((Wave, u32), Arc<WaveTables>)>>;
        static CACHE: OnceLock<Cache> = OnceLock::new();
        let mut cache = CACHE.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, tables)) = cache.iter().find(|(key, _)| *key == (wave, rate)) {
            return tables.clone();
        }
        let tables = Arc::new(Self::build(wave, rate));
        cache.push(((wave, rate), tables.clone()));
        tables
    }

    fn build(wave: Wave, rate: u32) -> Self {
        let size: usize = if rate <= 24_000 {
            2048
        } else if rate <= 88_200 {
            4096
        } else {
            16_384
        };
        let harmonics = size / 2;
        let count = (0.5 + TABLES_PER_OCTAVE * (size as f64).log2()) as usize;
        let mut tables: Vec<Vec<f32>> = Vec::with_capacity(count);
        let mut scale = 1.0;
        for index in 0..count {
            let kept = (harmonics as f64 * 2f64.powf(-(index as f64) / TABLES_PER_OCTAVE)) as usize;
            let spectrum: Vec<f64> = (0..harmonics).map(|n| if n >= 1 && n <= kept { wave.harmonic(n) } else { 0.0 }).collect();
            let table = sum_of_sines(&spectrum, size);
            if index == 0 {
                // The richest table peaks at one, and the others keep its scale.
                scale = 1.0 / table.iter().fold(0f64, |peak, v| peak.max(v.abs()));
            }
            tables.push(table.iter().map(|v| (v * scale) as f32).collect());
        }
        Self { size, lowest_hz: f64::from(rate) / 2.0 / harmonics as f64, tables }
    }

    /// The two tables around a pitch, and how far it is from the first to the second.
    fn around(&self, hz: f64) -> (&[f32], &[f32], f64) {
        let hz = hz.abs();
        let octaves = if hz > 0.0 { (hz / self.lowest_hz).log2() } else { -1.0 };
        let last = self.tables.len() - 1;
        let place = (1.0 + octaves * TABLES_PER_OCTAVE).clamp(0.0, last as f64);
        let index = place as usize;
        (&self.tables[index], &self.tables[(index + 1).min(last)], place - index as f64)
    }

    fn sample(&self, (rich, poor, blend): (&[f32], &[f32], f64), position: f64) -> f64 {
        let index = position as usize & (self.size - 1);
        let next = (index + 1) & (self.size - 1);
        let along = position - position.floor();
        let read = |table: &[f32]| f64::from(table[index]) * (1.0 - along) + f64::from(table[next]) * along;
        read(rich) * (1.0 - blend) + read(poor) * blend
    }
}

/// `sum of spectrum[n] * sin(2 pi n x / size)` for each x: an inverse Fourier transform.
fn sum_of_sines(spectrum: &[f64], size: usize) -> Vec<f64> {
    let mut re = vec![0f64; size];
    let mut im = vec![0f64; size];
    im[..spectrum.len()].copy_from_slice(spectrum);
    // The imaginary part of sum i*s*e^(-i t) is s*cos t and the real part s*sin t.
    fft(&mut re, &mut im);
    re
}

/// A forward fast Fourier transform in place; the length is a power of two.
pub fn fft(re: &mut [f64], im: &mut [f64]) {
    let n = re.len();
    debug_assert!(n.is_power_of_two() && im.len() == n);
    let bits = n.trailing_zeros();
    for i in 0..n {
        let j = i.reverse_bits() >> (usize::BITS - bits);
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut half = 1;
    while half < n {
        let turns: Vec<(f64, f64)> = (0..half).map(|k| (-PI * k as f64 / half as f64).sin_cos()).collect();
        for start in (0..n).step_by(half * 2) {
            for (k, &(s, c)) in turns.iter().enumerate() {
                let (a, b) = (start + k, start + k + half);
                let (tr, ti) = (re[b] * c - im[b] * s, re[b] * s + im[b] * c);
                (re[b], im[b]) = (re[a] - tr, im[a] - ti);
                re[a] += tr;
                im[a] += ti;
            }
        }
        half *= 2;
    }
}

/// An `OscillatorNode`'s pitch.
pub enum Pitch<'a> {
    Fixed(f64),
    /// `frequency` with ramps on it.
    Ramped(&'a Param),
    /// A fixed `frequency` with another signal added to it, frame for frame from the note's first (FM).
    Modulated(f64, &'a [f32]),
}

/// An oscillator from `start` to `stop`: its samples from frame `tone_frame(start)` on.
pub fn oscillator(wave: Wave, pitch: &Pitch, detune_cents: f64, start: f64, stop: f64, rate: u32) -> Vec<f32> {
    let sample_rate = f64::from(rate);
    let nyquist = sample_rate / 2.0;
    let first = tone_frame(start, sample_rate);
    let length = tone_frame(stop, sample_rate).saturating_sub(first);
    let tables = WaveTables::get(wave, rate);
    let size = tables.size as f64;
    let detune = 2f64.powf(detune_cents / 1200.0);
    // Chrome steps through a table in single precision, so a high note drifts from the exact pitch by a hair.
    let step_for = |hz: f64| f64::from(hz as f32 * (size / sample_rate) as f32);
    let mut out = vec![0f32; length];
    let mut position = 0f64;
    // The note began a fraction of a frame before its first sample.
    let late = first as f64 - start * sample_rate;
    match pitch {
        Pitch::Fixed(hz) => {
            let hz = (hz * detune).clamp(-nyquist, nyquist);
            let pair = tables.around(hz);
            let step = step_for(hz);
            position = (late * step).rem_euclid(size);
            for slot in &mut out {
                *slot = tables.sample(pair, position) as f32;
                position += step;
                position -= (position / size).floor() * size;
            }
        }
        Pitch::Ramped(param) => RampedTone::new(wave, detune_cents, first, rate).next(param, &mut out),
        Pitch::Modulated(base, by) => {
            // A pitch that moves is worked out block by block. A note that starts inside a block takes its first
            // steps from the pitches at the block's start, not at its own; that is Chrome's behaviour, and with a
            // deep FM it is heard in the attack. It starts at the top of the cycle, however late its first frame is.
            let into_block = first % BLOCK;
            let mut hz = vec![0f32; into_block + length];
            hz.fill(*base as f32);
            hz[into_block..].iter_mut().zip(by.iter()).for_each(|(slot, m)| *slot = (base + f64::from(*m)) as f32);
            for (i, slot) in out.iter_mut().enumerate() {
                let at = if i + into_block < BLOCK { i } else { i + into_block };
                let hz = (f64::from(hz[at]) * detune).clamp(-nyquist, nyquist);
                *slot = tables.sample(tables.around(hz), position) as f32;
                position += step_for(hz);
                position -= (position / size).floor() * size;
            }
        }
    }
    out
}

/// An oscillator whose pitch has ramps on it, made a stretch at a time: each [`RampedTone::next`] goes on where the
/// last stopped. The mixer makes a long note this way while it sounds, instead of all of it at once.
pub struct RampedTone {
    tables: Arc<WaveTables>,
    detune: f64,
    rate: f64,
    /// The note's first frame, and how many samples of it are made.
    first: usize,
    done: usize,
    position: f64,
}

impl RampedTone {
    pub fn new(wave: Wave, detune_cents: f64, first: usize, rate: u32) -> Self {
        Self { tables: WaveTables::get(wave, rate), detune: 2f64.powf(detune_cents / 1200.0), rate: f64::from(rate), first, done: 0, position: 0.0 }
    }

    /// The next samples, at `pitch`. Nothing is allocated here: it runs in the audio callback.
    pub fn next(&mut self, pitch: &Param, out: &mut [f32]) {
        let size = self.tables.size as f64;
        let nyquist = self.rate / 2.0;
        // In its first block a note reads the pitches from the block's start on (see `oscillator`).
        let into_block = self.first % BLOCK;
        let mut hz = [0f32; BLOCK];
        let mut at = 0;
        while at < out.len() {
            let (from, room) = if into_block > 0 && self.done + into_block < BLOCK {
                (self.first - into_block + self.done, BLOCK - into_block - self.done)
            } else {
                (self.first + self.done, BLOCK)
            };
            let count = room.min(out.len() - at);
            pitch.fill(&mut hz[..count], from, self.rate);
            for (slot, hz) in out[at..at + count].iter_mut().zip(&hz) {
                let hz = (f64::from(*hz) * self.detune).clamp(-nyquist, nyquist);
                *slot = self.tables.sample(self.tables.around(hz), self.position) as f32;
                // Chrome steps through a table in single precision.
                self.position += f64::from(hz as f32 * (size / self.rate) as f32);
                self.position -= (self.position / size).floor() * size;
            }
            self.done += count;
            at += count;
        }
    }
}

// ------------------------------------------------------------------------------------------ AudioBufferSourceNode

/// `AudioBufferSourceNode.start(at, offset, duration)` on a buffer at the render's own rate, with `loop` off.
/// The offset is a whole sample of the buffer, but a start between two frames is kept: the samples in between are
/// interpolated, which takes a little off the top of a noise.
pub fn buffer_burst(buffer: &[f32], at: f64, offset: f64, duration: f64, rate: u32) -> Vec<f32> {
    let rate = f64::from(rate);
    let first = buffer_frame(at, rate);
    let late = (first as f64 - at * rate).max(0.0);
    let from = (offset * rate).round() as usize;
    let read = |i: usize| buffer.get(i).copied().map_or(0.0, f64::from);
    (0..buffer_frame(at + duration, rate) - first).map(|i| (read(from + i) * (1.0 - late) + read(from + i + 1) * late) as f32).collect()
}

// ----------------------------------------------------------------------------------------------- BiquadFilterNode

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FilterKind {
    Lowpass,
    Highpass,
    Bandpass,
}

impl FilterKind {
    /// The Web Audio name (`BiquadFilterType`).
    pub fn as_str(self) -> &'static str {
        match self {
            FilterKind::Lowpass => "lowpass",
            FilterKind::Highpass => "highpass",
            FilterKind::Bandpass => "bandpass",
        }
    }
}

/// `b0 b1 b2 a1 a2`, with `a0` divided out.
fn coefficients(kind: FilterKind, hz: f64, q: f64, rate: f64) -> [f64; 5] {
    let cutoff = (hz / (rate / 2.0)).clamp(0.0, 1.0);
    if cutoff >= 1.0 || cutoff <= 0.0 {
        let open = matches!((kind, cutoff >= 1.0), (FilterKind::Lowpass, true) | (FilterKind::Highpass, false));
        return [f64::from(open), 0.0, 0.0, 0.0, 0.0];
    }
    let (sin, cos) = (PI * cutoff).sin_cos();
    // A low- or highpass takes Q in decibels; only a bandpass takes it as it is.
    #[cfg(not(feature = "break-synth"))]
    let resonance = 10f64.powf(q / 20.0);
    #[cfg(feature = "break-synth")]
    let resonance = q;
    let (alpha, [b0, b1, b2]) = match kind {
        FilterKind::Lowpass => (sin / (2.0 * resonance), [(1.0 - cos) / 2.0, 1.0 - cos, (1.0 - cos) / 2.0]),
        FilterKind::Highpass => (sin / (2.0 * resonance), [(1.0 + cos) / 2.0, -(1.0 + cos), (1.0 + cos) / 2.0]),
        FilterKind::Bandpass => {
            let alpha = sin / (2.0 * q);
            (alpha, [alpha, 0.0, -alpha])
        }
    };
    let a0 = 1.0 + alpha;
    [b0 / a0, b1 / a0, b2 / a0, -2.0 * cos / a0, (1.0 - alpha) / a0]
}

/// A `BiquadFilterNode` over a signal, in place. `first` is the signal's first frame on the clock of `hz`.
pub fn biquad(signal: &mut [f32], kind: FilterKind, hz: &Param, q: f64, first: usize, rate: u32) {
    Biquad::new(kind, hz, q, rate).next(signal, hz, first);
}

/// The same filter, a stretch of the signal at a time.
pub struct Biquad {
    kind: FilterKind,
    q: f64,
    rate: f64,
    c: [f64; 5],
    current: f32,
    /// The last two samples in, and the last two out.
    x: [f64; 2],
    y: [f64; 2],
}

impl Biquad {
    pub fn new(kind: FilterKind, hz: &Param, q: f64, rate: u32) -> Self {
        let rate = f64::from(rate);
        Self { kind, q, rate, c: coefficients(kind, hz.initial, q, rate), current: f32::NAN, x: [0.0; 2], y: [0.0; 2] }
    }

    /// Filters the next stretch, whose first frame is `first`. Nothing is allocated here.
    pub fn next(&mut self, signal: &mut [f32], hz: &Param, first: usize) {
        let moving = !hz.events.is_empty();
        let mut cutoffs = [0f32; BLOCK];
        for (block, samples) in signal.chunks_mut(BLOCK).enumerate() {
            if moving {
                hz.fill(&mut cutoffs[..samples.len()], first + block * BLOCK, self.rate);
            }
            for (sample, &cutoff) in samples.iter_mut().zip(&cutoffs) {
                if moving && cutoff != self.current {
                    self.current = cutoff;
                    self.c = coefficients(self.kind, f64::from(cutoff), self.q, self.rate);
                }
                let (c, x) = (&self.c, f64::from(*sample));
                let y = c[0] * x + c[1] * self.x[0] + c[2] * self.x[1] - c[3] * self.y[0] - c[4] * self.y[1];
                self.x = [x, self.x[0]];
                self.y = [y, self.y[0]];
                *sample = y as f32;
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------- StereoPannerNode

/// A `StereoPannerNode`'s gains for a mono signal: equal power.
pub fn pan_gains(pan: f64) -> (f64, f64) {
    let angle = (pan.clamp(-1.0, 1.0) * 0.5 + 0.5) * PI / 2.0;
    (angle.cos(), angle.sin())
}

// ---------------------------------------------------------------------------------------- DynamicsCompressorNode

/// A `DynamicsCompressorNode`'s settings; the knee is Web Audio's default where the game does not set one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Compressor {
    pub threshold_db: f64,
    pub knee_db: f64,
    pub ratio: f64,
    pub attack: f64,
    pub release: f64,
}

fn to_db(linear: f64) -> f64 {
    20.0 * linear.log10()
}

fn from_db(db: f64) -> f64 {
    10f64.powf(0.05 * db)
}

/// The compressor's static curve: straight up to the threshold, a soft knee, then `1 / ratio`.
struct Curve {
    threshold: f64,
    knee_end: f64,
    knee_end_db: f64,
    knee_end_out_db: f64,
    slope: f64,
    k: f64,
}

impl Curve {
    fn new(settings: &Compressor) -> Self {
        let threshold = from_db(settings.threshold_db);
        let slope = 1.0 / settings.ratio;
        let knee_end_db = settings.threshold_db + settings.knee_db;
        let knee_end = from_db(knee_end_db);
        // How bent the knee must be to leave at the ratio's slope, found by halving.
        let (mut low, mut high, mut k) = (0.1f64, 10_000f64, 5f64);
        for _ in 0..15 {
            if Self::slope_at(knee_end, k, threshold) < slope {
                high = k;
            } else {
                low = k;
            }
            k = (low * high).sqrt();
        }
        let knee_end_out_db = to_db(Self::knee(knee_end, k, threshold));
        Self { threshold, knee_end, knee_end_db, knee_end_out_db, slope, k }
    }

    fn knee(x: f64, k: f64, threshold: f64) -> f64 {
        if x < threshold {
            x
        } else {
            threshold + (1.0 - (-k * (x - threshold)).exp()) / k
        }
    }

    fn slope_at(x: f64, k: f64, threshold: f64) -> f64 {
        if x < threshold {
            return 1.0;
        }
        let x2 = x * 1.001;
        (to_db(Self::knee(x2, k, threshold)) - to_db(Self::knee(x, k, threshold))) / (to_db(x2) - to_db(x))
    }

    fn out(&self, x: f64) -> f64 {
        if x < self.knee_end {
            Self::knee(x, self.k, self.threshold)
        } else {
            from_db(self.knee_end_out_db + self.slope * (to_db(x) - self.knee_end_db))
        }
    }
}

/// How far the compressor looks ahead: its output is this much later than its input.
pub const COMPRESSOR_DELAY_SECONDS: f64 = 0.006;
const ENVELOPE_STEP: usize = 32;

impl Compressor {
    /// Compresses a stereo signal in place; both sides get the gain of the louder one.
    pub fn process(&self, left: &mut [f32], right: &mut [f32], rate: u32) {
        let rate = f64::from(rate);
        let curve = Curve::new(self);
        // The level lost at full scale is made up, most of the way.
        let makeup = (1.0 / curve.out(1.0)).powf(0.6);
        let attack_frames = self.attack.max(0.001) * rate;
        let recover_frames = 0.0025 * rate;
        // The release is quicker the deeper the compression: a fourth-order curve through four release times.
        let release_frames = self.release * rate;
        let [y1, y2, y3, y4] = [0.09, 0.16, 0.42, 0.98].map(|zone| release_frames * zone);
        let ka = 0.9999999999999998 * y1 + 1.8432219684323923e-16 * y2 - 1.9373394351676423e-16 * y3 + 8.824516011816245e-18 * y4;
        let kb = -1.5788320352845888 * y1 + 2.3305837032074286 * y2 - 0.9141194204840429 * y3 + 0.1623677525612032 * y4;
        let kc = 0.5334142869106424 * y1 - 1.272736789213631 * y2 + 0.9258856042207512 * y3 - 0.18656310191776226 * y4;
        let kd = 0.08783463138207234 * y1 - 0.1694162967925622 * y2 + 0.08588057951595272 * y3 - 0.00429891410546283 * y4;
        let ke = -0.042416883008123074 * y1 + 0.1115693827987602 * y2 - 0.09764676325265872 * y3 + 0.028494263462021576 * y4;

        let delay = (COMPRESSOR_DELAY_SECONDS * rate) as usize;
        let (dry_left, dry_right) = (left.to_vec(), right.to_vec());
        let mut detector = 0f64;
        let mut gain = 1f64;
        let mut deepest_attack_db = -1f64;
        for start in (0..left.len()).step_by(ENVELOPE_STEP) {
            let wanted = detector.asin() / (PI / 2.0);
            let releasing = wanted > gain;
            let mut difference_db = if wanted == 0.0 {
                if releasing { -1.0 } else { 1.0 }
            } else {
                to_db(gain / wanted)
            };
            let speed = if releasing {
                deepest_attack_db = -1.0;
                if !difference_db.is_finite() {
                    difference_db = -1.0;
                }
                let x = 0.25 * (difference_db.clamp(-12.0, 0.0) + 12.0);
                let frames = ka + kb * x + kc * x * x + kd * x * x * x + ke * x * x * x * x;
                from_db(5.0 / frames)
            } else {
                if !difference_db.is_finite() {
                    difference_db = 1.0;
                }
                if deepest_attack_db == -1.0 || deepest_attack_db < difference_db {
                    deepest_attack_db = difference_db;
                }
                1.0 - (0.25 / deepest_attack_db.max(0.5)).powf(1.0 / attack_frames)
            };
            for i in start..(start + ENVELOPE_STEP).min(left.len()) {
                let level = f64::from(dry_left[i].abs().max(dry_right[i].abs()));
                let attenuation = if level <= 0.0001 { 1.0 } else { curve.out(level) / level };
                let recover = from_db((-to_db(attenuation)).max(2.0) / recover_frames) - 1.0;
                detector += (attenuation - detector) * if attenuation > detector { recover } else { 1.0 };
                detector = detector.min(1.0);
                if speed < 1.0 {
                    gain += (wanted - gain) * speed;
                } else {
                    gain = (gain * speed).min(1.0);
                }
                let total = makeup * (PI / 2.0 * gain).sin();
                let delayed = |dry: &[f32]| if i >= delay { (f64::from(dry[i - delay]) * total) as f32 } else { 0.0 };
                left[i] = delayed(&dry_left);
                right[i] = delayed(&dry_right);
            }
        }
    }
}
