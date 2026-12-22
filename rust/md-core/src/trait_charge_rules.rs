//! `trait-charge-rules.ts` (rules 115): the Sweep takes one face-down pair carrying a trait off the board, the Inscription
//! writes a trait onto a face-down pair whose two cards were both seen this floor.

use serde_json::{json, Value};

use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{js_truthy, string_array, Board, RunState, Tile};
use crate::tile_identity::is_singleton_utility_pair_key;
use crate::Step;

pub const SWEEP_TRAITS: [&str; 4] = ["echo", "heavy", "conduit", "stasis"];
pub const INSCRIBE_TRAITS: [&str; 3] = ["echo", "conduit", "stasis"];
const TRAIT_CHARGES_FROM: f64 = 115.0;

fn pairs_on_board(board: &Board) -> Vec<(String, Vec<&Tile>)> {
    let mut pairs: Vec<(String, Vec<&Tile>)> = Vec::new();
    for tile in board.tiles.iter().filter(|t| !is_singleton_utility_pair_key(&t.pair_key)) {
        match pairs.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some((_, cards)) => cards.push(tile),
            None => pairs.push((tile.pair_key.clone(), vec![tile])),
        }
    }
    pairs
}

fn pairs_left(board: &Board) -> usize {
    let mut keys: Vec<&str> = Vec::new();
    for t in board.tiles.iter().filter(|t| !is_singleton_utility_pair_key(&t.pair_key) && (t.state == "hidden" || t.state == "flipped")) {
        if !keys.contains(&t.pair_key.as_str()) {
            keys.push(&t.pair_key);
        }
    }
    keys.len()
}

fn face_down_pair(cards: &[&Tile]) -> bool {
    cards.len() == 2 && cards.iter().all(|t| t.state == "hidden" && !t.rest.get("sealed").is_some_and(js_truthy))
}

fn trait_of(tile: &Tile) -> Option<&str> {
    tile.rest.get("tileTraitKind").and_then(Value::as_str)
}

fn charge_block(run: &RunState, charges: &str) -> bool {
    run.run_rules_version < TRAIT_CHARGES_FROM
        || run.nni(charges) < 1.0
        || run.status != "playing"
        || run.board.as_ref().map_or(true, |b| !b.flipped_tile_ids.is_empty())
}

/// `sweepBlocked(...) !== null`.
pub fn sweep_blocked(run: &RunState, trait_kind: &str) -> bool {
    if charge_block(run, "sweepCharges") {
        return true;
    }
    let board = run.board.as_ref().unwrap();
    pairs_left(board) <= 1 || sweepable_pairs(board, trait_kind).is_empty()
}

fn sweepable_pairs(board: &Board, trait_kind: &str) -> Vec<String> {
    pairs_on_board(board)
        .into_iter()
        .filter(|(_, cards)| face_down_pair(cards) && cards.iter().all(|c| trait_of(c) == Some(trait_kind)))
        .map(|(k, _)| k)
        .collect()
}

/// `sweepTargetPair`: the pair a Sweep of this trait would take.
pub fn sweep_target_pair(run: &RunState, trait_kind: &str) -> Option<String> {
    if sweep_blocked(run, trait_kind) {
        return None;
    }
    let board = run.board.as_ref()?;
    let pairs = sweepable_pairs(board, trait_kind);
    let seen = string_array(run.get("sightedTileIds"));
    let unseen: Vec<String> = pairs.iter().filter(|k| !board.tiles.iter().any(|t| t.pair_key == **k && seen.contains(&t.id))).cloned().collect();
    let from = if unseen.is_empty() { pairs } else { unseen };
    let num = crate::jsmath::num_to_string;
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "sweep:{}:{}:{}:{}",
        num(run.run_seed.floor()),
        num(board.level),
        num(run.nni("sweepsThisFloor")),
        trait_kind
    )));
    from.get(pick_rng_index(&mut rng, from.len())).cloned()
}

/// `applySweep`: the run unchanged when the sweep cannot go.
pub fn apply_sweep(run: &RunState, trait_kind: &str) -> Step {
    let Some(pair_key) = sweep_target_pair(run, trait_kind) else { return Ok(run.clone()) };
    let board = run.board.as_ref().unwrap();
    let cells: Vec<f64> = board.tiles.iter().enumerate().filter(|(_, t)| t.pair_key == pair_key).map(|(i, _)| i as f64).collect();
    let ids: Vec<String> = board.tiles.iter().filter(|t| t.pair_key == pair_key).map(|t| t.id.clone()).collect();
    let mut next = run.clone();
    next.set("sweepCharges", json!((run.nni("sweepCharges") - 1.0).max(0.0)));
    next.set("sweepsThisFloor", json!(run.nni("sweepsThisFloor") + 1.0));
    // A lock on a card that has left points at nothing: it goes with the pair.
    if run.sticky_block_index.is_some_and(|index| cells.contains(&index)) {
        next.sticky_block_index = None;
    }
    next.set("lanternLitTileIds", json!(string_array(run.get("lanternLitTileIds")).into_iter().filter(|id| !ids.contains(id)).collect::<Vec<_>>()));
    next.peek_revealed_tile_ids = run.peek_revealed_tile_ids.iter().filter(|id| !ids.contains(id)).cloned().collect();
    crate::powers::take_pair_off_board(&next, &pair_key)
}

/// `inscribeBlocked(...) !== null`.
pub fn inscribe_blocked(run: &RunState, tile_id: &str, trait_kind: &str) -> bool {
    if charge_block(run, "inscribeCharges") || !INSCRIBE_TRAITS.contains(&trait_kind) {
        return true;
    }
    let board = run.board.as_ref().unwrap();
    let Some(tile) = board.tile(tile_id) else { return true };
    if is_singleton_utility_pair_key(&tile.pair_key) {
        return true;
    }
    let pairs = pairs_on_board(board);
    let cards = pairs.iter().find(|(k, _)| *k == tile.pair_key).map(|(_, c)| c.clone()).unwrap_or_default();
    if !face_down_pair(&cards) || cards.iter().any(|c| c.rest.get("tileTraitKind").is_some_and(|v| !v.is_null())) {
        return true;
    }
    let seen = string_array(run.get("sightedTileIds"));
    !cards.iter().all(|c| seen.contains(&c.id))
}

/// `applyInscribe`: the run unchanged when the inscription cannot go.
pub fn apply_inscribe(run: &RunState, tile_id: &str, trait_kind: &str) -> RunState {
    if inscribe_blocked(run, tile_id, trait_kind) {
        return run.clone();
    }
    let mut next = run.clone();
    next.set("inscribeCharges", json!((run.nni("inscribeCharges") - 1.0).max(0.0)));
    next.set("inscriptionsThisFloor", json!(run.nni("inscriptionsThisFloor") + 1.0));
    next.set("powersUsedThisRun", json!(true));
    let board = next.board.as_mut().unwrap();
    let pair_key = board.tile(tile_id).unwrap().pair_key.clone();
    for tile in board.tiles.iter_mut().filter(|t| t.pair_key == pair_key) {
        tile.rest.insert("tileTraitKind".into(), json!(trait_kind));
        tile.rest.insert("inscribed".into(), json!(true));
    }
    next
}
