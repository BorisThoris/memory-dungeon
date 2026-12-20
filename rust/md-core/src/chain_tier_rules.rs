//! `chain-tier-rules.ts`: the chain ladder (none, clean, sharp, fever) the pop reads.
//!
//! Entry points (TS names in brackets):
//! - `chain_tier_rungs(pairs_on_floor: Option<f64>) -> ChainTierRungs` [`chainTierRungs`]
//! - `chain_momentum(chain: f64, cascaded_pairs: f64) -> f64` [`chainMomentum`]
//! - `run_chain_momentum_pairs(run: &RunState) -> f64` [`runChainMomentumPairs`]
//! - `run_ladder_chain(run: &RunState) -> f64` [`runLadderChain`]
//! - `run_chain_tier(run: &RunState) -> &'static str` [`runChainTier`]
//! - `higher_chain_tier(a: Option<&str>, b: Option<&str>) -> &'static str` [`higherChainTier`]
//! - `get_chain_tier(chain: f64, pairs_on_floor: Option<f64>) -> &'static str` [`getChainTier`]
//!
//! A tier is its TS literal: "none", "clean", "sharp" or "fever". `pairs_on_floor` is `None` where TS passes
//! null or undefined; a non-finite number reads as no floor, as `Number.isFinite` does.

use serde_json::Value;

use crate::state::{nni, nni_value, RunState};

pub const CHAIN_TIER_CLEAN_FROM: f64 = 3.0;
pub const CHAIN_TIER_SHARP_FROM: f64 = 6.0;
pub const CHAIN_TIER_FEVER_FROM: f64 = 10.0;
pub const CHAIN_TIER_SHARP_SHARE: f64 = 0.55;
pub const CHAIN_TIER_FEVER_SHARE: f64 = 0.75;
pub const CHAIN_TIER_SHARP_MIN: f64 = 4.0;
pub const CHAIN_TIER_FEVER_MIN: f64 = 7.0;

/// The ladder's rungs, in order.
pub const CHAIN_TIER_ORDER: [&str; 4] = ["none", "clean", "sharp", "fever"];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ChainTierRungs {
    pub clean: f64,
    pub sharp: f64,
    pub fever: f64,
}

/// `chainTierRungs`.
pub fn chain_tier_rungs(pairs_on_floor: Option<f64>) -> ChainTierRungs {
    let pairs = match pairs_on_floor {
        Some(p) if p.is_finite() => p.floor().max(0.0),
        _ => 0.0,
    };
    if pairs <= 0.0 {
        return ChainTierRungs { clean: CHAIN_TIER_CLEAN_FROM, sharp: CHAIN_TIER_SHARP_FROM, fever: CHAIN_TIER_FEVER_FROM };
    }
    let sharp = CHAIN_TIER_SHARP_MIN.max((pairs * CHAIN_TIER_SHARP_SHARE).ceil());
    let fever = CHAIN_TIER_FEVER_MIN.max(sharp + 1.0).max((pairs * CHAIN_TIER_FEVER_SHARE).ceil());
    ChainTierRungs { clean: CHAIN_TIER_CLEAN_FROM, sharp, fever }
}

/// `chainMomentum`: the streak plus the pairs chunks broke since it last dropped.
pub fn chain_momentum(chain: f64, cascaded_pairs: f64) -> f64 {
    nni(chain) + nni(cascaded_pairs)
}

/// `runChainMomentumPairs`.
pub fn run_chain_momentum_pairs(run: &RunState) -> f64 {
    run.nni("chunkPairsThisChain") + run.nni("skipMomentumThisChain")
}

/// `runLadderChain`: `stats.currentStreak` (the same through `normalizeSessionStats`).
pub fn run_ladder_chain(run: &RunState) -> f64 {
    nni_value(run.stats.get("currentStreak"))
}

/// The board's `pairCount` as `getChainTier` reads it (`run.board?.pairCount ?? null`).
pub fn board_pair_count(run: &RunState) -> Option<f64> {
    run.board.as_ref().and_then(|b| b.rest.get("pairCount")).and_then(Value::as_f64)
}

/// `runChainTier`.
pub fn run_chain_tier(run: &RunState) -> &'static str {
    get_chain_tier(chain_momentum(run_ladder_chain(run), run_chain_momentum_pairs(run)), board_pair_count(run))
}

/// `higherChainTier`: anything unrecognised reads as none.
pub fn higher_chain_tier(a: Option<&str>, b: Option<&str>) -> &'static str {
    let rank = |t: Option<&str>| -> usize { CHAIN_TIER_ORDER.iter().position(|x| Some(*x) == Some(t.unwrap_or("none"))).unwrap_or(0) };
    CHAIN_TIER_ORDER[rank(a).max(rank(b))]
}

/// `getChainTier`.
pub fn get_chain_tier(chain: f64, pairs_on_floor: Option<f64>) -> &'static str {
    let depth = if chain.is_finite() { chain.floor().max(0.0) } else { 0.0 };
    let rungs = chain_tier_rungs(pairs_on_floor);
    if depth >= rungs.fever {
        "fever"
    } else if depth >= rungs.sharp {
        "sharp"
    } else if depth >= rungs.clean {
        "clean"
    } else {
        "none"
    }
}

/// The index of a tier on the ladder (unknown reads as none).
pub fn tier_index(tier: &str) -> usize {
    CHAIN_TIER_ORDER.iter().position(|t| *t == tier).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rungs_follow_the_floor() {
        assert_eq!(chain_tier_rungs(None), ChainTierRungs { clean: 3.0, sharp: 6.0, fever: 10.0 });
        assert_eq!(chain_tier_rungs(Some(12.0)), ChainTierRungs { clean: 3.0, sharp: 7.0, fever: 9.0 });
        assert_eq!(get_chain_tier(9.0, Some(12.0)), "fever");
        assert_eq!(higher_chain_tier(Some("sharp"), Some("bogus")), "sharp");
    }
}
