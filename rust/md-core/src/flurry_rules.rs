//! `flurry-rules.ts`: the Flurry (rules 99), past the Gate the study is a grab.

use serde_json::{json, Value};

use crate::state::{nni_value, RunState};
use crate::{Refusal, Step};

pub const FLURRY_FROM: f64 = 99.0;
const FLURRY_KEEPS_SHARE: f64 = 0.5;

/// `isFlurryFloor`.
fn is_flurry_floor(run: &RunState) -> bool {
    let Some(board) = run.board.as_ref() else { return false };
    let rules = run.run_rules_version;
    if rules < FLURRY_FROM {
        return false;
    }
    let tag = board.rest.get("floorTag").and_then(Value::as_str);
    let archetype = board.rest.get("floorArchetypeId").and_then(Value::as_str);
    let triples = board.rest.get("tripleKeys").and_then(Value::as_array).is_some_and(|a| !a.is_empty());
    if tag == Some("boss") || archetype == Some("spiral_hall") || triples {
        return false;
    }
    crate::floor_mutator_schedule::descent_act_for_level(board.level, rules).id != "gate"
}

/// `canFlurryGrab`.
pub fn can_flurry_grab(run: &RunState) -> bool {
    if run.status != "memorize" || !is_flurry_floor(run) {
        return false;
    }
    let board = run.board.as_ref().unwrap();
    let mut left: Vec<&str> = Vec::new();
    let mut dealt: Vec<&str> = Vec::new();
    for tile in &board.tiles {
        if crate::common::is_singleton_utility_pair_key(&tile.pair_key) || tile.state == "removed" {
            continue;
        }
        if !dealt.contains(&tile.pair_key.as_str()) {
            dealt.push(&tile.pair_key);
        }
        if tile.state == "hidden" && !left.contains(&tile.pair_key.as_str()) {
            left.push(&tile.pair_key);
        }
    }
    left.len() as f64 > (dealt.len() as f64 * FLURRY_KEEPS_SHARE).ceil().max(1.0)
}

/// `returnFlurryHeld`.
fn return_flurry_held(run: &RunState) -> RunState {
    let mut next = run.clone();
    if let Some(board) = next.board.as_mut() {
        if board.flipped_tile_ids.is_empty() {
            return next;
        }
        let held = std::mem::take(&mut board.flipped_tile_ids);
        for tile in board.tiles.iter_mut() {
            if held.contains(&tile.id) && tile.state == "flipped" {
                tile.state = "hidden".into();
            }
        }
    }
    next
}

fn end_study(run: &RunState) -> Step {
    crate::study::finish_memorize_phase(&return_flurry_held(run))
}

/// `recordFrenzyDialGrab` (rules 109 to 111): a grab that banked one of the Dial's lives says so.
fn record_frenzy_dial_grab(before: &RunState, after: &mut RunState) {
    let rules = after.run_rules_version;
    if !(109.0..112.0).contains(&rules) || !after.has_relic("frenzy_dial") {
        return;
    }
    let (per_life, max_lives): (f64, f64) = if rules >= 110.0 { (1.0, 3.0) } else { (2.0, 2.0) };
    let banked = |r: &RunState| max_lives.min((r.nni("flurryGrabsThisFloor") / per_life).floor());
    let gained = banked(after) - banked(before);
    if gained > 0.0 {
        crate::resolve::record_relic_trigger(after, crate::resolve::trigger("frenzy_dial", "life", gained, None));
    }
}

/// `flurryPress`: the first card of a grab is held; the second claims the two through the floor's own turn when they are a
/// pair, and ends the study when they are not.
pub fn flurry_press(run: &RunState, tile_id: &str) -> Step {
    if !can_flurry_grab(run) {
        return Ok(run.clone());
    }
    let board = run.board.as_ref().unwrap();
    let Some(tile) = board.tile(tile_id) else { return Ok(run.clone()) };
    if tile.state != "hidden" || crate::resolve::is_tile_flip_blocked(tile) || board.flipped_tile_ids.iter().any(|id| id == tile_id) {
        return Ok(run.clone());
    }
    let mut playing = run.clone();
    playing.status = "playing".into();
    let Some(held_id) = board.flipped_tile_ids.first() else {
        let mut held = crate::flip::flip_tile(&playing, tile_id)?;
        if !held.board.as_ref().is_some_and(|b| b.flipped_tile_ids.iter().any(|id| id == tile_id)) {
            return Ok(run.clone());
        }
        held.status = "memorize".into();
        held.timer_state = run.timer_state.clone();
        return Ok(held);
    };
    let Some(held_tile) = board.tile(held_id) else { return end_study(run) };
    if !(crate::flip::tiles_are_pair_match(held_tile, tile) || crate::resolve::element_pair_match(board, held_tile, tile)) {
        return end_study(run);
    }
    let resolved = crate::resolve::resolve_board_turn(&crate::flip::flip_tile(&playing, tile_id)?)?;
    let mismatches = |r: &RunState| nni_value(r.stats.get("mismatches"));
    if mismatches(&resolved) != mismatches(run) || resolved.status == "gameOver" {
        return end_study(run);
    }
    let mut grabbed = resolved;
    grabbed.set("flurryGrabsThisFloor", json!(run.nni("flurryGrabsThisFloor") + 1.0));
    grabbed.set("flurryGrabsThisRun", json!(run.nni("flurryGrabsThisRun") + 1.0));
    record_frenzy_dial_grab(run, &mut grabbed);
    if grabbed.status == "playing" {
        grabbed.status = "memorize".into();
        grabbed.timer_state = run.timer_state.clone();
    }
    Ok(grabbed)
}

/// The hall's `flurry` step: two presses, the first of which must hold a card.
pub fn flurry_step(run: &RunState, a: &str, b: &str) -> Step {
    let held = flurry_press(run, a)?;
    if held == *run {
        return Err(Refusal::Unsupported("hall.turn_refused".into()));
    }
    flurry_press(&held, b)
}

/// The soak's study with the Flurry (`studyWithFlurry`), replayed from the cards it turned: each two a grab, a card left
/// held the wrong tap that ended the study; then the study ends.
pub fn study_with_presses(run: &RunState, presses: &[String], held: bool) -> Step {
    let mut current = run.clone();
    for chunk in presses.chunks(2) {
        current = flurry_press(&current, &chunk[0])?;
        if chunk.len() == 2 {
            current = flurry_press(&current, &chunk[1])?;
        } else if current.status == "memorize" && !held {
            current = end_study(&current)?;
        }
    }
    crate::study::finish_memorize_phase(&current)
}
