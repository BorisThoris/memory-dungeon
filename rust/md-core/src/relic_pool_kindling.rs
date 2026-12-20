//! `relic-pool-kindling.ts`, the numbers the pop and the heat read (the hooks themselves are `relic_pool.rs`'s).
//!
//! Entry points: `bellows_heat_stage(combo: f64) -> &'static str` [`bellowsHeatStage`],
//! `bellows_perk_combo(combo: f64) -> f64` [`bellowsPerkCombo`], `fuse_cord_tier(tier: &str) -> &'static str`
//! [`fuseCordTier`], `fuse_cord_first_match(run: &RunState) -> bool` [`fuseCordFirstMatch`].
//! Only the Bellows is ready (`KINDLING_POOL_READY`); the Fuse Cord and the Powder Keg are never live.

use crate::chain_tier_rules::{tier_index, CHAIN_TIER_ORDER};
use crate::combo_heat_rules::{combo_heat_stage, combo_heat_stage_from, HEAT_ORDER};
use crate::state::{js_truthy, nni, RunState};

pub const FUSE_CORD_REACTION_PAIRS: f64 = 1.0;
pub const POWDER_KEG_PAIRS: f64 = 2.0;

/// `bellowsHeatStage`.
pub fn bellows_heat_stage(combo: f64) -> &'static str {
    let stage = combo_heat_stage(combo);
    let index = HEAT_ORDER.iter().position(|s| *s == stage).unwrap_or(0);
    if index == 0 {
        stage
    } else {
        HEAT_ORDER[(index + 1).min(HEAT_ORDER.len() - 1)]
    }
}

/// `bellowsPerkCombo`.
pub fn bellows_perk_combo(combo: f64) -> f64 {
    let at = nni(combo);
    let stage = bellows_heat_stage(at);
    if stage == "cold" {
        at
    } else {
        at.max(combo_heat_stage_from(stage))
    }
}

/// `fuseCordTier`: one rung higher, Fever stays Fever.
pub fn fuse_cord_tier(tier: &str) -> &'static str {
    CHAIN_TIER_ORDER[(tier_index(tier) + 1).min(CHAIN_TIER_ORDER.len() - 1)]
}

/// `fuseCordFirstMatch`.
pub fn fuse_cord_first_match(run: &RunState) -> bool {
    run.nni("matchResolutionsThisFloor") == 0.0
        && run.get("zoneReplaying") != Some(&serde_json::Value::Bool(true))
        && !run.get("holding").is_some_and(js_truthy)
}
