//! `board-power-actions.ts`: the peek, the bomb and the board shuffle.

use serde_json::Value;

use crate::flip::WILD_PAIR_KEY;
use crate::rng::{derive_shuffle_rng_seed, mulberry, pick_rng_index, shuffle_with_rng};
use crate::state::{nni, nni_value, string_array, RunState, Tile};
use crate::study::normalize_recall_focus;
use crate::{unsupported, Step};

const SHUFFLE_SCORE_TAX_FACTOR: f64 = 0.94;
const FORGOTTEN_TILE_LEDGER_LIMIT: usize = 16;
const TRAIT_CHARGES_FROM: u32 = 115;

/// `rememberForgottenTiles`.
pub fn remember_forgotten_tiles(forgotten: &[String], tile_ids: &[String]) -> Vec<String> {
    let mut ordered = forgotten.to_vec();
    for id in tile_ids {
        if !ordered.contains(id) {
            ordered.push(id.clone());
        }
    }
    let skip = ordered.len().saturating_sub(FORGOTTEN_TILE_LEDGER_LIMIT);
    ordered.split_off(skip)
}

fn forgotten(run: &RunState) -> Vec<String> {
    string_array(run.get("forgottenTileIdsThisFloor"))
}

/// `decreaseRecallFocus` (by one).
pub fn decrease_recall_focus(run: &RunState) -> f64 {
    normalize_recall_focus(run.recall_focus - 1.0)
}

/// `decrementRunCounter`.
fn decrement(value: f64) -> f64 {
    (nni(value) - 1.0).max(0.0)
}

fn record_sighting(run: &mut RunState, tile_id: &str) {
    if run.rules() < TRAIT_CHARGES_FROM {
        return;
    }
    let mut seen = string_array(run.get("sightedTileIds"));
    if !seen.iter().any(|id| id == tile_id) {
        seen.push(tile_id.to_string());
        run.set("sightedTileIds", seen.into());
    }
}

fn has_clear_flip_state(run: &RunState) -> bool {
    run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.is_empty())
}

/// `applyPeek`.
pub fn apply_peek(run: &RunState, tile_id: &str) -> Step {
    let Some(board) = run.board.as_ref() else { return Ok(run.clone()) };
    let revealed = &run.peek_revealed_tile_ids;
    // `canPeekAtBoard`.
    let can_peek = run.status == "playing"
        && has_clear_flip_state(run)
        && run.nni("peekCharges") > 0.0
        && board.tiles.iter().any(|t| t.state == "hidden" && !revealed.contains(&t.id));
    if !can_peek {
        return Ok(run.clone());
    }
    let Some(tile) = board.tile(tile_id) else { return Ok(run.clone()) };
    if tile.state != "hidden" || revealed.iter().any(|id| id == tile_id) {
        return Ok(run.clone());
    }
    if run.has_relic("jewelers_loupe") {
        unsupported("relic_pool.on_peek.jewelers_loupe")?;
    }
    let mut next = run.clone();
    next.set("peekCharges", decrement(run.nni("peekCharges")).into());
    next.set("powersUsedThisRun", true.into());
    next.recall_focus = decrease_recall_focus(run);
    next.set("forgottenTileIdsThisFloor", remember_forgotten_tiles(&forgotten(run), &[tile_id.to_string()]).into());
    next.peek_revealed_tile_ids.push(tile_id.to_string());
    record_sighting(&mut next, tile_id);
    Ok(next)
}

/// `held` (`realm-hold-policy.ts`): `(tile.frost ?? 0) > 0 || tile.vined === true`.
fn tile_held(tile: &Tile) -> bool {
    tile.rest.get("frost").and_then(Value::as_f64).is_some_and(|f| f > 0.0) || tile.rest.get("vined") == Some(&Value::Bool(true))
}

/// `boardHasTurnablePair` (`realm-weather-rules.ts`).
fn board_has_turnable_pair(tiles: &[Tile]) -> bool {
    let blocked = |t: &Tile| nni_value(t.rest.get("frost")) > 0.0 || t.rest.get("vined") == Some(&Value::Bool(true));
    let open: Vec<&Tile> = tiles.iter().filter(|t| t.state == "hidden" && !blocked(t)).collect();
    if !tiles.iter().any(|t| t.state == "hidden") {
        return true;
    }
    if open.iter().any(|t| t.pair_key == WILD_PAIR_KEY) && open.len() >= 2 {
        return true;
    }
    let mut seen: Vec<&str> = Vec::new();
    for tile in open {
        if tile.pair_key == WILD_PAIR_KEY {
            continue;
        }
        if seen.contains(&tile.pair_key.as_str()) {
            return true;
        }
        seen.push(&tile.pair_key);
    }
    false
}

