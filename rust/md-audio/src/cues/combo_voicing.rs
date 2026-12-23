//! `comboVoicing.ts`: how the state of the combo bends a cue. A match climbs the scale, a higher tier adds voices
//! under it, a miss falls by what it broke, and a short rotation of detune and level keeps two hits from being alike.

use md_core::chain_tier_rules::get_chain_tier;
use md_core::jsmath::pow;

use super::musical_scale::cascade_step_semitones;

/// `COMBO_MATCH_LADDER_STEPS`.
pub const COMBO_MATCH_LADDER_STEPS: f64 = 5.0;
/// `COMBO_MATCH_MAX_DEPTH`.
pub const COMBO_MATCH_MAX_DEPTH: f64 = 14.0;
const ROUND_ROBIN_CENTS: [f64; 6] = [0.0, 9.0, -6.0, 14.0, -11.0, 4.0];
const ROUND_ROBIN_GAIN: [f64; 6] = [1.0, SECOND_TAKE_GAIN, 1.035, 0.945, 1.02, 0.975];
/// The `break-cues` feature breaks it by one ulp, for the red check.
#[cfg(not(feature = "break-cues"))]
const SECOND_TAKE_GAIN: f64 = 0.96;
#[cfg(feature = "break-cues")]
const SECOND_TAKE_GAIN: f64 = 0.9600000000000001;

/// `ComboVoicing`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Voicing {
    pub step: f64,
    pub semitones: f64,
    pub detune_cents: f64,
    pub pitch_ratio: f64,
    pub gain_scale: f64,
    pub tier: &'static str,
    pub shimmer: bool,
    pub body: bool,
    pub tail: bool,
}

/// The rotation, one counter per family of cue.
#[derive(Clone, Debug, Default)]
pub struct RoundRobin {
    matches: usize,
    misses: usize,
    flips: usize,
}

fn advance(counter: &mut usize) -> (f64, f64) {
    let index = *counter;
    *counter = (index + 1) % ROUND_ROBIN_CENTS.len();
    (ROUND_ROBIN_CENTS[index], ROUND_ROBIN_GAIN[index])
}

fn ratio_from(semitones: f64, detune_cents: f64) -> f64 {
    pow(2.0, (semitones * 100.0 + detune_cents) / 1200.0)
}

fn finite(value: f64) -> f64 {
    if value.is_finite() { value } else { 0.0 }
}

fn safe_depth(value: f64) -> f64 {
    finite(value).floor().min(COMBO_MATCH_MAX_DEPTH).max(1.0)
}

/// `comboTierWeight`.
pub fn combo_tier_weight(tier: &str) -> f64 {
    match tier {
        "fever" => 3.0,
        "sharp" => 2.0,
        "clean" => 1.0,
        _ => 0.0,
    }
}

impl RoundRobin {
    /// `comboMatchVoicing`: `tier` is the live meter's, or None for the streak's own.
    pub fn match_voicing(&mut self, chain_depth: f64, tier: Option<&'static str>, tier_root_depth: f64) -> Voicing {
        let depth = safe_depth(chain_depth);
        let step = (depth - safe_depth(tier_root_depth)).min(COMBO_MATCH_LADDER_STEPS - 1.0).max(0.0);
        let semitones = cascade_step_semitones(step);
        let tier = tier.unwrap_or_else(|| get_chain_tier(depth, None));
        let (detune_cents, trim) = advance(&mut self.matches);
        Voicing {
            step,
            semitones,
            detune_cents,
            pitch_ratio: ratio_from(semitones, detune_cents),
            gain_scale: trim * (1.0 - step * 0.03),
            tier,
            shimmer: tier != "none",
            body: tier == "sharp" || tier == "fever",
            tail: tier == "fever",
        }
    }

    /// `comboFlipVoicing`.
    pub fn flip_voicing(&mut self, tier: Option<&'static str>) -> Voicing {
        let tier = tier.unwrap_or("none");
        let semitones = combo_tier_weight(tier);
        let (detune_cents, trim) = advance(&mut self.flips);
        Voicing {
            step: semitones,
            semitones,
            detune_cents,
            pitch_ratio: ratio_from(semitones, detune_cents),
            gain_scale: trim,
            tier,
            shimmer: false,
            body: false,
            tail: false,
        }
    }

    /// `comboMismatchVoicing`: `tier` is the meter's before the miss, or None for the lost streak's own.
    pub fn mismatch_voicing(&mut self, tier: Option<&'static str>, lost_depth: f64) -> Voicing {
        let tier = tier.unwrap_or_else(|| get_chain_tier(finite(lost_depth).floor().max(0.0), None));
        let weight = combo_tier_weight(tier);
        let semitones = if weight == 0.0 { 0.0 } else { -2.0 * weight };
        let (detune_cents, trim) = advance(&mut self.misses);
        Voicing {
            step: weight,
            semitones,
            detune_cents,
            pitch_ratio: ratio_from(semitones, detune_cents),
            gain_scale: trim * (1.0 + weight * 0.06),
            tier,
            shimmer: false,
            body: weight >= 2.0,
            tail: weight >= 3.0,
        }
    }
}
