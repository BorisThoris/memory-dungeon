//! Each Web Audio node of `md_audio::webaudio` on its own against what headless Chrome rendered for the same small
//! graph (`probes` in `rust/parity/audio-page.ts`). Record first: `rust/parity/audio.sh`.

mod support;

use md_audio::webaudio::{biquad, frame_at, oscillator, pan_gains, Compressor, FilterKind, Param, Pitch, Wave};
use support::{read_stereo, residual_db, NODE_RESIDUAL_DB};

const RATE: u32 = 32_000;

/// Adds a voice into a buffer at its start.
fn mix(into: &mut [f32], voice: &[f32], start: f64) {
    let first = frame_at(start, f64::from(RATE));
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
        let burst = md_audio::daily_render::buffer_burst(&(0..64_000).map(|i| (i + 1) as f32 / 65_536.0).collect::<Vec<_>>(), at, (at * 7.3) % 1.5, 0.05, RATE);
        mix(&mut offsets, &burst, at);
    }
    mono("buffer-offset", offsets);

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
