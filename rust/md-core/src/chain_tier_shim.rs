//! TEMPORARY, delete at merge: `chain-tier-rules.ts` and the parts of `combo-pay-rules.ts` /
//! `chain-rung-value-rules.ts` the floor clear reads, with the names the chunk-break fork's `chain_tier_rules.rs`
//! and the integrator's `combo_pay_rules.rs` export. Each user imports these in one `use` line, to repoint.

use crate::state::{nni, nni_value, RunState};

const CHAIN_TIER_CLEAN_FROM: f64 = 3.0;
const CHAIN_TIER_SHARP_FROM: f64 = 6.0;
const CHAIN_TIER_FEVER_FROM: f64 = 10.0;
const CHAIN_TIER_SHARP_SHARE: f64 = 0.55;
const CHAIN_TIER_FEVER_SHARE: f64 = 0.75;
const CHAIN_TIER_SHARP_MIN: f64 = 4.0;
const CHAIN_TIER_FEVER_MIN: f64 = 7.0;
const CHAIN_TIER_ORDER: [&str; 4] = ["none", "clean", "sharp", "fever"];
/// `combo-pay-rules.ts`.
const COMBO_PAST_FEVER_STEP: f64 = 3.0;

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

/// `chainMomentum`.
pub fn chain_momentum(streak: f64, momentum_pairs: f64) -> f64 {
    nni(streak) + nni(momentum_pairs)
}

/// `runChainMomentumPairs`.
pub fn run_chain_momentum_pairs(run: &RunState) -> f64 {
    run.nni("chunkPairsThisChain") + run.nni("skipMomentumThisChain")
}

/// `runLadderChain`.
pub fn run_ladder_chain(run: &RunState) -> f64 {
    nni_value(run.stats.get("currentStreak"))
}

/// `getChainTier`.
pub fn get_chain_tier(depth: f64, pairs_on_floor: Option<f64>) -> &'static str {
    let depth = if depth.is_finite() { depth.floor().max(0.0) } else { 0.0 };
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

/// `higherChainTier` (an unknown tier reads as none, as `indexOf` -1 does).
pub fn higher_chain_tier(a: Option<&str>, b: &str) -> &'static str {
    let at = |t: &str| CHAIN_TIER_ORDER.iter().position(|x| *x == t).map(|i| i as i64).unwrap_or(-1);
    let i = 0.max(at(a.unwrap_or("none"))).max(at(b));
    CHAIN_TIER_ORDER[i as usize]
}

/// `chainRungScoreMultiplier` (`CHAIN_MULT` of `chunk-break-rules.ts`).
pub fn chain_rung_score_multiplier(tier: &str) -> f64 {
    match tier {
        "clean" => 2.0,
        "sharp" => 4.0,
        "fever" => 8.0,
        _ => 1.0,
    }
}

/// `comboMultiplierFor`.
pub fn combo_multiplier_for(momentum: f64, pairs_on_floor: Option<f64>) -> f64 {
    let depth = nni(momentum);
    let tier = get_chain_tier(depth, pairs_on_floor);
    if tier != "fever" {
        return chain_rung_score_multiplier(tier);
    }
    let past = depth - chain_tier_rungs(pairs_on_floor).fever;
    chain_rung_score_multiplier("fever") + (past / COMBO_PAST_FEVER_STEP).floor()
}

/// `comboStep`.
pub fn combo_step(multiplier: f64) -> f64 {
    let fever = chain_rung_score_multiplier("fever");
    if multiplier >= fever {
        3.0 + (multiplier - fever)
    } else if multiplier >= chain_rung_score_multiplier("sharp") {
        2.0
    } else if multiplier >= chain_rung_score_multiplier("clean") {
        1.0
    } else {
        0.0
    }
}

/// `comboClearSteps`.
pub fn combo_clear_steps(best_chain: f64, clear_momentum: f64, pairs_on_floor: Option<f64>) -> f64 {
    combo_step(combo_multiplier_for(nni(best_chain).max(nni(clear_momentum)), pairs_on_floor))
}
