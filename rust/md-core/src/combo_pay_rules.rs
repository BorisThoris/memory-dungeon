//! `combo-pay-rules.ts`: the combo pays (rules 106): a match at the ladder's multiplier, gold for a rung reached,
//! and from rules 107 two Colossus blows at Fever.

use serde_json::Value;

use crate::chain_tier_rules::{chain_momentum, chain_tier_rungs, get_chain_tier, run_chain_momentum_pairs, run_chain_tier, run_ladder_chain};
use crate::chunk_break_rules::chain_mult;
use crate::scarce_gold_rules::scarce_gold;
use crate::state::{nni, RunState};

pub const COMBO_PAYS_FROM: f64 = 106.0;
pub const COMBO_PAST_FEVER_STEP: f64 = 3.0;
pub const COMBO_RUNG_GOLD: f64 = 1.0;
pub const COMBO_RUNG_GOLD_FROM_111: f64 = 2.0;
pub const COMBO_STRIKES_FROM: f64 = 107.0;
pub const COMBO_FEVER_BLOWS: f64 = 2.0;

pub fn combo_pays(run: &RunState) -> bool {
    nni(run.run_rules_version) >= COMBO_PAYS_FROM
}

pub fn combo_multiplier_for(momentum: f64, pairs_on_floor: Option<f64>) -> f64 {
    let depth = nni(momentum);
    let tier = get_chain_tier(depth, pairs_on_floor);
    if tier != "fever" {
        return chain_mult(tier);
    }
    let past = depth - chain_tier_rungs(pairs_on_floor).fever;
    chain_mult("fever") + (past / COMBO_PAST_FEVER_STEP).floor()
}

pub fn combo_step(multiplier: f64) -> f64 {
    let fever = chain_mult("fever");
    if multiplier >= fever {
        3.0 + (multiplier - fever)
    } else if multiplier >= chain_mult("sharp") {
        2.0
    } else if multiplier >= chain_mult("clean") {
        1.0
    } else {
        0.0
    }
}

pub fn combo_clear_steps(best_chain: f64, clear_momentum: f64, pairs_on_floor: Option<f64>) -> f64 {
    combo_step(combo_multiplier_for(nni(best_chain).max(nni(clear_momentum)), pairs_on_floor))
}

fn board_pair_count(run: &RunState) -> Option<f64> {
    run.board.as_ref().and_then(|b| b.rest.get("pairCount")).and_then(Value::as_f64)
}

pub fn run_combo_multiplier(run: &RunState) -> f64 {
    if combo_pays(run) {
        combo_multiplier_for(chain_momentum(run_ladder_chain(run), run_chain_momentum_pairs(run)), board_pair_count(run))
    } else {
        1.0
    }
}

pub fn combo_rung_gold(before: &RunState, after: &RunState) -> f64 {
    if !combo_pays(after) {
        return 0.0;
    }
    let pairs = board_pair_count(after);
    let from = combo_step(combo_multiplier_for(chain_momentum(run_ladder_chain(before), run_chain_momentum_pairs(before)), pairs));
    let to = combo_step(combo_multiplier_for(chain_momentum(run_ladder_chain(after), run_chain_momentum_pairs(after)), pairs));
    (to - from).max(0.0) * if scarce_gold(after) { COMBO_RUNG_GOLD_FROM_111 } else { COMBO_RUNG_GOLD }
}

pub fn combo_colossus_blows(run: &RunState) -> f64 {
    if nni(run.run_rules_version) >= COMBO_STRIKES_FROM && run_chain_tier(run) == "fever" {
        COMBO_FEVER_BLOWS
    } else {
        1.0
    }
}
