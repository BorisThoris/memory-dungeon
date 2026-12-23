//! What the sound comparisons share: reading Chrome's renders, measuring a signal, and the tolerances.
//!
//! The tolerances were written down (and committed) before the first comparison of a piece ran. They are tight enough
//! that a wrong filter, a missing compressor delay or a missing voice fails; `daily_render.rs` checks that they do.
#![allow(dead_code)]

pub mod calls;

use md_audio::webaudio::fft;
use std::path::PathBuf;

/// One node against Chrome's: the difference's power under the signal's, in dB.
pub const NODE_RESIDUAL_DB: f64 = -60.0;
/// A whole render against Chrome's, the same way.
pub const RENDER_RESIDUAL_DB: f64 = -40.0;
/// Integrated loudness (ITU-R BS.1770, gated), before the levelling that would hide a difference.
pub const LOUDNESS_LU: f64 = 0.1;
/// A third-octave band's level, for bands within 40 dB of the loudest, and for quieter ones down to 60 dB.
pub const BAND_DB: f64 = 0.5;
pub const QUIET_BAND_DB: f64 = 1.0;
/// Where a note starts: far under the compressor's 6 ms delay, so a port without it fails.
pub const ONSET_SECONDS: f64 = 0.002;
/// Of Chrome's onsets, how many must have one of ours within `ONSET_SECONDS`, and the other way round.
pub const ONSET_SHARE: f64 = 0.99;
/// The step from the loop's last sample to its first, over the 99.9th percentile of all its steps: no click.
pub const SEAM_STEP: f64 = 1.0;

