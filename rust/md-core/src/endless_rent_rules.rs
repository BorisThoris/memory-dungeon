//! `endless-rent-rules.ts`: past the Descent a floor's clear owes rent. Not ported: a run in the Endless is refused.

use crate::state::{js_truthy, RunState};

/// `settleEndlessRent`: a run with no `endless` owes nothing; one with it is refused (`endless.rent`).
pub fn settle_endless_rent(cleared: RunState, _score_gained: f64) -> Result<RunState, String> {
    if cleared.get("endless").is_some_and(js_truthy) {
        return Err("endless.rent".into());
    }
    Ok(cleared)
}
