//! `secondary-objective-rules.ts`: what a floor clear's objectives pay (`getFloorClearObjectiveResult`).

use serde_json::Value;

use crate::floor_mutator_schedule::FLOOR_SCHEDULE_RULES_VERSION;
use crate::floor_par::{par_turns_for_board, turns_taken_this_floor};
use crate::state::{js_truthy, Board, RunState};

const FLIP_PAR_BONUS_SCORE: f64 = 45.0;
const SCHOLAR_STYLE_FLOOR_BONUS_SCORE: f64 = 50.0;
const CURSED_LAST_BONUS_SCORE: f64 = 65.0;
const FEATURED_OBJECTIVE_STREAK_BONUS_PER_STEP: f64 = 10.0;
const FEATURED_OBJECTIVE_STREAK_BONUS_MAX: f64 = 50.0;
const FEATURED_OBJECTIVE_STREAK_MISS_DECAY: f64 = 2.0;

/// `FEATURED_OBJECTIVE_BONUS_SCORES`.
fn featured_objective_bonus_score(id: &str) -> Option<f64> {
    match id {
        "amplified_reaction" | "calm_reaction" | "flip_par" => Some(FLIP_PAR_BONUS_SCORE),
        "scholar_style" => Some(SCHOLAR_STYLE_FLOOR_BONUS_SCORE),
        "cursed_last" => Some(CURSED_LAST_BONUS_SCORE),
        _ => None,
    }
}

fn truthy(run: &RunState, key: &str) -> bool {
    run.get(key).is_some_and(js_truthy)
}

fn board_truthy(board: &Board, key: &str) -> bool {
    board.rest.get(key).is_some_and(js_truthy)
}

fn pair_count(board: &Board) -> f64 {
    board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(f64::NAN)
}

/// `isWithinFloorPar`.
pub fn is_within_floor_par(run: &RunState, board: &Board) -> bool {
    pair_count(board) >= 2.0 && turns_taken_this_floor(run) <= par_turns_for_board(Some(board))
}

/// `isFeaturedObjectiveCompleted`.
fn is_featured_objective_completed(run: &RunState, board: &Board, id: &str) -> bool {
    match id {
        "amplified_reaction" => run.get("amplifiedGoalThisFloor") == Some(&Value::Bool(true)),
        "calm_reaction" => run.get("calmGoalThisFloor") == Some(&Value::Bool(true)),
        "scholar_style" => !truthy(run, "shuffleUsedThisFloor"),
        "cursed_last" => board_truthy(board, "cursedPairKey") && !truthy(run, "cursedMatchedEarlyThisFloor"),
        "flip_par" => is_within_floor_par(run, board),
        _ => false,
    }
}

pub struct FloorClearObjectiveResult {
    pub bonus_tags: Vec<String>,
    pub featured_objective_streak: f64,
    pub featured_objective_streak_bonus: f64,
    pub featured_objective_completed: bool,
    pub featured_objective_id: Option<String>,
    pub objective_bonus: f64,
}

/// `getFloorClearObjectiveResult`. Err on a featured objective id the TS table does not know (its bonus would be NaN).
pub fn get_floor_clear_objective_result(run: &RunState, board: &Board) -> Result<FloorClearObjectiveResult, String> {
    let game_mode = run.get("gameMode").and_then(Value::as_str);
    let featured = board.rest.get("featuredObjectiveId").filter(|v| !v.is_null());
    // `isEndlessFeaturedObjectiveBoard`.
    let featured_objective_id: Option<String> = if game_mode == Some("endless") && run.run_rules_version >= FLOOR_SCHEDULE_RULES_VERSION {
        match featured {
            Some(Value::String(id)) => Some(id.clone()),
            Some(_) => return Err("objective.featured_id".into()),
            None => None,
        }
    } else {
        None
    };
    let completed = featured_objective_id.as_deref().is_some_and(|id| is_featured_objective_completed(run, board, id));
    // `getFeaturedObjectiveClearResult`.
    let previous = run.nni("featuredObjectiveStreak");
    let streak = match &featured_objective_id {
        Some(_) if completed => previous + 1.0,
        Some(_) => 0f64.max(previous - FEATURED_OBJECTIVE_STREAK_MISS_DECAY),
        None => previous,
    };
    let streak_bonus = if featured_objective_id.is_some() && completed {
        (0f64.max(streak - 1.0) * FEATURED_OBJECTIVE_STREAK_BONUS_PER_STEP).min(FEATURED_OBJECTIVE_STREAK_BONUS_MAX)
    } else {
        0.0
    };
    let mut bonus_tags = Vec::new();
    let mut objective_bonus = 0.0;
    if let Some(id) = &featured_objective_id {
        if completed {
            objective_bonus += featured_objective_bonus_score(id).ok_or("objective.featured_id")?;
            bonus_tags.push(id.clone());
            if streak_bonus > 0.0 {
                bonus_tags.push("objective_streak".into());
            }
        }
    } else {
        // `getDefaultClearObjectiveBonus`.
        if !truthy(run, "shuffleUsedThisFloor") {
            objective_bonus += SCHOLAR_STYLE_FLOOR_BONUS_SCORE;
            bonus_tags.push("scholar_style".into());
        }
        if board_truthy(board, "cursedPairKey") && !truthy(run, "cursedMatchedEarlyThisFloor") {
            objective_bonus += CURSED_LAST_BONUS_SCORE;
            bonus_tags.push("cursed_last".into());
        }
        if is_within_floor_par(run, board) {
            objective_bonus += FLIP_PAR_BONUS_SCORE;
            bonus_tags.push("flip_par".into());
        }
    }
    Ok(FloorClearObjectiveResult {
        bonus_tags,
        featured_objective_streak: streak,
        featured_objective_streak_bonus: streak_bonus,
        featured_objective_completed: completed,
        featured_objective_id,
        objective_bonus,
    })
}
