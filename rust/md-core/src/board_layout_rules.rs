//! `board-layout-rules.ts`: the board re-wrapped to another width, every card keeping its cell's index.

use serde_json::json;

use crate::state::RunState;

fn can_reflow(run: &RunState) -> bool {
    run.board.as_ref().is_some_and(|b| !b.truthy("fold"))
        && (run.status == "playing"
            || run.status == "memorize"
            || (run.status == "paused" && run.timer_state.paused_from_status.as_deref() != Some("resolving")))
}

/// `reflowRunBoard`; None when the board cannot take this width or already has it.
pub fn reflow_run_board(run: &RunState, columns: f64) -> Option<RunState> {
    let board = run.board.as_ref()?;
    let count = board.tiles.len() as f64;
    if !can_reflow(run) || columns.fract() != 0.0 || columns < 1.0 || columns > count {
        return None;
    }
    let rows = (count / columns).ceil();
    let has = |key: &str, value: f64| board.rest.get(key).and_then(serde_json::Value::as_f64) == Some(value);
    if has("columns", columns) && has("rows", rows) {
        return None;
    }
    let mut next = run.clone();
    let rest = &mut next.board.as_mut()?.rest;
    rest.insert("columns".into(), json!(columns));
    rest.insert("rows".into(), json!(rows));
    Some(next)
}
