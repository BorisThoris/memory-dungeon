//! `warden-rules.ts`: the choice past the Warden, to take the win or go on (the clear's own outcome is written by the floor
//! clear).

use serde_json::{json, Value};

use crate::state::RunState;

/// `awaitsWardenChoice`: the Warden's floor cleared and the run not yet in Endless.
pub fn awaits_warden_choice(run: &RunState) -> bool {
    run.status == "levelComplete"
        && run.get("wardenOutcome").and_then(Value::as_str) == Some("cleared")
        && !run.get("endless").is_some_and(crate::state::js_truthy)
}

/// `endRunAfterWardenClear`: the win taken, the pot of a cash-in run banked; None when there is no win to take.
pub fn end_run_after_warden_clear(run: &RunState) -> Option<RunState> {
    if !awaits_warden_choice(run) {
        return None;
    }
    let mut won = if crate::combo_cash_in_rules::active(run) { crate::combo_cash_in_rules::bank_combo_pot(run) } else { run.clone() };
    won.status = "gameOver".into();
    won.set("runEndReason", json!("warden_cleared"));
    Some(won)
}

/// `descendIntoEndless`: the same run goes on into Endless (it is recorded when it ends).
pub fn descend_into_endless(run: &RunState) -> RunState {
    let mut next = run.clone();
    if awaits_warden_choice(run) {
        next.set("endless", json!(true));
    }
    next
}
