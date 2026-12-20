//! `scarce-gold-rules.ts` (rules 111): what a floor clear pays when gold is scarce.

use crate::state::{nni, RunState};

pub const SCARCE_GOLD_FROM: f64 = 111.0;
const COMBO_CLEAR_GOLD_PER_STEP: f64 = 3.0;
const SCARCE_PAR_GOLD_CAP: f64 = 3.0;
const STOP_INTEREST_PER: f64 = 5.0;
const STOP_INTEREST_CAP: f64 = 10.0;

/// `scarceGold`.
pub fn scarce_gold(run: &RunState) -> bool {
    nni(run.run_rules_version) >= SCARCE_GOLD_FROM
}

/// `comboClearGold`.
pub fn combo_clear_gold(steps: f64) -> f64 {
    nni(steps) * COMBO_CLEAR_GOLD_PER_STEP
}

/// `scarceParGold`.
pub fn scarce_par_gold(turns_under_par: f64) -> f64 {
    SCARCE_PAR_GOLD_CAP.min(nni(turns_under_par))
}

/// `stopInterestFor`.
pub fn stop_interest_for(gold: f64) -> f64 {
    STOP_INTEREST_CAP.min((nni(gold) / STOP_INTEREST_PER).floor())
}
