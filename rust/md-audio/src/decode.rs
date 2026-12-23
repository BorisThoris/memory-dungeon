//! Ogg Vorbis to kira's in-memory sound data, through lewton (MIT/Apache), so kira needs no symphonia.

use std::path::Path;
use std::sync::Arc;

use kira::sound::static_sound::{StaticSoundData, StaticSoundSettings};
use kira::Frame;

/// Decodes a whole Ogg Vorbis file into memory (mono is spread to both sides).
pub fn decode_ogg(path: &Path) -> Result<StaticSoundData, String> {
    let name = path.display().to_string();
    decode_ogg_bytes(&std::fs::read(path).map_err(|e| format!("{name}: {e}"))?, &name)
}

/// The same from the file's bytes; `name` is what an error calls it.
pub fn decode_ogg_bytes(bytes: &[u8], name: &str) -> Result<StaticSoundData, String> {
    let mut reader = lewton::inside_ogg::OggStreamReader::new(std::io::Cursor::new(bytes)).map_err(|e| format!("{name}: {e}"))?;
    let channels = reader.ident_hdr.audio_channels as usize;
    let sample_rate = reader.ident_hdr.audio_sample_rate;
    if channels == 0 {
        return Err(format!("{name}: no channels"));
    }
    let mut frames: Vec<Frame> = Vec::new();
    while let Some(packet) = reader.read_dec_packet_itl().map_err(|e| format!("{name}: {e}"))? {
        for chunk in packet.chunks_exact(channels) {
            let left = chunk[0] as f32 / 32768.0;
            let right = if channels > 1 { chunk[1] as f32 / 32768.0 } else { left };
            frames.push(Frame { left, right });
        }
    }
    if frames.is_empty() {
        return Err(format!("{name}: no audio"));
    }
    Ok(StaticSoundData { sample_rate, frames: Arc::from(frames), settings: StaticSoundSettings::default(), slice: None })
}

/// How long an Ogg Vorbis file says it is, in seconds: its last page's sample count over its rate. A browser's own
/// decoder can leave the codec's padding (up to 20 ms) on the end, which a loop must not play.
pub fn ogg_seconds(bytes: &[u8]) -> Option<f64> {
    let head = bytes.windows(7).position(|w| w == b"\x01vorbis")?;
    let rate = u32::from_le_bytes(bytes.get(head + 12..head + 16)?.try_into().ok()?);
    let page = bytes.windows(4).rposition(|w| w == b"OggS")?;
    let samples = i64::from_le_bytes(bytes.get(page + 6..page + 14)?.try_into().ok()?);
    (rate > 0 && samples > 0).then(|| samples as f64 / f64::from(rate))
}

/// A sound at another sample rate, through a windowed sinc: 32 samples around each point, a Blackman window, and the
/// top tenth of the band left out, as Chrome's `decodeAudioData` does. Done once when a sound is loaded; the voices then
/// read it as it is. A sound already at `rate` comes back untouched.
pub fn resample(sound: StaticSoundData, rate: u32) -> StaticSoundData {
    use std::f64::consts::PI;
    const HALF: i64 = 16;
    if sound.sample_rate == rate {
        return sound;
    }
    let step = f64::from(sound.sample_rate) / f64::from(rate);
    let cutoff = 0.9 * (1.0 / step).min(1.0);
    let source = &sound.frames;
    let weight = |distance: f64| {
        let along = (distance / HALF as f64 + 1.0) / 2.0;
        let window = 0.42 - 0.5 * (2.0 * PI * along).cos() + 0.08 * (4.0 * PI * along).cos();
        let x = PI * cutoff * distance;
        window * if x.abs() < 1e-12 { cutoff } else { x.sin() * cutoff / x }
    };
    let frames: Vec<Frame> = (0..(source.len() as f64 / step) as usize)
        .map(|i| {
            let at = i as f64 * step;
            let (mut left, mut right) = (0f64, 0f64);
            for k in (at.floor() as i64 - HALF + 1)..=(at.floor() as i64 + HALF) {
                if let Some(frame) = usize::try_from(k).ok().and_then(|k| source.get(k)) {
                    let w = weight(at - k as f64);
                    left += f64::from(frame.left) * w;
                    right += f64::from(frame.right) * w;
                }
            }
            Frame { left: left as f32, right: right as f32 }
        })
        .collect();
    StaticSoundData { sample_rate: rate, frames: Arc::from(frames), ..sound }
}