/// Where `rust/parity/render-audio.mts` writes Chrome's renders.
pub fn render_dir() -> PathBuf {
    std::env::var_os("MD_AUDIO_RENDERS").map(Into::into).unwrap_or_else(|| std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../target/audio/render"))
}

pub fn read(name: &str) -> Vec<u8> {
    let path = render_dir().join(name);
    std::fs::read(&path).unwrap_or_else(|e| panic!("no render at {} ({e}): run rust/parity/audio.sh", path.display()))
}

/// A stereo file of little-endian floats, as its two channels.
pub fn read_stereo(name: &str) -> [Vec<f32>; 2] {
    let samples: Vec<f32> = read(name).chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect();
    [0, 1].map(|c| samples.iter().skip(c).step_by(2).copied().collect())
}

pub fn db(power: f64) -> f64 {
    10.0 * power.max(1e-30).log10()
}

pub fn power(signal: &[f32]) -> f64 {
    signal.iter().map(|&v| f64::from(v).powi(2)).sum::<f64>() / signal.len().max(1) as f64
}

/// The power of `ours - theirs` over the power of `theirs`, in dB.
pub fn residual_db(ours: &[f32], theirs: &[f32]) -> f64 {
    assert_eq!(ours.len(), theirs.len(), "lengths");
    let difference: Vec<f32> = ours.iter().zip(theirs).map(|(a, b)| a - b).collect();
    db(power(&difference)) - db(power(theirs))
}

/// Integrated loudness in LUFS (BS.1770-4: K-weighting, 400 ms blocks a quarter apart, both gates).
pub fn loudness(channels: &[&[f32]], rate: f64) -> f64 {
    let weighted: Vec<Vec<f64>> = channels.iter().map(|c| k_weight(c, rate)).collect();
    let (block, hop) = ((0.4 * rate) as usize, (0.1 * rate) as usize);
    let length = weighted[0].len();
    let blocks: Vec<f64> = (0..)
        .map(|k| k * hop)
        .take_while(|start| start + block <= length.max(block))
        .map(|start| weighted.iter().map(|c| c[start.min(length)..(start + block).min(length)].iter().map(|v| v * v).sum::<f64>() / block as f64).sum())
        .collect();
    let lufs = |p: f64| -0.691 + db(p);
    let mean = |over: f64| {
        let kept: Vec<f64> = blocks.iter().copied().filter(|&p| lufs(p) > over).collect();
        kept.iter().sum::<f64>() / kept.len().max(1) as f64
    };
    lufs(mean(lufs(mean(-70.0)) - 10.0))
}

fn k_weight(signal: &[f32], rate: f64) -> Vec<f64> {
    use std::f64::consts::PI;
    // The two filters of BS.1770, from their analogue form so any sample rate works.
    let shelf = {
        let k = (PI * 1681.974450955533 / rate).tan();
        let (vh, q) = (10f64.powf(3.999843853973347 / 20.0), 0.7071752369554196);
        let vb = vh.powf(0.4996667741545416);
        let a0 = 1.0 + k / q + k * k;
        [(vh + vb * k / q + k * k) / a0, 2.0 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0, 2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0]
    };
    let high = {
        let (k, q) = ((PI * 38.13547087602444 / rate).tan(), 0.5003270373238773);
        let a0 = 1.0 + k / q + k * k;
        [1.0, -2.0, 1.0, 2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0]
    };
    let mut out: Vec<f64> = signal.iter().map(|&v| f64::from(v)).collect();
    for c in [shelf, high] {
        let (mut x1, mut x2, mut y1, mut y2) = (0.0, 0.0, 0.0, 0.0);
        for v in &mut out {
            let x = *v;
            let y = c[0] * x + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
            (x2, x1, y2, y1) = (x1, x, y1, y);
            *v = y;
        }
    }
    out
}

/// Third-octave band levels in dB, from 50 Hz up to `0.45 * rate`: (centre, level).
pub fn bands(signal: &[f32], rate: f64) -> Vec<(f64, f64)> {
    const SIZE: usize = 8192;
    let mut spectrum = vec![0f64; SIZE / 2];
    let mut start = 0;
    while start < signal.len() {
        let mut re: Vec<f64> = (0..SIZE)
            .map(|i| {
                let window = 0.5 - 0.5 * (2.0 * std::f64::consts::PI * i as f64 / SIZE as f64).cos();
                signal.get(start + i).map_or(0.0, |&v| f64::from(v) * window)
            })
            .collect();
        let mut im = vec![0f64; SIZE];
        fft(&mut re, &mut im);
        for (k, slot) in spectrum.iter_mut().enumerate() {
            *slot += re[k] * re[k] + im[k] * im[k];
        }
        start += SIZE / 2;
    }
    let blocks = (signal.len() as f64 / (SIZE / 2) as f64).max(1.0);
    (0..)
        .map(|n| 50.0 * 2f64.powf(f64::from(n) / 3.0))
        .take_while(|centre| *centre < 0.45 * rate)
        .map(|centre| {
            let (low, high) = (centre * 2f64.powf(-1.0 / 6.0), centre * 2f64.powf(1.0 / 6.0));
            let sum: f64 = spectrum.iter().enumerate().filter(|(k, _)| (low..high).contains(&(*k as f64 * rate / SIZE as f64))).map(|(_, p)| p).sum();
            (centre, db(sum / blocks / (SIZE * SIZE) as f64))
        })
        .collect()
}

/// The largest band differences: (loud bands, quiet bands), each (dB, centre in Hz).
pub fn band_differences(ours: &[f32], theirs: &[f32], rate: f64) -> [(f64, f64); 2] {
    let (a, b) = (bands(ours, rate), bands(theirs, rate));
    let loudest = b.iter().map(|x| x.1).fold(f64::MIN, f64::max);
    let mut worst = [(0f64, 0f64); 2];
    for (x, y) in a.iter().zip(&b) {
        let under = loudest - y.1;
        let slot = if under <= 40.0 {
            &mut worst[0]
        } else if under <= 60.0 {
            &mut worst[1]
        } else {
            continue;
        };
        let difference = (x.1 - y.1).abs();
        if difference > slot.0 {
            *slot = (difference, y.0);
        }
    }
    worst
}

/// A rise in level that counts as a note starting, in dB, and how near the other render's rise must come to it.
const ONSET_RISE_DB: f64 = 4.0;
const ONSET_MATCH_DB: f64 = 0.5;
const ONSET_HOP: f64 = 0.0005;

/// How much the level of the next 2 ms is over the 10 ms before, in dB, every half millisecond from 10 ms in.
fn rises(signal: &[f32], rate: f64) -> Vec<f64> {
    let hop = (ONSET_HOP * rate) as usize;
    let mut sums = Vec::with_capacity(signal.len() + 1);
    sums.push(0f64);
    for &v in signal {
        sums.push(sums.last().unwrap() + f64::from(v).powi(2));
    }
    let mean = |from: usize, to: usize| (sums[to] - sums[from]) / (to - from) as f64;
    let floor = power(signal) * 1e-3 + 1e-12;
    let (long, short) = ((0.010 * rate) as usize, (0.002 * rate) as usize);
    (0..signal.len().saturating_sub(long + short) / hop)
        .map(|k| {
            let at = k * hop + long;
            db(mean(at, at + short) + floor) - db(mean(at - long, at) + floor)
        })
        .collect()
}

/// The share of each render's onsets (its steepest rises, 30 ms apart) at which the other rises as much within
/// `ONSET_SECONDS`: the lower of the two shares, and how many onsets `theirs` has. With none to find it is 1.
/// It asks for the rise itself, not for an onset of the other's list: which of two equal rises gets on a list is
/// down to rounding.
pub fn onset_share(ours: &[f32], theirs: &[f32], rate: f64) -> (f64, usize) {
    let (ours, theirs) = (rises(ours, rate), rises(theirs, rate));
    let around = |rise: &[f64], k: usize, reach: f64| {
        let reach = (reach / ONSET_HOP).round() as usize;
        rise[k.saturating_sub(reach)..(k + reach + 1).min(rise.len())].iter().copied().fold(f64::MIN, f64::max)
    };
    let found = |of: &[f64], among: &[f64]| {
        let onsets: Vec<usize> = (0..of.len()).filter(|&k| of[k] > ONSET_RISE_DB && of[k] >= around(of, k, 0.030)).collect();
        let hits = onsets.iter().filter(|&&k| (around(among, k, ONSET_SECONDS) - of[k]).abs() <= ONSET_MATCH_DB).count();
        (if onsets.is_empty() { 1.0 } else { hits as f64 / onsets.len() as f64 }, onsets.len())
    };
    let (theirs_found, count) = found(&theirs, &ours);
    (theirs_found.min(found(&ours, &theirs).0), count)
}

/// The loop's step across its seam, over the 99.9th percentile of its steps elsewhere.
pub fn seam_step(signal: &[f32]) -> f64 {
    let mut steps: Vec<f32> = signal.windows(2).map(|w| (w[1] - w[0]).abs()).collect();
    steps.sort_by(f32::total_cmp);
    f64::from((signal[0] - signal[signal.len() - 1]).abs()) / f64::from(steps[steps.len() * 999 / 1000].max(1e-9))
}
