//! A private copy of `chain-tier-rules.ts` (`runChainTier`, `CHAIN_MULT`) for the cast's multiplier, until the
//! chunk-break branch's `chain_tier_rules.rs` replaces it at merge.

use serde_json::Value;

use crate::state::{nni, nni_value, RunState};

pub const CHAIN_TIER_CLEAN_FROM: f64 = 3.0;
pub const CHAIN_TIER_SHARP_FROM: f64 = 6.0;
pub const CHAIN_TIER_FEVER_FROM: f64 = 10.0;
pub const CHAIN_TIER_SHARP_SHARE: f64 = 0.55;
pub const CHAIN_TIER_FEVER_SHARE: f64 = 0.75;
pub const CHAIN_TIER_SHARP_MIN: f64 = 4.0;
pub const CHAIN_TIER_FEVER_MIN: f64 = 7.0;

/// `chainTierRungs`: (clean, sharp, fever).
pub fn chain_tier_rungs(pairs_on_floor: Option<f64>) -> (f64, f64, f64) {
    let pairs = pairs_on_floor.filter(|p| p.is_finite()).map(|p| p.floor().max(0.0)).unwrap_or(0.0);
    if pairs <= 0.0 {
        return (CHAIN_TIER_CLEAN_FROM, CHAIN_TIER_SHARP_FROM, CHAIN_TIER_FEVER_FROM);
    }
    let sharp = CHAIN_TIER_SHARP_MIN.max((pairs * CHAIN_TIER_SHARP_SHARE).ceil());
    let fever = CHAIN_TIER_FEVER_MIN.max(sharp + 1.0).max((pairs * CHAIN_TIER_FEVER_SHARE).ceil());
    (CHAIN_TIER_CLEAN_FROM, sharp, fever)
}

/// `getChainTier`.
pub fn get_chain_tier(chain: f64, pairs_on_floor: Option<f64>) -> &'static str {
    let depth = if chain.is_finite() { chain.floor().max(0.0) } else { 0.0 };
    let (clean, sharp, fever) = chain_tier_rungs(pairs_on_floor);
    if depth >= fever {
        "fever"
    } else if depth >= sharp {
        "sharp"
    } else if depth >= clean {
        "clean"
    } else {
        "none"
    }
}

/// `runChainTier`: the ladder chain plus the pop's momentum, on the run's own board.
pub fn run_chain_tier(run: &RunState) -> &'static str {
    let chain = nni_value(run.stats.get("currentStreak"));
    let momentum = nni_value(run.get("chunkPairsThisChain")) + nni_value(run.get("skipMomentumThisChain"));
    let pairs = run.board.as_ref().and_then(|b| b.rest.get("pairCount")).and_then(Value::as_f64);
    get_chain_tier(nni(chain) + nni(momentum), pairs)
}

/// `CHAIN_MULT` (`chunk-break-rules.ts`).
pub fn chain_mult(tier: &str) -> f64 {
    match tier {
        "clean" => 2.0,
        "sharp" => 4.0,
        "fever" => 8.0,
        _ => 1.0,
    }
}
