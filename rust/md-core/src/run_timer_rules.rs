//! `run-timer-rules.ts`: pause, resume and the dev-only board reveal.

use serde_json::Value;

use crate::state::{js_truthy, RunState};

const DEBUG_REVEAL_MS: f64 = 1500.0;

fn is_resumable(status: &str) -> bool {
    matches!(status, "memorize" | "playing" | "resolving")
}

/// `pauseRun`; None when the run cannot be paused.
pub fn pause_run(run: &RunState) -> Option<RunState> {
    if !is_resumable(&run.status) {
        return None;
    }
    let mut next = run.clone();
    next.timer_state.paused_from_status = Some(run.status.clone());
    next.status = "paused".into();
    Some(next)
}

/// `resumeRun`; None when there is nothing to resume.
pub fn resume_run(run: &RunState) -> Option<RunState> {
    let from = run.timer_state.paused_from_status.clone().filter(|s| is_resumable(s))?;
    if run.status != "paused" {
        return None;
    }
    let mut next = run.clone();
    next.timer_state.paused_from_status = None;
    next.status = from.clone();
    if from == "resolving" {
        match &run.board {
            None => {
                next.status = "gameOver".into();
                if run.get("runEndReason").map_or(true, Value::is_null) {
                    next.set("runEndReason", "quit".into());
                }
                next.timer_state.resolve_remaining_ms = None;
            }
            Some(board) if board.flipped_tile_ids.len() < 2 => {
                next.status = "playing".into();
                next.timer_state.resolve_remaining_ms = None;
            }
            Some(_) => {}
        }
    }
    Some(next)
}

/// `enableDebugPeek`.
pub fn enable_debug_peek(run: &RunState, disable_achievements: bool) -> RunState {
    let mut next = run.clone();
    next.set("debugPeekActive", true.into());
    next.set("debugUsed", true.into());
    if disable_achievements {
        next.set("achievementsEnabled", false.into());
    }
    next.timer_state.debug_reveal_remaining_ms = Some(DEBUG_REVEAL_MS);
    next
}

/// `disableDebugPeek`; None when no reveal is on.
pub fn disable_debug_peek(run: &RunState) -> Option<RunState> {
    if !run.get("debugPeekActive").is_some_and(js_truthy) {
        return None;
    }
    let mut next = run.clone();
    next.set("debugPeekActive", false.into());
    next.timer_state.debug_reveal_remaining_ms = None;
    Some(next)
}
