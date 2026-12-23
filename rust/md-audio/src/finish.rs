//! `dailyMusicFinish.ts`, step for step: a rendered take of the day's piece made into a seamless loop.
//!
//! The tail is folded onto the head, a room runs over the loop twice (the second pass is kept, so the room is already
//! ringing at the start), the level is matched to the recorded realm loops, and the result is 16-bit PCM.
//! JS does this sum in doubles and rounds to a float only when it stores into a `Float32Array`; so does this file,
//! which is why the result is the same byte for byte (`tests/daily_render.rs`).

use md_core::jsmath;

/// `DAILY_MUSIC_SAMPLE_RATE`.
pub const DAILY_MUSIC_SAMPLE_RATE: u32 = 32_000;
/// `TARGET_RMS_DB`.
const TARGET_RMS_DB: f64 = -20.0;
/// How much of each comb comes back round. The `break-finish` feature moves it by one part in eight million, for the red
/// check (a single ulp disappears when the delay lines round to floats).
#[cfg(not(feature = "break-finish"))]
const FEEDBACK: f64 = 0.8;
#[cfg(feature = "break-finish")]
const FEEDBACK: f64 = 0.8000001;
const DAMP: f64 = 0.25;

/// `DailyLoopTake`: the rendered channels (loop plus tail), the loop's length in samples, how wet its room is.
#[derive(Clone, Debug)]
pub struct Take {
    pub left: Vec<f32>,
    pub right: Vec<f32>,
    pub loop_samples: usize,
    pub wet: f64,
}

/// `foldLoop`: the tail past the loop's end added onto its start.
pub fn fold_loop(data: &[f32], loop_samples: usize) -> Vec<f32> {
    let mut out = vec![0f32; loop_samples];
    if loop_samples == 0 {
        return out;
    }
    for (i, &sample) in data.iter().enumerate() {
        let slot = &mut out[i % loop_samples];
        *slot = (f64::from(*slot) + f64::from(sample)) as f32;
    }
    out
}

/// One delay line of the room.
struct Delay {
    line: Vec<f32>,
    at: usize,
}

impl Delay {
    fn new(samples: f64, spread: f64, scale: f64) -> Self {
        Self { line: vec![0.0; jsmath::round((samples + spread) * scale) as usize], at: 0 }
    }

    fn read(&self) -> f64 {
        f64::from(self.line[self.at])
    }

    /// Stores into the slot just read and steps on.
    fn write(&mut self, value: f64) {
        self.line[self.at] = value as f32;
        self.at = if self.at + 1 == self.line.len() { 0 } else { self.at + 1 };
    }
}

/// `loopReverb`: four combs in parallel, two all-passes in series, over the loop twice, keeping the second pass.
/// `spread` lengthens the delays of the second channel.
pub fn loop_reverb(dry: &[f32], sample_rate: f64, wet: f64, spread: f64) -> Vec<f32> {
    let scale = sample_rate / 44_100.0;
    let mut combs = [1557.0, 1617.0, 1491.0, 1422.0].map(|d| (Delay::new(d, spread, scale), 0f64));
    let mut all_passes = [225.0, 556.0].map(|d| Delay::new(d, spread, scale));
    let keep = 1.0 - DAMP;
    let mut out = vec![0f32; dry.len()];
    for pass in 0..2 {
        for (i, &sample) in dry.iter().enumerate() {
            let input = f64::from(sample) * 0.015;
            let mut sum = 0f64;
            for (comb, low) in &mut combs {
                let delayed = comb.read();
                *low = delayed * keep + *low * DAMP;
                comb.write(input + *low * FEEDBACK);
                sum += delayed;
            }
            for all_pass in &mut all_passes {
                let delayed = all_pass.read();
                all_pass.write(sum + delayed * 0.5);
                sum = delayed - sum * 0.5;
            }
            if pass == 1 {
                out[i] = (f64::from(sample) + sum * wet) as f32;
            }
        }
    }
    out
}

