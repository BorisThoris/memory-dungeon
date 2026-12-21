//! `flip-tile-transition.ts`: turn one hidden card face up; on the second card, start the resolve clock.

use serde_json::Value;

use crate::state::{string_array, RunState};
use crate::Step;

pub const MATCH_DELAY_MS: f64 = 850.0;
const ECHO_EXTRA_RESOLVE_MS: f64 = 380.0;
/// `break-parity` moves it by one millisecond: the red check proves the harness can fail. (Not a delay
/// scaled by `resolveDelayMultiplier`: the soak runs those at 0, where a broken one would not show.)
const MISS_DECISION_HOLD_MS: f64 = if cfg!(feature = "break-parity") { 2401.0 } else { 2400.0 };
pub use crate::tile_identity::WILD_PAIR_KEY;
const TRAIT_CHARGES_FROM: u32 = 115;

/// `tilesArePairMatch`.
pub fn tiles_are_pair_match(a: &crate::state::Tile, b: &crate::state::Tile) -> bool {
    a.pair_key == b.pair_key
        || (a.pair_key == WILD_PAIR_KEY && b.pair_key != WILD_PAIR_KEY)
        || (b.pair_key == WILD_PAIR_KEY && a.pair_key != WILD_PAIR_KEY)
}

/// `missDecisionToolAvailable`.
pub fn miss_decision_tool_available(run: &RunState) -> bool {
    (run.gambit_available_this_floor && !run.gambit_third_flip_used) || run.undo_uses_this_floor > 0.0
}

/// `computeFlipResolveDelayMs` for two cards that are not a pair (the caller has ruled out a match).
fn flip_resolve_delay_ms(run: &RunState, flipped: &[String]) -> Option<f64> {
    let board = run.board.as_ref()?;
    let (Some(a), Some(b)) = (board.tile(&flipped[0]), board.tile(&flipped[1])) else {
        return Some(0.0);
    };
    if tiles_are_pair_match(a, b) {
        return Some(0.0);
    }
    let mut ms = MATCH_DELAY_MS * run.resolve_delay_multiplier;
    if run.echo_feedback_enabled {
        ms += ECHO_EXTRA_RESOLVE_MS;
    }
    if miss_decision_tool_available(run) {
        if run.get("waitOnMiss") == Some(&Value::Bool(true)) {
            return None;
        }
        ms = ms.max(MISS_DECISION_HOLD_MS * run.resolve_delay_multiplier);
    }
    Some(ms)
}

pub fn flip_tile(run: &RunState, tile_id: &str) -> Step {
    let Some(board) = run.board.as_ref() else { return Ok(run.clone()) };
    let current = board.flipped_tile_ids.clone();
    let gambit_third_while_resolving = run.status == "resolving"
        && run.gambit_available_this_floor
        && !run.gambit_third_flip_used
        && current.len() == 2;
    if run.status != "playing" && !gambit_third_while_resolving {
        return Ok(run.clone());
    }
    // Two of a three up (`match-rule-rules.ts`): the turn goes on to its third card.
    let triple_waiting = crate::resolve::pending_triple_key(board, &current).is_some();
    let allow_third = triple_waiting || (run.gambit_available_this_floor && !run.gambit_third_flip_used && current.len() == 2);
    let max_flips = if allow_third { 3 } else { 2 };
    if current.len() >= max_flips {
        return Ok(run.clone());
    }
    let Some(tile) = board.tile(tile_id) else { return Ok(run.clone()) };
    if tile.state != "hidden" || current.iter().any(|id| id == tile_id) {
        return Ok(run.clone());
    }
    // `isTileFlipBlocked`: frozen or vined.
    let frost = crate::state::nni_value(tile.rest.get("frost"));
    if frost > 0.0 || tile.rest.get("vined") == Some(&Value::Bool(true)) {
        return Ok(run.clone());
    }
    let tile_index = board.tile_index(tile_id).expect("found") as f64;
    if current.is_empty() && run.sticky_block_index == Some(tile_index) {
        return Ok(run.clone());
    }

    let mut next = run.clone();
    if !next.flash_pair_revealed_tile_ids.is_empty() {
        next.flash_pair_revealed_tile_ids.clear();
    }
    let evolutions = string_array(next.get("evolutions"));
    if !string_array(next.get("lanternLitTileIds")).is_empty() && !evolutions.iter().any(|e| e == "lantern_of_recall") {
        next.set("lanternLitTileIds", Value::Array(vec![]));
    }
    if !string_array(next.get("realmLitTileIds")).is_empty() {
        next.set("realmLitTileIds", Value::Array(vec![]));
    }
    if !next.peek_revealed_tile_ids.is_empty() {
        next.peek_revealed_tile_ids.clear();
    }

    let mut flipped = current.clone();
    flipped.push(tile_id.to_string());
    let first = current.first().and_then(|id| board.tile(id));
    // No Triples here (checked above): two cards resolve at once when they are a pair, on Element pairs two plain cards
    // of one element too (`tilesMatchOnBoard`).
    let opens_three = flipped.len() == 2 && crate::resolve::pending_triple_key(board, &flipped).is_some();
    let resolves_match_immediately = flipped.len() == 2
        && !opens_three
        && !crate::resolve::is_triple_key(board, &tile.pair_key)
        && first.is_some_and(|f| tiles_are_pair_match(f, tile) || crate::resolve::element_pair_match(board, f, tile));

    let mut resolve_remaining_ms = next.timer_state.resolve_remaining_ms;
    if opens_three {
        resolve_remaining_ms = Some(0.0);
    } else if flipped.len() == 3 && triple_waiting {
        resolve_remaining_ms = Some(if first.is_some_and(|f| tiles_are_pair_match(f, tile)) { 0.0 } else { MATCH_DELAY_MS * next.resolve_delay_multiplier });
    } else if flipped.len() == 2 {
        resolve_remaining_ms = if resolves_match_immediately { Some(0.0) } else { flip_resolve_delay_ms(&next, &flipped) };
    } else if flipped.len() == 3 {
        resolve_remaining_ms = Some(MATCH_DELAY_MS * next.resolve_delay_multiplier);
    }

    // `unmaskOnFlip`: the first flip of a masked card drops its mask, and the floor counts it.
    if tile.has("mask") {
        let dropped = next.nni("masksDroppedThisFloor") + 1.0;
        next.set("masksDroppedThisFloor", dropped.into());
    }
    next.status = if flipped.len() >= 2 && !opens_three { "resolving".into() } else { "playing".into() };
    let board = next.board.as_mut().expect("board");
    for candidate in board.tiles.iter_mut() {
        if candidate.id == tile_id {
            if candidate.has("snowed") {
                candidate.rest.shift_remove("snowed"); // `shedSnow`
            }
            if candidate.has("mask") {
                candidate.rest.shift_remove("mask"); // `dropMask`
            }
            candidate.state = "flipped".into();
        }
    }
    board.flipped_tile_ids = flipped;
    next.flip_history.push(tile_id.to_string());
    next.timer_state.resolve_remaining_ms = resolve_remaining_ms;

    // Rules 114 (`relic-pool-rules.ts`): the pool's relics answer the flip.
    crate::relic_pool::on_pool_flip(run, &mut next, tile_id)?;

    // `recordSighting` (rules 115): the card is one the player has now seen.
    if next.rules() >= TRAIT_CHARGES_FROM {
        let mut seen = string_array(next.get("sightedTileIds"));
        if !seen.iter().any(|id| id == tile_id) {
            seen.push(tile_id.to_string());
            next.set("sightedTileIds", seen.into());
        }
    }
    Ok(next)
}
