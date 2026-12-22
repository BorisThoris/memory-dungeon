//! `dailyMusicRender.ts`: the day's piece (`composer`) made sound.
//!
//! The same instruments, built the same way: detuned saws for the pad, a sine and a triangle for the bass, one lead
//! per timbre, plucks, FM bells and a small kit. Every voice has one bus (its filter, level and place left to right);
//! the buses run through a gentle compressor, and `finish` makes the result a loop. [`render_take`] is what the
//! TypeScript gets back from its `OfflineAudioContext`, and [`render_daily_piece`] the finished loop.
//!
//! The samples are not Chrome's bit for bit; `tests/daily_render.rs` measures how close they are.

use kira::sound::static_sound::{StaticSoundData, StaticSoundSettings};
use kira::Frame;
use md_core::jsmath;

use crate::composer::{Note, Piece, Voice};
use crate::finish::{finish_daily_loop, Take, DAILY_MUSIC_SAMPLE_RATE};
use crate::webaudio::{biquad, frame_at, oscillator, pan_gains, Compressor, FilterKind, Param, Pitch, Wave};

const RATE: u32 = DAILY_MUSIC_SAMPLE_RATE;
/// `TAIL_SECONDS`: rendered past the loop's end for the last releases.
const TAIL_SECONDS: f64 = 2.5;
/// Near enough to silence for an exponential ramp, which cannot reach zero.
const SILENCE: f64 = 0.0001;

fn midi_hz(pitch: f64) -> f64 {
    440.0 * 2f64.powf((pitch - 69.0) / 12.0)
}

/// `dailyPieceSeconds`.
pub fn daily_piece_seconds(piece: &Piece) -> f64 {
    piece.loop_beats * 60.0 / piece.bpm
}

/// `ROOM_WET`.
fn room_wet(timbre: &str) -> f64 {
    match timbre {
        "glass" => 0.42,
        "reed" => 0.34,
        "wood" => 0.26,
        "electric" => 0.22,
        _ => 0.28,
    }
}

/// `BusName`, in the order the TS makes them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Bus {
    PadL,
    PadR,
    Bass,
    Lead,
    ArpL,
    ArpR,
    BellL,
    BellR,
    Kick,
    Hat,
    Shaker,
    Rim,
}

/// One bus: where it sits, how loud, and its filter (kind, cutoff, Q).
struct BusSettings {
    bus: Bus,
    pan: f64,
    level: f64,
    filter: Option<(FilterKind, f64, f64)>,
}

fn buses(timbre: &str) -> [BusSettings; 12] {
    use FilterKind::{Bandpass, Highpass, Lowpass};
    let lead_filter = match timbre {
        "glass" | "wood" => None,
        "reed" => Some((Lowpass, 1700.0, 0.7)),
        "electric" => Some((Lowpass, 2200.0, 0.7)),
        _ => Some((Lowpass, 3200.0, 0.7)),
    };
    let bus = |bus, pan, level, filter| BusSettings { bus, pan, level, filter };
    [
        bus(Bus::PadL, -0.45, 0.03, Some((Lowpass, 1100.0, 0.6))),
        bus(Bus::PadR, 0.45, 0.03, Some((Lowpass, 1100.0, 0.6))),
        bus(Bus::Bass, 0.0, 0.22, Some((Lowpass, 420.0, 0.7))),
        bus(Bus::Lead, 0.0, 0.11, lead_filter),
        bus(Bus::ArpL, -0.32, 0.07, Some((Lowpass, 2800.0, 0.7))),
        bus(Bus::ArpR, 0.32, 0.07, Some((Lowpass, 2800.0, 0.7))),
        bus(Bus::BellL, -0.3, 0.06, None),
        bus(Bus::BellR, 0.3, 0.06, None),
        bus(Bus::Kick, 0.0, 0.32, None),
        bus(Bus::Hat, 0.18, 0.05, Some((Highpass, 7200.0, 0.7))),
        bus(Bus::Shaker, -0.2, 0.06, Some((Bandpass, 5200.0, 1.2))),
        bus(Bus::Rim, 0.1, 0.12, Some((Bandpass, 1900.0, 6.0))),
    ]
}

/// `envelope`: up to the peak, held, then down to silence.
fn envelope(at: f64, attack: f64, peak: f64, hold: f64, release: f64) -> Param {
    let held = at + attack.max(hold);
    Param::new(1.0).set(SILENCE, at).linear(peak, at + attack).set(peak, held).exponential(SILENCE, held + release)
}

/// The piece being rendered: a mono buffer per bus.
struct Render {
    length: usize,
    lines: Vec<Vec<f32>>,
    noise: Vec<f32>,
}