/// `releaseRealmHoldsIfStuck` with no held cohort on the board (the only case ported: `reconcileRealmHolds` is then a no-op).
fn release_realm_holds_if_stuck(tiles: &mut [Tile]) -> Result<(), String> {
    if tiles.iter().any(|t| t.state == "hidden" && tile_held(t)) {
        return unsupported("realm.holds");
    }
    if board_has_turnable_pair(tiles) {
        return Ok(());
    }
    for tile in tiles.iter_mut() {
        if tile.state == "hidden" && (tile.has("frost") || tile.has("vined")) {
            tile.rest.shift_remove("frost");
            tile.rest.shift_remove("vined");
            tile.rest.shift_remove("bloom");
        }
    }
    Ok(())
}

/// `promoteRunBeneath`, where nothing waits beneath (the only case ported).
fn promote_run_beneath(run: &RunState) -> Result<(), String> {
    let waiting = run
        .board
        .as_ref()
        .and_then(|b| b.rest.get("beneath"))
        .and_then(Value::as_array)
        .is_some_and(|under| under.iter().any(crate::state::js_truthy));
    if waiting {
        return unsupported("board.layers");
    }
    Ok(())
}

/// `bombTargetTileId`.
fn bomb_target_tile_id(run: &RunState) -> Option<String> {
    let board = run.board.as_ref()?;
    if run.status != "playing" || run.nni("bombCharges") < 1.0 || board.flipped_tile_ids.len() != 1 {
        return None;
    }
    let tile = board.tile(&board.flipped_tile_ids[0])?;
    if tile.state != "flipped" {
        return None;
    }
    let partner = board.tiles.iter().find(|t| t.pair_key == tile.pair_key && t.id != tile.id)?;
    if partner.state != "hidden" {
        return None;
    }
    let mut left: Vec<&str> = Vec::new();
    for t in &board.tiles {
        if t.pair_key != WILD_PAIR_KEY && (t.state == "hidden" || t.state == "flipped") && !left.contains(&t.pair_key.as_str()) {
            left.push(&t.pair_key);
        }
    }
    (left.len() > 1).then(|| tile.id.clone())
}

/// `applyBomb`.
pub fn apply_bomb(run: &RunState, tile_id: &str) -> Step {
    if bomb_target_tile_id(run).as_deref() != Some(tile_id) || run.board.is_none() {
        return Ok(run.clone());
    }
    let pair_key = run.board.as_ref().unwrap().tile(tile_id).unwrap().pair_key.clone();
    let mut next = run.clone();
    next.set("bombCharges", decrement(run.nni("bombCharges")).into());
    take_pair_off_board(&next, &pair_key)
}

/// `takePairOffBoard`.
pub fn take_pair_off_board(run: &RunState, pair_key: &str) -> Step {
    let Some(board) = run.board.as_ref() else { return Ok(run.clone()) };
    let pair_ids: Vec<String> = board.tiles.iter().filter(|t| t.pair_key == pair_key).map(|t| t.id.clone()).collect();
    let mut next = run.clone();
    let board = next.board.as_mut().unwrap();
    for tile in board.tiles.iter_mut() {
        if pair_ids.contains(&tile.id) {
            tile.state = "removed".into();
            tile.rest.shift_remove("findableKind");
            tile.rest.shift_remove("turncoat");
            tile.rest.shift_remove("hourglass");
        }
    }
    release_realm_holds_if_stuck(&mut board.tiles)?;
    board.flipped_tile_ids.clear();
    board.matched_pairs = nni(board.matched_pairs) + 1.0;
    next.set("powersUsedThisRun", true.into());
    let pinned: Vec<String> = string_array(next.get("pinnedTileIds")).into_iter().filter(|id| !pair_ids.contains(id)).collect();
    next.set("pinnedTileIds", pinned.into());
    promote_run_beneath(&next)?;
    Ok(next)
}

