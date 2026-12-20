//! `dread-rules.ts`: the run's Dread.

use crate::jsmath;
use crate::state::nni;

pub const DREAD_PER_FLOOR: f64 = 3.0;
pub const DREAD_RAGING_MULTIPLIER: f64 = 1.15;
pub const DREAD_WILD_MULTIPLIER: f64 = 1.05;

/// `dreadAt(floor, raging, wild)`.
pub fn dread_at(floor: f64, raging: f64, wild: f64) -> f64 {
    DREAD_PER_FLOOR * nni(floor).max(1.0) * jsmath::pow(DREAD_RAGING_MULTIPLIER, nni(raging)) * jsmath::pow(DREAD_WILD_MULTIPLIER, nni(wild))
}