impl Render {
    /// Adds a signal that starts at `at`, under an envelope, into a bus.
    fn play(&mut self, bus: Bus, signal: &[f32], at: f64, gain: &Param) {
        let rate = f64::from(RATE);
        let first = frame_at(at, rate);
        let line = &mut self.lines[bus as usize];
        if line.is_empty() {
            line.resize(self.length, 0.0);
        }
        let mut level = vec![0f32; signal.len()];
        gain.fill(&mut level, first, rate);
        for ((slot, v), g) in line[first.min(self.length)..].iter_mut().zip(signal).zip(&level) {
            *slot += v * g;
        }
    }

    /// `playNoise`: a burst of the kit's noise, from a different point of it for each start time.
    fn noise(&mut self, bus: Bus, at: f64, level: f64, decay: f64) {
        let burst = buffer_burst(&self.noise, at, (at * 7.3) % 1.5, decay + 0.05, RATE);
        self.play(bus, &burst, at, &envelope(at, 0.002, level, 0.004, decay));
    }

    /// `playLead`.
    fn lead(&mut self, note: &Note, at: f64, seconds: f64, timbre: &str) {
        let hz = midi_hz(note.pitch);
        let level = note.velocity;
        let stop = at + seconds + 0.45;
        match timbre {
            "glass" => {
                let release = (seconds * 1.5).max(1.4);
                let tone = fm(hz, at, at + release + 0.1, 3.5, 2.2, 0.6);
                self.play(Bus::Lead, &tone, at, &envelope(at, 0.005, level, 0.02, release));
            }
            "wood" => {
                let mut tone = osc(Wave::Sine, hz, at, at + 1.2);
                let partial = osc(Wave::Sine, hz * 4.0, at, at + 0.12);
                let ring = Param::new(1.0).set(0.5, at).exponential(0.001, at + 0.08);
                add(&mut tone, &under(partial, &ring, at));
                self.play(Bus::Lead, &tone, at, &envelope(at, 0.004, level * 1.2, 0.01, 0.5 + (seconds * 0.3).min(0.5)));
            }
            "reed" => self.play(Bus::Lead, &osc(Wave::Square, hz, at, stop), at, &envelope(at, 0.06, level * 0.7, seconds, 0.3)),
            "electric" => {
                let mut tone = oscillator(Wave::Sawtooth, &Pitch::Fixed(hz), -6.0, at, stop, RATE);
                add(&mut tone, &oscillator(Wave::Sawtooth, &Pitch::Fixed(hz), 6.0, at, stop, RATE));
                self.play(Bus::Lead, &tone, at, &envelope(at, 0.01, level * 0.6, seconds, 0.25));
            }
            _ => {
                // Warm: a triangle with a sine an octave up.
                let mut tone = osc(Wave::Triangle, hz, at, stop);
                add_scaled(&mut tone, &osc(Wave::Sine, hz * 2.0, at, stop), 0.25);
                self.play(Bus::Lead, &tone, at, &envelope(at, 0.025, level, seconds, 0.35));
            }
        }
    }

    /// `scheduleNote`.
    fn note(&mut self, piece: &Piece, note: &Note, index: usize, seconds_per_beat: f64) {
        let at = note.beat * seconds_per_beat;
        let seconds = (note.length * seconds_per_beat).max(0.05);
        let hz = midi_hz(note.pitch);
        let level = note.velocity;
        let even = index % 2 == 0;
        match note.voice {
            Voice::Pad => {
                let stop = at + seconds + 1.5;
                for (bus, detune) in [(Bus::PadL, -7.0), (Bus::PadR, 7.0)] {
                    let saw = oscillator(Wave::Sawtooth, &Pitch::Fixed(hz), detune, at, stop, RATE);
                    self.play(bus, &saw, at, &envelope(at, 1.1, level, seconds, 1.3));
                }
            }
            Voice::Bass => {
                let stop = at + seconds + 0.25;
                let mut tone = osc(Wave::Sine, hz, at, stop);
                add_scaled(&mut tone, &osc(Wave::Triangle, hz, at, stop), 0.35);
                self.play(Bus::Bass, &tone, at, &envelope(at, 0.012, level, seconds * 0.85, 0.16));
            }
            Voice::Lead => self.lead(note, at, seconds, piece.timbre),
            Voice::Arp => {
                let bus = if even { Bus::ArpL } else { Bus::ArpR };
                self.play(bus, &osc(Wave::Triangle, hz, at, at + 0.4), at, &envelope(at, 0.003, level, 0.01, 0.3));
            }
            Voice::Bell => {
                let bus = if even { Bus::BellL } else { Bus::BellR };
                self.play(bus, &fm(hz, at, at + 2.7, 2.0, 1.6, 1.2), at, &envelope(at, 0.004, level, 0.02, 2.5));
            }
            Voice::Kick => {
                let fall = Param::new(120.0).set(120.0, at).exponential(42.0, at + 0.12);
                let thump = oscillator(Wave::Sine, &Pitch::Ramped(&fall), 0.0, at, at + 0.32, RATE);
                self.play(Bus::Kick, &thump, at, &envelope(at, 0.003, level, 0.02, 0.26));
            }
            Voice::Hat => self.noise(Bus::Hat, at, level, 0.045),
            Voice::Shaker => self.noise(Bus::Shaker, at, level, 0.07),
            Voice::Rim => self.noise(Bus::Rim, at, level, 0.05),
        }
    }
}

