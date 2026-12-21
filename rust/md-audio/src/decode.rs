//! Ogg Vorbis to kira's in-memory sound data, through lewton (MIT/Apache), so kira needs no symphonia.

use std::path::Path;
use std::sync::Arc;

use kira::sound::static_sound::{StaticSoundData, StaticSoundSettings};
use kira::Frame;

/// Decodes a whole Ogg Vorbis file into memory (mono is spread to both sides).
pub fn decode_ogg(path: &Path) -> Result<StaticSoundData, String> {
    let file = std::fs::File::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut reader = lewton::inside_ogg::OggStreamReader::new(std::io::BufReader::new(file)).map_err(|e| format!("{}: {e}", path.display()))?;
    let channels = reader.ident_hdr.audio_channels as usize;
    let sample_rate = reader.ident_hdr.audio_sample_rate;
    if channels == 0 {
        return Err(format!("{}: no channels", path.display()));
    }
    let mut frames: Vec<Frame> = Vec::new();
    while let Some(packet) = reader.read_dec_packet_itl().map_err(|e| format!("{}: {e}", path.display()))? {
        for chunk in packet.chunks_exact(channels) {
            let left = chunk[0] as f32 / 32768.0;
            let right = if channels > 1 { chunk[1] as f32 / 32768.0 } else { left };
            frames.push(Frame { left, right });
        }
    }
    if frames.is_empty() {
        return Err(format!("{}: no audio", path.display()));
    }
    Ok(StaticSoundData { sample_rate, frames: Arc::from(frames), settings: StaticSoundSettings::default(), slice: None })
}
