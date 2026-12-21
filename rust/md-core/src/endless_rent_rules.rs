//! `endless-rent-rules.ts`: past the Descent a floor's clear owes rent, half a clean floor's score and a quarter more
//! each Endless cycle; a clear that scored less ends the run.

use serde_json::json;

use crate::state::{js_truthy, nni, RunState};

const ENDLESS_RENT_SHARE: f64 = 0.5;
const ENDLESS_RENT_GROWTH: f64 = 1.25;

fn clean_floor_reference(level: f64, rules_version: f64) -> f64 {
    let pairs = crate::pair_curve::pairs_for_floor(level, rules_version);
    let mut total = 0.0;
    let mut streak = 0.0;
    while streak < pairs {
        total += crate::match_turn_rules::calculate_match_score(level, streak, 2.0);
        streak += 1.0;
    }
    total
}

/// `endlessRentForFloor`.
pub fn endless_rent_for_floor(level: f64, rules_version: f64) -> f64 {
    let floor = crate::descent_length_rules::descent_floor_for(level, rules_version);
    let Some(cycle) = crate::floor_mutator_schedule::endless_cycle(floor) else { return 0.0 };
    crate::jsmath::round(ENDLESS_RENT_SHARE * crate::jsmath::pow(ENDLESS_RENT_GROWTH, cycle - 1.0) * clean_floor_reference(level, rules_version))
}

/// `settleEndlessRent`.
pub fn settle_endless_rent(mut cleared: RunState, score_gained: f64) -> Result<RunState, String> {
    if !cleared.get("endless").is_some_and(js_truthy) || cleared.status != "levelComplete" {
        return Ok(cleared);
    }
    let Some(level) = cleared.board.as_ref().map(|b| b.level) else { return Ok(cleared) };
    let rent = endless_rent_for_floor(level, cleared.run_rules_version);
    if rent > 0.0 && nni(score_gained) < rent {
        cleared.status = "gameOver".into();
        cleared.set("runEndReason", json!("rent_unpaid"));
    }
    Ok(cleared)
}