/// `countFullyHiddenPairs`.
fn count_fully_hidden_pairs(tiles: &[Tile]) -> usize {
    let mut counts: Vec<(&str, usize)> = Vec::new();
    for tile in tiles.iter().filter(|t| t.state == "hidden") {
        match counts.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some((_, n)) => *n += 1,
            None => counts.push((&tile.pair_key, 1)),
        }
    }
    counts.iter().filter(|(_, n)| *n >= 2).count()
}

/// `shufflePowerTiles`.
fn shuffle_power_tiles(tiles: &[Tile], rng: &mut impl FnMut() -> f64, rules: u32) -> Vec<Tile> {
    let mut shuffled = shuffle_with_rng(rng, tiles);
    if rules >= 50 && shuffled.iter().zip(tiles).all(|(a, b)| a.pair_key == b.pair_key) {
        let first = pick_rng_index(rng, shuffled.len());
        let different: Vec<usize> =
            (0..shuffled.len()).filter(|&i| shuffled[i].pair_key != shuffled[first].pair_key).collect();
        if !different.is_empty() {
            let second = different[pick_rng_index(rng, different.len())];
            shuffled.swap(first, second);
        }
    }
    shuffled
}

/// `applyShuffle`: `shuffleRunBoard`, then `promoteRunBeneath`.
pub fn apply_shuffle(run: &RunState) -> Step {
    let Some(board) = run.board.as_ref() else { return Ok(run.clone()) };
    let no_shuffle = run
        .get("activeContract")
        .and_then(|c| c.get("noShuffle"))
        .is_some_and(crate::state::js_truthy);
    let weaker = run.get("weakerShuffleMode").and_then(Value::as_str).unwrap_or("");
    if run.rules() >= 50 && weaker == "rows_only" {
        unsupported("shuffle.rows_only")?;
    }
    // `canShuffleBoard`.
    let can = run.status == "playing"
        && has_clear_flip_state(run)
        && !no_shuffle
        && run.nni("shuffleCharges") > 0.0
        && count_fully_hidden_pairs(&board.tiles) >= 2;
    if !can {
        return Ok(run.clone());
    }
    let hidden: Vec<(usize, Tile)> =
        board.tiles.iter().enumerate().filter(|(_, t)| t.state == "hidden").map(|(i, t)| (i, t.clone())).collect();
    let nonce = run.nni("shuffleNonce");
    let mut rng = mulberry(derive_shuffle_rng_seed(run.run_seed as u32, board.level as u32, nonce as u32, run.rules()));
    let hidden_tiles: Vec<Tile> = hidden.iter().map(|(_, t)| t.clone()).collect();
    let shuffled = shuffle_power_tiles(&hidden_tiles, &mut rng, run.rules());
    let mut next = run.clone();
    {
        let tiles = &mut next.board.as_mut().unwrap().tiles;
        for (slot, (index, _)) in hidden.iter().enumerate() {
            tiles[*index] = shuffled[slot].clone();
        }
    }
    let mut multiplier = run.get("matchScoreMultiplier").and_then(Value::as_f64).unwrap_or(0.0);
    if run.get("shuffleScoreTaxActive") == Some(&Value::Bool(true)) {
        multiplier *= SHUFFLE_SCORE_TAX_FACTOR;
    }
    let ids: Vec<String> = hidden.iter().map(|(_, t)| t.id.clone()).collect();
    next.set("powersUsedThisRun", true.into());
    next.set("shuffleUsedThisFloor", true.into());
    next.set("shuffleCharges", decrement(run.nni("shuffleCharges")).into());
    next.set("shuffleNonce", (nonce + 1.0).into());
    next.set("matchScoreMultiplier", multiplier.into());
    next.set("pinnedTileIds", Value::Array(vec![]));
    next.recall_focus = 0.0;
    next.set("forgottenTileIdsThisFloor", remember_forgotten_tiles(&forgotten(run), &ids).into());
    if let Some(stats) = next.stats.as_object_mut() {
        let used = nni_value(stats.get("shufflesUsed")) + 1.0;
        stats.insert("shufflesUsed".into(), used.into());
    }
    promote_run_beneath(&next)?;
    Ok(next)
}
