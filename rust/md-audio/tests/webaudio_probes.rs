//! Each Web Audio node of `md_audio::webaudio` on its own against what headless Chrome rendered for the same small
//! graph (`probes` in `rust/parity/audio-page.ts`). Record first: `rust/parity/audio.sh`.

mod support;

use md_audio::webaudio::{biquad, buffer_burst, buffer_frame, oscillator, pan_gains, tone_frame, Compressor, FilterKind, Param, Pitch, Wave};
use support::{read_stereo, residual_db, NODE_RESIDUAL_DB};

const RATE: u32 = 32_000;

/// Adds a voice into a buffer at its start.
fn mix(into: &mut [f32], voice: &[f32], start: f64) {
    mix_from(into, voice, tone_frame(start, f64::from(RATE)));
}

/// The same for a voice that plays a buffer.
fn mix_burst(into: &mut [f32], voice: &[f32], start: f64) {
    mix_from(into, voice, buffer_frame(start, f64::from(RATE)));
}

fn mix_from(into: &mut [f32], voice: &[f32], first: usize) {
    for (slot, v) in into[first..].iter_mut().zip(voice) {
        *slot += v;
    }
}

/// Every probe as this crate renders it: (name, left, right).
fn ours() -> Vec<(String, Vec<f32>, Vec<f32>)> {
    let mut out = Vec::new();
    let mut mono = |name: &str, signal: Vec<f32>| out.push((name.to_string(), signal.clone(), signal));
    for wave in [Wave::Sine, Wave::Triangle, Wave::Square, Wave::Sawtooth] {
        for hz in [82.4, 440.3, 1760.0, 5919.9] {
            mono(&format!("osc-{}-{hz}", wave.as_str()), oscillator(wave, &Pitch::Fixed(hz), 0.0, 0.0, 0.5, RATE));
        }
    }
    let mut late = vec![0f32; 16_000];
    for (at, detune) in [(0.010_01, -7.0), (0.200_02, 7.0)] {
        mix(&mut late, &oscillator(Wave::Sawtooth, &Pitch::Fixed(220.0), detune, at, at + 0.1, RATE), at);
    }
    mono("osc-detuned-late", late);
    let mut sweep = vec![0f32; 16_000];
    let fall = Param::new(440.0).set(120.0, 0.02).exponential(42.0, 0.14);
    mix(&mut sweep, &oscillator(Wave::Sine, &Pitch::Ramped(&fall), 0.0, 0.02, 0.34, RATE), 0.02);
    mono("osc-sweep", sweep);

    let mut modulator = oscillator(Wave::Sine, &Pitch::Fixed(880.0 * 3.5), 0.0, 0.0, 1.0, RATE);
    let mut depth = vec![0f32; modulator.len()];
    Param::new(1.0).set(880.0 * 2.2, 0.0).exponential(880.0 * 2.2 * 0.05, 0.6).fill(&mut depth, 0, f64::from(RATE));
    modulator.iter_mut().zip(&depth).for_each(|(m, d)| *m *= d);
    mono("fm", oscillator(Wave::Sine, &Pitch::Modulated(880.0, &modulator), 0.0, 0.0, 1.0, RATE));

    let at = 0.050_01;
    let mut envelope = vec![0f32; 32_000];
    Param::new(1.0).set(0.0001, at).linear(0.8, at + 0.025).set(0.8, at + 0.3).exponential(0.0001, at + 0.3 + 0.35).fill(&mut envelope, 0, f64::from(RATE));
    mono("envelope", envelope);

    for (name, kind, hz, q) in [("lowpass", FilterKind::Lowpass, 1100.0, 0.6), ("highpass", FilterKind::Highpass, 7200.0, 0.7), ("bandpass", FilterKind::Bandpass, 1900.0, 6.0)] {
        let mut impulse = vec![0f32; 8000];
        impulse[0] = 1.0;
        biquad(&mut impulse, kind, &Param::new(hz), q, 0, RATE);
        mono(&format!("biquad-{name}"), impulse);
    }

    let mut offsets = vec![0f32; 16_000];
    for at in [0.010_01, 0.100_02, 0.300_005] {
        let burst = buffer_burst(&(0..64_000).map(|i| (i + 1) as f32 / 65_536.0).collect::<Vec<_>>(), at, (at * 7.3) % 1.5, 0.05, RATE);
        mix_burst(&mut offsets, &burst, at);
    }
    mono("buffer-offset", offsets);

    // The same kinds of voice starting between two frames.
    let mut seed = 1u64;
    let noise: Vec<f32> = (0..64_000)
        .map(|_| {
            seed = seed * 16_807 % 2_147_483_647;
            (seed as f64 / 2_147_483_647.0 - 0.5) as f32
        })
        .collect();
    let (mut sweeps, mut fms, mut bursts) = (vec![0f32; 16_000], vec![0f32; 16_000], vec![0f32; 16_000]);
    for at in [0.010_01, 0.100_02, 0.200_005, 0.300_027] {
        let fall = Param::new(120.0).set(120.0, at).exponential(42.0, at + 0.06);
        mix(&mut sweeps, &oscillator(Wave::Sine, &Pitch::Ramped(&fall), 0.0, at, at + 0.08, RATE), at);
        let mut modulator = oscillator(Wave::Sine, &Pitch::Fixed(880.0 * 3.5), 0.0, at, at + 0.08, RATE);
        let mut depth = vec![0f32; modulator.len()];
        Param::new(1.0).set(880.0 * 2.2, at).exponential(880.0 * 2.2 * 0.05, at + 0.06).fill(&mut depth, tone_frame(at, f64::from(RATE)), f64::from(RATE));
        modulator.iter_mut().zip(&depth).for_each(|(m, d)| *m *= d);
        mix(&mut fms, &oscillator(Wave::Sine, &Pitch::Modulated(880.0, &modulator), 0.0, at, at + 0.08, RATE), at);
        mix_burst(&mut bursts, &buffer_burst(&noise, at, (at * 7.3) % 1.5, 0.05, RATE), at);
    }
    mono("late-sweep", sweeps);
    mono("late-fm", fms);
    mono("late-noise", bursts);

    // Starts a hair before and after a whole frame, and events on frames whose time does not multiply back exactly.
    let (mut oscs, mut ramps) = (vec![0f32; 57_600], vec![0f32; 57_600]);
    let count_up: Vec<f32> = (0..64_000).map(|i| (i + 1) as f32 / 65_536.0).collect();
    let edges = [2e-10, 1e-8, 1e-6, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2, -2e-10, -1e-8, -1e-6, -1e-4, -1e-3, -1e-2];
    for (i, frames) in edges.iter().enumerate() {
        let at = (3200.0 * (i + 1) as f64 + frames) / 32_000.0;
        mix(&mut oscs, &oscillator(Wave::Sawtooth, &Pitch::Fixed(330.0), 0.0, at, at + 0.05, RATE), at);
        let mut burst = buffer_burst(&count_up, at, 0.0, 0.05, RATE);
        let mut gain = vec![0f32; burst.len()];
        Param::new(1.0).set(0.5, at).set(0.25, at + 0.01).fill(&mut gain, buffer_frame(at, f64::from(RATE)), f64::from(RATE));
        burst.iter_mut().zip(&gain).for_each(|(b, g)| *b *= g);
        mix_burst(&mut ramps, &burst, at);
    }
    mono("edge-osc", oscs);
    mono("edge-noise", ramps);
    let steps = [7u32, 1014, 2028, 3999, 5071, 6142, 7994, 9001].map(|k| (k..).find(|&f| f64::from(f) / 48_000.0 * 48_000.0 != f64::from(f)).unwrap());
    let stepped = steps.iter().enumerate().fold(Param::new(1.0), |p, (i, &f)| p.set(i as f64 + 2.0, f64::from(f) / 48_000.0));
    let mut events = vec![0f32; 12_000];
    stepped.fill(&mut events, 0, 48_000.0);
    mono("edge-param", events);

    let (l, r) = pan_gains(-0.45);
    out.push(("pan".into(), vec![l as f32; 3200], vec![r as f32; 3200]));

    let levels = [0.02, 0.9, 0.05, 0.4, 0.0, 0.7];
    let mut left: Vec<f32> = (0..96_000usize).map(|i| ((2.0 * std::f64::consts::PI * 220.0 * i as f64 / 32_000.0).sin() * levels[(i / 16_000).min(5)]) as f32).collect();
    let mut right = left.clone();
    Compressor { threshold_db: -18.0, knee_db: 30.0, ratio: 3.0, attack: 0.01, release: 0.25 }.process(&mut left, &mut right, RATE);
    out.push(("compressor".into(), left, right));
    out
}

#[test]
fn every_node_nulls_against_chrome() {
    let mut failed = Vec::new();
    for (name, left, right) in ours() {
        let [their_left, their_right] = read_stereo(&format!("probe-{name}.f32"));
        let residual = residual_db(&left, &their_left).max(residual_db(&right, &their_right));
        eprintln!("node {name}: residual {residual:.1} dB");
        if residual > NODE_RESIDUAL_DB {
            failed.push(name);
        }
    }
    assert!(failed.is_empty(), "over {NODE_RESIDUAL_DB} dB: {failed:?}");
}
