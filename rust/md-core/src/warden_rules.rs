//! `warden-rules.ts`: the choice past the Warden (the clear's own outcome is written by the floor clear).

use serde_json::{json, Value};

use crate::state::RunState;

/// `awaitsWardenChoice`: the Warden's floor cleared and the run not yet in Endless.
pub fn awaits_warden_choice(run: &RunState) -> bool {
    run.status == "levelComplete"
        && run.get("wardenOutcome").and_then(Value::as_str) == Some("cleared")
        && !run.get("endless").is_some_and(crate::state::js_truthy)
}

/// `descendIntoEndless`: the same run goes on into Endless (it is recorded when it ends).
pub fn descend_into_endless(run: &RunState) -> RunState {
    let mut next = run.clone();
    if awaits_warden_choice(run) {
        next.set("endless", json!(true));
    }
    next
}
