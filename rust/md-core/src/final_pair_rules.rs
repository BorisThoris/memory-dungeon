//! `final-pair-rules.ts`: the floor's last two live cards, a pair, turned for the player.

use serde_json::Value;

use crate::flip::tiles_are_pair_match;
use crate::state::{RunState, Tile};

const FINAL_PAIR_RESOLVE_MS: f64 = 300.0;

/// `getFinalPair`.
fn final_pair(run: &RunState) -> Option<(Tile, Tile)> {
    if run.status != "playing" {
        return None;
    }
    let live: Vec<&Tile> = run.board.as_ref()?.tiles.iter().filter(|t| t.state == "hidden" || t.state == "flipped").take(3).collect();
    match live[..] {
        [a, b] if tiles_are_pair_match(a, b) => Some((a.clone(), b.clone())),
        _ => None,
    }
}

/// `revealFinalPair`; None when there is no final pair to turn.
pub fn reveal_final_pair(run: &RunState) -> Option<RunState> {
    let (a, b) = final_pair(run)?;
    let mut next = run.clone();
    let masks = [&a, &b].iter().filter(|t| t.has("mask")).count();
    if masks > 0 {
        next.set("masksDroppedThisFloor", (run.nni("masksDroppedThisFloor") + masks as f64).into());
    }
    let ids = vec![a.id.clone(), b.id.clone()];
    let board = next.board.as_mut()?;
    for tile in board.tiles.iter_mut().filter(|t| ids.contains(&t.id)) {
        if tile.has("mask") {
            tile.rest.shift_remove("mask");
        }
        tile.state = "flipped".into();
    }
    board.flipped_tile_ids = ids;
    next.flip_history.extend([a, b].into_iter().filter(|t| t.state == "hidden").map(|t| t.id));
    next.status = "resolving".into();
    next.peek_revealed_tile_ids = Vec::new();
    next.flash_pair_revealed_tile_ids = Vec::new();
    next.set("lanternLitTileIds", Value::Array(vec![]));
    next.set("realmLitTileIds", Value::Array(vec![]));
    next.timer_state.resolve_remaining_ms = Some(FINAL_PAIR_RESOLVE_MS);
    Some(next)
}
