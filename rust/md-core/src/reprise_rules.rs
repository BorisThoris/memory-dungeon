//! `reprise-rules.ts`: the Reprise replays the floor's last turns (`reprise`). Recording a turn
//! (`recordRepriseTurn`) runs with the turn wrappers in `resolve.rs`.

use serde_json::{json, Value};

use crate::descent_length_rules::content_floor;
use crate::state::{nni_value, RunState};

pub const REPRISE_FROM: f64 = 83.0;
pub const REPRISE_TURNS: usize = 3;
const VERB_STAIRCASE_FROM: f64 = 89.0;

fn turns(run: &RunState) -> Vec<Value> {
    run.get("repriseTurns").and_then(Value::as_array).cloned().unwrap_or_default()
}

/// `repriseTurnsFor`: five with the Echo Chamber.
fn reprise_turns_for(run: &RunState) -> usize {
    if crate::common::has_evolution(run, "echo_chamber") { 5 } else { REPRISE_TURNS }
}

/// `canReprise`.
pub fn can_reprise(run: &RunState) -> bool {
    let first = if run.run_rules_version >= VERB_STAIRCASE_FROM { 11.0 } else { 41.0 };
    run.status == "playing"
        && run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.is_empty())
        && run.run_rules_version >= REPRISE_FROM
        && run.board.as_ref().map_or(0.0, content_floor) >= first
        && !crate::state::js_truthy(run.get("repriseUsedThisFloor").unwrap_or(&Value::Null))
        && turns(run).len() >= reprise_turns_for(run)
}

fn stat(run: &RunState, key: &str) -> f64 {
    nni_value(run.stats.get(key))
}

fn set_stat(run: &mut RunState, key: &str, value: f64) {
    if !run.stats.is_object() {
        run.stats = json!({});
    }
    run.stats.as_object_mut().unwrap().insert(key.into(), json!(value));
}

/// `reprise(run, applyMissBudget)`.
pub fn reprise(run: &RunState) -> Result<RunState, String> {
    if !can_reprise(run) {
        return Ok(run.clone());
    }
    let all = turns(run);
    let replayed = all[all.len() - reprise_turns_for(run)..].to_vec();
    let mut next = run.clone();
    next.set("repriseUsedThisFloor", json!(true));
    next.set("reprisesThisRun", json!(run.nni("reprisesThisRun") + 1.0));
    for turn in replayed {
        if next.status != "playing" {
            break;
        }
        if turn.get("matched") == Some(&Value::Bool(true)) {
            let score = turn.get("score").and_then(Value::as_f64).unwrap_or(0.0);
            let streak = stat(&next, "currentStreak") + 1.0;
            let total = stat(&next, "totalScore") + score;
            let level_score = stat(&next, "currentLevelScore") + score;
            let best = stat(&next, "bestStreak").max(streak);
            set_stat(&mut next, "totalScore", total);
            set_stat(&mut next, "currentLevelScore", level_score);
            set_stat(&mut next, "currentStreak", streak);
            set_stat(&mut next, "bestStreak", best);
        } else {
            let mut missed = next.clone();
            let mismatches = stat(&next, "mismatches") + 1.0;
            let tries = stat(&next, "tries") + 1.0;
            set_stat(&mut missed, "mismatches", mismatches);
            set_stat(&mut missed, "tries", tries);
            set_stat(&mut missed, "currentStreak", 0.0);
            if let Some(board) = next.board.as_ref() {
                crate::resolve::check_supported(&next, board)?;
            }
            next = crate::resolve::apply_miss_budget(&next, missed)?;
        }
    }
    Ok(next)
}