fn osc(wave: Wave, hz: f64, at: f64, stop: f64) -> Vec<f32> {
    oscillator(wave, &Pitch::Fixed(hz), 0.0, at, stop, RATE)
}

fn add(into: &mut [f32], signal: &[f32]) {
    into.iter_mut().zip(signal).for_each(|(slot, v)| *slot += v);
}

fn add_scaled(into: &mut [f32], signal: &[f32], gain: f32) {
    into.iter_mut().zip(signal).for_each(|(slot, v)| *slot += v * gain);
}

/// A signal that starts at `at`, under a gain.
fn under(mut signal: Vec<f32>, gain: &Param, at: f64) -> Vec<f32> {
    let mut level = vec![0f32; signal.len()];
    gain.fill(&mut level, frame_at(at, f64::from(RATE)), f64::from(RATE));
    signal.iter_mut().zip(&level).for_each(|(v, g)| *v *= g);
    signal
}

/// `fm`: a carrier whose pitch a modulator swings, less and less.
fn fm(hz: f64, at: f64, stop: f64, ratio: f64, index: f64, index_decay: f64) -> Vec<f32> {
    let depth = Param::new(1.0).set(hz * index, at).exponential((hz * index * 0.05).max(1.0), at + index_decay);
    let modulator = under(osc(Wave::Sine, hz * ratio, at, stop), &depth, at);
    oscillator(Wave::Sine, &Pitch::Modulated(hz, &modulator), 0.0, at, stop, RATE)
}

/// `AudioBufferSourceNode.start(at, offset, duration)` on a buffer at the render's own rate: whole samples of it.
pub fn buffer_burst(buffer: &[f32], at: f64, offset: f64, duration: f64, rate: u32) -> Vec<f32> {
    let rate = f64::from(rate);
    let length = frame_at(at + duration, rate) - frame_at(at, rate);
    let from = (offset * rate).round() as usize;
    buffer[from.min(buffer.len())..(from + length).min(buffer.len())].to_vec()
}

/// `makeNoise`: two seconds of noise from a fixed generator, the same samples as the TS.
pub fn make_noise(rate: u32) -> Vec<f32> {
    let mut seed: u64 = 0x9e37;
    (0..rate * 2)
        .map(|_| {
            seed = (seed * 1_664_525 + 1_013_904_223) & 0xffff_ffff;
            ((seed as f64 / 4_294_967_295.0) * 2.0 - 1.0) as f32
        })
        .collect()
}

/// The piece as the offline context renders it: the loop and its tail, before it is made a loop.
pub fn render_take(piece: &Piece) -> Take {
    let rate = f64::from(RATE);
    let loop_seconds = daily_piece_seconds(piece);
    let length = ((loop_seconds + TAIL_SECONDS) * rate).ceil() as usize;
    let mut render = Render { length, lines: vec![Vec::new(); 12], noise: make_noise(RATE) };
    let seconds_per_beat = 60.0 / piece.bpm;
    for (index, note) in piece.notes.iter().enumerate() {
        render.note(piece, note, index, seconds_per_beat);
    }
    let (mut left, mut right) = (vec![0f32; length], vec![0f32; length]);
    for settings in buses(piece.timbre) {
        let mut line = std::mem::take(&mut render.lines[settings.bus as usize]);
        if line.is_empty() {
            continue;
        }
        if let Some((kind, hz, q)) = settings.filter {
            biquad(&mut line, kind, &Param::new(hz), q, 0, RATE);
        }
        let (to_left, to_right) = pan_gains(settings.pan);
        add_scaled(&mut left, &line, (settings.level * to_left) as f32);
        add_scaled(&mut right, &line, (settings.level * to_right) as f32);
    }
    Compressor { threshold_db: -18.0, knee_db: 30.0, ratio: 3.0, attack: 0.01, release: 0.25 }.process(&mut left, &mut right, RATE);
    Take { left, right, loop_samples: jsmath::round(loop_seconds * rate) as usize, wet: room_wet(piece.timbre) }
}

/// `renderDailyPiece`: the finished loop, as interleaved 16-bit stereo at [`DAILY_MUSIC_SAMPLE_RATE`].
pub fn render_daily_piece(piece: &Piece) -> Vec<i16> {
    finish_daily_loop(&render_take(piece))
}

/// The finished loop as the sound `Mixer::add_daily_piece` plays (which loops it).
pub fn daily_piece_sound(piece: &Piece) -> StaticSoundData {
    let frames: Vec<Frame> = render_daily_piece(piece)
        .chunks_exact(2)
        .map(|f| Frame { left: f32::from(f[0]) / 32_768.0, right: f32::from(f[1]) / 32_768.0 })
        .collect();
    StaticSoundData { sample_rate: RATE, frames: frames.into(), settings: StaticSoundSettings::default(), slice: None }
}
