//! `musicalScale.ts`: the notes a cascade may play. They are A, B, D and E, the ones the run music and every day's
//! piece hold whatever their mode, so a rising combo is always in tune with the music under it.

use md_core::jsmath::pow;

/// `A4_HZ`.
pub const A4_HZ: f64 = 440.0;
/// `CASCADE_PITCH_CLASSES`: semitones above A.
pub const CASCADE_PITCH_CLASSES: [f64; 4] = [0.0, 2.0, 5.0, 7.0];
/// `CHAIN_MILESTONE_SEMITONES`.
pub const MILESTONE_CHAIN: f64 = 19.0;
pub const MILESTONE_SURGE: f64 = 24.0;
pub const MILESTONE_COMBO: f64 = 26.0;

/// `semitoneHz`.
pub fn semitone_hz(semitones_from_a4: f64) -> f64 {
    A4_HZ * pow(2.0, semitones_from_a4 / 12.0)
}

/// `cascadeStepSemitones`: how far the `step`-th note is above the first: 0, 2, 5, 7, 12, 14, ...
pub fn cascade_step_semitones(step: f64) -> f64 {
    let index = step.floor().max(0.0);
    (index / 4.0).floor() * 12.0 + CASCADE_PITCH_CLASSES[(index % 4.0) as usize]
}

/// `cascadeNoteHz`: the `step`-th note up from a starting one.
pub fn cascade_note_hz(start_semitones: f64, step: f64) -> f64 {
    let class = ((start_semitones % 12.0) + 12.0) % 12.0;
    let start = CASCADE_PITCH_CLASSES.iter().position(|&c| c == class).unwrap_or(0) as f64;
    let index = start + step.floor().max(0.0);
    let octave = (start_semitones / 12.0).floor() + (index / 4.0).floor();
    semitone_hz(octave * 12.0 + CASCADE_PITCH_CLASSES[(index % 4.0) as usize])
}

/// `chunkBreakNoteHz`: the note the `index`-th pair of a break plays.
pub fn chunk_break_note_hz(index: f64) -> f64 {
    cascade_note_hz(0.0, index)
}
