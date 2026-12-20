//! `relic-streak-rules.ts` (rules 112): the Gambler's Purse's win on a clear at Sharp or better.

use crate::state::{nni, RunState};

const RELIC_STREAK_FROM: f64 = 112.0;
const GAMBLERS_PURSE_LIVES: f64 = 3.0;

/// `relicStreak`.
pub fn relic_streak(run: &RunState) -> bool {
    nni(run.run_rules_version) >= RELIC_STREAK_FROM
}

/// `gamblersPurseWin`.
pub fn gamblers_purse_win(run: &RunState, clear_tier: &str) -> f64 {
    if relic_streak(run) && run.has_relic("gamblers_purse") && (clear_tier == "sharp" || clear_tier == "fever") {
        GAMBLERS_PURSE_LIVES
    } else {
        0.0
    }
}
