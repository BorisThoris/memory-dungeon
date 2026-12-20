//! `floor-clear-momentum-bonus-rules.ts`: the momentum standing as the floor's last pair went, and its rung.

use crate::chain_tier_rules::{chain_momentum, get_chain_tier};

pub const EXTREME_FEVER_BONUS_TAG: &str = "extreme_fever";

pub struct FloorClearMomentumBonus {
    pub momentum: f64,
    pub tier: &'static str,
}

/// `getFloorClearMomentumBonus`.
pub fn get_floor_clear_momentum_bonus(chain: f64, cascaded_pairs: f64, pairs_on_floor: Option<f64>) -> FloorClearMomentumBonus {
    let momentum = chain_momentum(chain, cascaded_pairs);
    FloorClearMomentumBonus { momentum, tier: get_chain_tier(momentum, pairs_on_floor) }
}
