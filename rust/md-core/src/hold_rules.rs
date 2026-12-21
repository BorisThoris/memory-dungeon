//! `hold-rules.ts`: pressing the Hold (`startHold`). The turn's part (`applyHoldTurn`) lives with the turn wrappers
//! in `resolve.rs`; the release is `release_hold`.

use serde_json::{json, Value};

use crate::descent_length_rules::content_floor;
use crate::state::{nni, RunState};

pub const HOLD_METER_SEGMENTS: f64 = 6.0;

/// `holdSegmentsFor`: Depth 13 (`depth-rules.ts`) arms the Hold at seven.
pub fn hold_segments_for(run: &RunState) -> f64 {
    if crate::common::depth_has(run, "hold_seven") { 7.0 } else { HOLD_METER_SEGMENTS }
}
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
    let segments = hold_segments_for(run);
    let links = segments.min(nni(run.nni("holdLinks")));
    between && !holding && !zone && hold_unlocked(run) && links >= segments
}

/// `startHold`.
pub fn start_hold(run: &RunState) -> Result<RunState, String> {
    if !can_start_hold(run) {
        return Ok(run.clone());
    }
    let mut next = run.clone();
    next.set("holding", json!(true));
    next.set("heldSeedIds", json!([]));
    Ok(next)
}

const HOLD_BURST_FROM: f64 = 91.0;
const WARDEN_TEST_FROM: f64 = 78.0;
const WARDEN_FELL_PAIRS: f64 = 12.0;
const HOURGLASS_GOLD: f64 = 3.0;
const HOURGLASS_SCORE: f64 = 60.0;

/// `releaseHold`: every held pair's break, one per suit, at the chain the run holds now; the floor can clear on it.
/// None when there is nothing to release.
pub fn release_hold(run: &RunState) -> Result<Option<RunState>, String> {
    use crate::chunk_break_rules::{resolve_chunk_break, ChunkBreakInput};
    use crate::element_resonance_rules::{element_pop_spec, PopSpec};
    let between = run.status == "playing" && run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.is_empty());
    if !between || run.get("holding") != Some(&Value::Bool(true)) {
        return Ok(None);
    }
    let start = run.board.as_ref().unwrap();
    let seeds = crate::state::string_array(run.get("heldSeedIds"));
    let held = (seeds.len() / 2) as f64;
    let mut by_suit: Vec<(Option<String>, Vec<String>)> = Vec::new();
    for id in &seeds {
        let suit = start.tile(id).and_then(|t| t.suit()).map(str::to_string);
        match by_suit.iter_mut().find(|(s, _)| *s == suit) {
            Some(entry) => entry.1.push(id.clone()),
            None => by_suit.push((suit, vec![id.clone()])),
        }
    }
    let chain = crate::chain_tier_rules::chain_momentum(crate::chain_tier_rules::run_ladder_chain(run), crate::chain_tier_rules::run_chain_momentum_pairs(run));
    let mut board = start.clone();
    let mut score = 0.0;
    let mut pairs = 0.0;
    for (suit, ids) in &by_suit {
        let reacting = element_pop_spec(run, suit.as_deref());
        let spec = match (&reacting, suit) {
            (PopSpec::Nothing, Some(s)) if run.run_rules_version >= HOLD_BURST_FROM => {
                PopSpec::Burst { suits: vec![s.clone()], pairs_per_suit: ((ids.len() / 2) as f64).max(1.0) }
            }
            _ => reacting,
        };
        let result = resolve_chunk_break(&ChunkBreakInput { board: &board, run, matched_tile_ids: ids, chain, spec });
        board = result.board;
        score += result.score;
        pairs += result.broken_pair_keys.len() as f64;
    }
    // The odd cards the release broke: a Turncoat's promise goes with its card, an Hourglass with sand left is caught.
    let mut caught: Vec<String> = Vec::new();
    for tile in board.tiles.iter_mut() {
        let odd = tile.rest.get("turncoat").is_some_and(|v| !v.is_null()) || tile.rest.get("hourglass").is_some_and(|v| !v.is_null());
        if tile.state != "removed" || !odd {
            continue;
        }
        if crate::state::nni_value(tile.rest.get("hourglass")) > 0.0 && !caught.contains(&tile.pair_key) {
            caught.push(tile.pair_key.clone());
        }
        for key in ["turncoat", "turncoatDealt", "hourglass"] {
            tile.rest.shift_remove(key);
        }
    }
    score += HOURGLASS_SCORE * caught.len() as f64;
    let pinned = crate::state::string_array(run.get("pinnedTileIds"));
    let columns = crate::common::board_columns(&board);
    let mut tiles = board.tiles.clone();
    crate::realm_hold_policy::reconcile_realm_holds(&mut tiles, columns, Some(&start.tiles), &pinned);
    board.tiles = tiles;
    let mut released = run.clone();
    released.board = Some(board);
    if !caught.is_empty() {
        released.set("gold", json!(run.nni("gold") + HOURGLASS_GOLD * caught.len() as f64));
        released.set("hourglassesCaughtThisRun", json!(run.nni("hourglassesCaughtThisRun") + caught.len() as f64));
    }
    released.set("holding", json!(false));
    released.set("heldSeedIds", json!([]));
    released.set("holdLinks", json!(0));
    released.set("holdsReleasedThisFloor", json!(run.nni("holdsReleasedThisFloor") + 1.0));
    released.set("largestHoldThisRun", json!(run.nni("largestHoldThisRun").max(pairs)));
    released.set("largestHeldReleaseThisRun", json!(run.nni("largestHeldReleaseThisRun").max(held)));
    released.set("lastHoldRelease", json!({ "pairs": held, "level": start.level, "turn": run.nni("turnsThisFloor") }));
    let mut stats = run.stats.as_object().cloned().unwrap_or_default();
    stats.insert("totalScore".into(), json!(crate::state::nni_value(run.stats.get("totalScore")) + score));
    stats.insert("currentLevelScore".into(), json!(crate::state::nni_value(run.stats.get("currentLevelScore")) + score));
    released.stats = Value::Object(stats);
    // Keystone Heart: a release of ten pairs or more refills a miss.
    let mut released = released;
    if crate::common::has_evolution(run, "keystone_heart") && held >= 10.0 {
        if let Some(bank) = crate::miss_bank::read_miss_bank(&released) {
            let cap = crate::miss_bank::miss_bank_cap_plain(&released);
            released.set("missBank", crate::miss_bank::miss_bank_value(&crate::miss_bank::grant_misses(&bank, start.level, 1.0, cap)));
        }
    }
    let carved = if pairs > 0.0 { crate::carve_rules::spend_carve(released) } else { released };
    let risen = crate::resolve::promote_run_beneath(carved)?;
    let severity = run.get("realmSeverity").and_then(Value::as_str);
    let fells = run.run_rules_version >= WARDEN_TEST_FROM
        && start.str("floorArchetypeId") == Some("warden_hall")
        && (matches!(severity, Some("wild" | "raging")) || crate::common::depth_has(run, "warden_always"))
        && held >= WARDEN_FELL_PAIRS;
    if fells {
        let mut felled = risen;
        crate::spiral_rules::wipe_footprints(felled.board.as_mut().unwrap());
        felled.set("wardenFelled", json!(true));
        let board = felled.board.clone().unwrap();
        return Ok(Some(crate::floor_clear_transition::finalize_level(&felled, &board)?));
    }
    let board = risen.board.clone().unwrap();
    if crate::resolve::is_board_complete(&board) {
        return Ok(Some(crate::floor_clear_transition::finalize_level(&risen, &board)?));
    }
    Ok(Some(risen))
}
