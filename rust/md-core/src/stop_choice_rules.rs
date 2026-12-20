//! `stop-choice-rules.ts` and `run-store-rules.ts`'s `setAsideRelic`: keeping one shelf relic through a reroll.

use serde_json::{json, Value};

use crate::state::RunState;

const STOP_CHOICE_FROM: f64 = 113.0;

/// What the store sells that is not a relic (`isRelicId` is false for these and true for every relic on a shelf).
fn is_supply(id: &str) -> bool {
    matches!(id, "miss" | "peek" | "shuffle" | "bomb" | "sweep" | "inscribe") || id.starts_with("focus_") || id.starts_with("prime_")
}

/// `setAsideRelic(run, id)`. `None` is the TS `null`: nothing changes.
pub fn set_aside_relic(run: &RunState, id: &str) -> Option<RunState> {
    let on_shelf = run
        .get("storeStock")
        .and_then(Value::as_array)
        .is_some_and(|stock| stock.iter().any(|s| s.as_str() == Some(id)) && !is_supply(id));
    if run.run_rules_version < STOP_CHOICE_FROM || !on_shelf || run.has_relic(id) || id == "gamblers_purse" {
        return None;
    }
    let mut next = run.clone();
    if run.get("stopSetAside").and_then(Value::as_str) == Some(id) {
        next.rest.shift_remove("stopSetAside");
    } else {
        next.set("stopSetAside", json!(id));
    }
    Some(next)
}