/// `levelLoop`: to the realm loops' level, never past a safe peak. Returns the gain it used.
pub fn level_loop(channels: &mut [Vec<f32>]) -> f64 {
    let (mut sum_squares, mut peak, mut count) = (0f64, 0f64, 0usize);
    for data in channels.iter() {
        for &sample in data {
            let sample = f64::from(sample);
            sum_squares += sample * sample;
            peak = peak.max(sample.abs());
        }
        count += data.len();
    }
    let rms = (sum_squares / count.max(1) as f64).sqrt();
    if rms <= 0.0 {
        return 1.0;
    }
    let gain = (jsmath::pow(10.0, TARGET_RMS_DB / 20.0) / rms).min(0.94 / peak.max(1e-6));
    for data in channels.iter_mut() {
        for sample in data.iter_mut() {
            *sample = (f64::from(*sample) * gain) as f32;
        }
    }
    gain
}

/// The sample `encodeWav` writes: clamped, scaled, cut toward zero (as `DataView.setInt16` does).
pub fn to_pcm16(sample: f32) -> i16 {
    let sample = f64::from(sample).min(1.0).max(-1.0);
    (if sample < 0.0 { sample * 32768.0 } else { sample * 32767.0 }) as i16
}

/// The first three steps of `finishDailyLoop`: folded, roomed and levelled, still as floats.
pub fn finished_channels(take: &Take) -> [Vec<f32>; 2] {
    let rate = f64::from(DAILY_MUSIC_SAMPLE_RATE);
    let mut channels = [
        loop_reverb(&fold_loop(&take.left, take.loop_samples), rate, take.wet, 0.0),
        loop_reverb(&fold_loop(&take.right, take.loop_samples), rate, take.wet, 23.0),
    ];
    level_loop(&mut channels);
    channels
}

/// `finishDailyLoop` without the WAV wrapper: the loop as interleaved 16-bit stereo.
pub fn finish_daily_loop(take: &Take) -> Vec<i16> {
    let [left, right] = finished_channels(take);
    left.iter().zip(&right).flat_map(|(&l, &r)| [to_pcm16(l), to_pcm16(r)]).collect()
}

/// `encodeWav`: the same bytes the TS hands to its music element.
pub fn encode_wav(pcm: &[i16], channels: u16, sample_rate: u32) -> Vec<u8> {
    let data_bytes = pcm.len() as u32 * 2;
    let mut out = Vec::with_capacity(44 + data_bytes as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_bytes).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&channels.to_le_bytes());
    out.extend_from_slice(&sample_rate.to_le_bytes());
    out.extend_from_slice(&(sample_rate * u32::from(channels) * 2).to_le_bytes());
    out.extend_from_slice(&(channels * 2).to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_bytes.to_le_bytes());
    for sample in pcm {
        out.extend_from_slice(&sample.to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    // The TS suite's own cases (`dailyMusicRender.test.ts`).
    #[test]
    fn folds_the_tail_onto_the_head() {
        assert_eq!(fold_loop(&[1.0, 0.0, 0.0, 0.0, 0.5, 0.25], 4), vec![1.5, 0.25, 0.0, 0.0]);
    }

    #[test]
    fn the_room_rings_across_the_seam() {
        let mut dry = vec![0f32; 8000];
        dry[7990] = 1.0;
        let wet = loop_reverb(&dry, 8000.0, 0.5, 0.0);
        assert!(wet[..2000].iter().map(|v| v.abs()).sum::<f32>() > 0.0);
        assert!((wet[7990] - 1.0).abs() < 0.05);
    }

    #[test]
    fn levels_to_the_realm_loops_and_never_past_a_safe_peak() {
        let mut channels = [(0..1000).map(|i| ((f64::from(i) / 5.0).sin() * 0.9) as f32).collect::<Vec<_>>()];
        level_loop(&mut channels);
        let rms = (channels[0].iter().map(|v| f64::from(*v).powi(2)).sum::<f64>() / 1000.0).sqrt();
        assert!((20.0 * rms.log10() + 20.0).abs() < 0.5);
        assert!(channels[0].iter().all(|v| v.abs() <= 0.94 + 1e-6));
    }

    #[test]
    fn silence_stays_silence() {
        let mut channels = [vec![0f32; 10], vec![0f32; 10]];
        assert_eq!(level_loop(&mut channels), 1.0);
        assert!(finish_daily_loop(&Take { left: vec![], right: vec![], loop_samples: 0, wet: 0.3 }).is_empty());
    }
}
