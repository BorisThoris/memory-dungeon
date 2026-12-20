//! `hold-rules.ts`: pressing the Hold (`startHold`). The turn's part (`applyHoldTurn`) lives with the turn wrappers
//! in `resolve.rs`; the release (`releaseHold`) pops and is not ported.

use serde_json::{json, Value};

use crate::descent_length_rules::content_floor;
use crate::state::{nni, RunState};

pub const HOLD_METER_SEGMENTS: f64 = 6.0;
const VERB_STAIRCASE_FROM: f64 = 89.0;

/// `verbReached('hold', run)`: the Hold arrives on floor 5 of the staircase (13 before it).
fn hold_unlocked(run: &RunState) -> bool {
    let first = if run.run_rules_version >= VERB_STAIRCASE_FROM { 5.0 } else { 13.0 };
    run.board.as_ref().map_or(0.0, content_floor) >= first
}

/// `canStartHold`: between turns, not holding, no Zone, unlocked, the meter full.
pub fn can_start_hold(run: &RunState) -> bool {
    let between = run.status == "playing" && run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.is_empty());
    let holding = crate::state::js_truthy(run.get("holding").unwrap_or(&Value::Null));
    let zone = crate::state::js_truthy(run.get("zone").unwrap_or(&Value::Null));
    let links = HOLD_METER_SEGMENTS.min(nni(run.nni("holdLinks")));
    between && !holding && !zone && hold_unlocked(run) && links >= HOLD_METER_SEGMENTS
}

/// `startHold`.
pub fn start_hold(run: &RunState) -> Result<RunState, String> {
    if run.nni("depth") > 0.0 {
        return Err("depth".into());
    }
    if !can_start_hold(run) {
        return Ok(run.clone());
    }
    let mut next = run.clone();
    next.set("holding", json!(true));
    next.set("heldSeedIds", json!([]));
    Ok(next)
}
