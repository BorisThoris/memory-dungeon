//! `pair-curve.ts`: how many pairs a floor deals.

use crate::jsmath;

pub const AUTHORED_FLOOR_PAIRS: [f64; 3] = [4.0, 6.0, 7.0];
pub const PAIRS_BASE: f64 = 7.0;
pub const PAIRS_GROWTH: f64 = 2.4;
pub const PAIRS_MAX: f64 = 24.0;
pub const LATE_PAIRS_MAX: f64 = 4096.0;
pub const PAIRS_MIN: f64 = 2.0;

/// `pairsForFloor(level, rulesVersion)`.
pub fn pairs_for_floor(level: f64, rules_version: f64) -> f64 {
    let floor = if level.is_nan() { 1.0 } else { level.floor().max(1.0) };
    if let Some(&authored) = AUTHORED_FLOOR_PAIRS.get(floor as usize - 1) {
        return authored;
    }
    if rules_version >= 60.0 && floor > 60.0 {
        return LATE_PAIRS_MAX.min(jsmath::round(PAIRS_MAX * jsmath::pow(2.0, (floor - 60.0) / 30.0)));
    }
    let raw = jsmath::round(PAIRS_BASE + PAIRS_GROWTH * (floor - AUTHORED_FLOOR_PAIRS.len() as f64).sqrt());
    PAIRS_MAX.min(PAIRS_MIN.max(raw))
}
