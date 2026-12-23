//! `board-power-actions.ts`: the peek, the bomb and the board shuffle.

use serde_json::Value;

use crate::flip::WILD_PAIR_KEY;
use crate::rng::{derive_shuffle_rng_seed, mulberry, pick_rng_index, shuffle_with_rng};
use crate::state::{nni, nni_value, string_array, RunState, Tile};
use crate::study::normalize_recall_focus;
use crate::Step;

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
    let mut next = run.clone();
    next.set("peekCharges", decrement(run.nni("peekCharges")).into());
    next.set("powersUsedThisRun", true.into());
    next.recall_focus = decrease_recall_focus(run);
    next.set("forgottenTileIdsThisFloor", remember_forgotten_tiles(&forgotten(run), &[tile_id.to_string()]).into());
    next.peek_revealed_tile_ids.push(tile_id.to_string());
    record_sighting(&mut next, tile_id);
    crate::relic_pool::on_pool_peek(run, &mut next, tile_id);
    Ok(next)
}

/// `bombTargetTileId`.
pub(crate) fn bomb_target_tile_id(run: &RunState) -> Option<String> {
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
    let mut dirty = vec![false; board.tiles.len()];
    crate::realm_weather_rules::release_realm_holds_if_stuck(&mut board.tiles, &mut dirty);
    board.flipped_tile_ids.clear();
    board.matched_pairs = nni(board.matched_pairs) + 1.0;
    next.set("powersUsedThisRun", true.into());
    let pinned: Vec<String> = string_array(next.get("pinnedTileIds")).into_iter().filter(|id| !pair_ids.contains(id)).collect();
    next.set("pinnedTileIds", pinned.into());
    Ok(crate::resolve::promote_run_beneath(next)?)
}

/// `countFullyHiddenPairs`.
pub(crate) fn count_fully_hidden_pairs(tiles: &[Tile]) -> usize {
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
    let by_row = weaker == "rows_only";
    // `canShuffleBoard`.
    let can = run.status == "playing"
        && has_clear_flip_state(run)
        && !no_shuffle
        && run.nni("shuffleCharges") > 0.0
        && count_fully_hidden_pairs(&board.tiles) >= 2
        && (run.rules() < 50 || !by_row || has_useful_shuffle_row(board));
    if !can {
        return Ok(run.clone());
    }
    let hidden: Vec<(usize, Tile)> =
        board.tiles.iter().enumerate().filter(|(_, t)| t.state == "hidden").map(|(i, t)| (i, t.clone())).collect();
    let nonce = run.nni("shuffleNonce");
    let mut rng = mulberry(derive_shuffle_rng_seed(run.run_seed as u32, board.level as u32, nonce as u32, run.rules()));
    // Each row among itself, or the whole board at once; the rows draw from one stream, top to bottom.
    let cols = if by_row { crate::common::board_columns(board) as usize } else { usize::MAX };
    let shuffled: Vec<Tile> = hidden
        .chunk_by(|a, b| a.0 / cols == b.0 / cols)
        .flat_map(|row| shuffle_power_tiles(&row.iter().map(|(_, t)| t.clone()).collect::<Vec<_>>(), &mut rng, run.rules()))
        .collect();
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
    Ok(crate::resolve::promote_run_beneath(next)?)
}

/// `MAX_PINNED_TILES` (`contracts.ts`), what `maxPinnedTilesForRun` returns for every run.
pub const MAX_PINNED_TILES: usize = 3;

/// `togglePinnedTile` (`board-power-state.ts`): a face-down card pinned, or unpinned if it was; a new pin counts toward
/// the contract's cap for the run.
pub fn toggle_pinned_tile(run: &RunState, tile_id: &str) -> Step {
    let Some(board) = run.board.as_ref().filter(|_| run.status == "playing") else { return Ok(run.clone()) };
    if !board.tiles.iter().any(|t| t.id == tile_id && t.state == "hidden") {
        return Ok(run.clone());
    }
    let current = string_array(run.get("pinnedTileIds"));
    let mut next = run.clone();
    if current.iter().any(|id| id == tile_id) {
        let kept: Vec<String> = current.into_iter().filter(|id| id != tile_id).collect();
        next.set("pinnedTileIds", kept.into());
        return Ok(next);
    }
    if current.len() >= MAX_PINNED_TILES {
        return Ok(run.clone());
    }
    let placed = nni_value(run.get("pinsPlacedCountThisRun"));
    if let Some(cap) = run.get("activeContract").and_then(|c| c.get("maxPinsTotalRun")).filter(|c| !c.is_null()) {
        if placed >= nni_value(Some(cap)) {
            return Ok(run.clone());
        }
    }
    let mut pinned = current;
    pinned.push(tile_id.to_string());
    next.set("pinnedTileIds", pinned.into());
    next.set("pinsPlacedCountThisRun", serde_json::json!(placed + 1.0));
    Ok(next)
}

/// `cancelResolvingWithUndo`: the turn's face-up cards turn back with no miss; the hall's `undo` step.
pub fn cancel_resolving_with_undo(run: &RunState) -> RunState {
    let undo = nni(run.undo_uses_this_floor);
    let Some(board) = run.board.as_ref() else { return run.clone() };
    if run.status != "resolving" || undo < 1.0 {
        return run.clone();
    }
    let ids = board.flipped_tile_ids.clone();
    let mut next = run.clone();
    let next_board = next.board.as_mut().unwrap();
    next_board.flipped_tile_ids = Vec::new();
    for tile in next_board.tiles.iter_mut().filter(|t| ids.contains(&t.id)) {
        crate::match_claim_rules::hide_tile_after_turn(tile);
    }
    next.status = "playing".into();
    next.undo_uses_this_floor = decrement(undo);
    next.set("powersUsedThisRun", true.into());
    next.recall_focus = decrease_recall_focus(run);
    next.set("forgottenTileIdsThisFloor", remember_forgotten_tiles(&forgotten(run), &ids).into());
    next.timer_state = crate::common::clear_resolve_state(run);
    next
}

const METEOR_ROOMED_FROM: f64 = 88.0;

fn living(state: &str) -> bool {
    state == "hidden" || state == "flipped"
}

/// `canAimMeteor`.
pub fn can_aim_meteor(run: &RunState) -> bool {
    run.status == "playing"
        && run.nni("meteorCharges") > 0.0
        && run.board.as_ref().is_some_and(|b| {
            b.flipped_tile_ids.len() <= 1 && b.tiles.iter().any(|t| living(&t.state) && !crate::tile_identity::is_singleton_utility_pair_key(&t.pair_key))
        })
}

/// `callMeteor`: every pair with a card inside the blast leaves the board; the run unchanged when it hits nothing.
pub fn call_meteor(run: &RunState, tile_id: &str) -> Step {
    if !can_aim_meteor(run) {
        return Ok(run.clone());
    }
    let board = run.board.as_ref().unwrap();
    let utility = crate::tile_identity::is_singleton_utility_pair_key;
    let Some(cell) = board.tiles.iter().position(|t| t.id == tile_id && living(&t.state) && !utility(&t.pair_key)) else { return Ok(run.clone()) };
    let columns = crate::common::board_columns(board);
    let col = |i: usize| (i as f64) % columns;
    let row = |i: usize| ((i as f64) / columns).floor();
    let pair_count = board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(0.0);
    let radius = 1.6f64.max((pair_count / 24.0).sqrt() * 1.6);
    let walled = run.run_rules_version >= METEOR_ROOMED_FROM && board.rest.get("fold").is_some_and(|v| !v.is_null());
    let room = crate::board_fold_rules::fold_room_of(board, cell);
    let mut pairs: Vec<String> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if living(&tile.state)
            && !utility(&tile.pair_key)
            && (!walled || crate::board_fold_rules::fold_room_of(board, index) == room)
            && (col(index) - col(cell)).hypot(row(index) - row(cell)) <= radius
            && !pairs.contains(&tile.pair_key)
        {
            pairs.push(tile.pair_key.clone());
        }
    }
    if pairs.is_empty() {
        return Ok(run.clone());
    }
    let key = board.rest.get("meteorImpact").and_then(|m| m.get("key")).and_then(Value::as_f64).unwrap_or(0.0) + 1.0;
    let mut cards = 0.0;
    let mut next = run.clone();
    let next_board = next.board.as_mut().unwrap();
    for tile in next_board.tiles.iter_mut().filter(|t| living(&t.state)) {
        if !pairs.contains(&tile.pair_key) {
            if tile.state == "flipped" {
                tile.state = "hidden".into();
            }
            continue;
        }
        cards += 1.0;
        tile.state = "removed".into();
        tile.rest.shift_remove("findableKind");
        tile.rest.insert("meteorStruck".into(), serde_json::json!(key));
    }
    let mut dirty = vec![false; next_board.tiles.len()];
    crate::realm_weather_rules::release_realm_holds_if_stuck(&mut next_board.tiles, &mut dirty);
    next_board.flipped_tile_ids = Vec::new();
    next_board.matched_pairs += pairs.len() as f64;
    next_board.rest.insert("meteorImpact".into(), serde_json::json!({ "key": key, "cell": cell, "radius": radius, "cards": cards }));
    next.set("meteorCharges", serde_json::json!(run.nni("meteorCharges") - 1.0));
    next.set("meteorArmed", false.into());
    next.set("powersUsedThisRun", true.into());
    let struck: Vec<String> = board.tiles.iter().filter(|t| pairs.contains(&t.pair_key)).map(|t| t.id.clone()).collect();
    let pinned: Vec<String> = string_array(run.get("pinnedTileIds")).into_iter().filter(|id| !struck.contains(id)).collect();
    next.set("pinnedTileIds", pinned.into());
    let risen = crate::resolve::promote_run_beneath(next)?;
    let risen_board = risen.board.clone().unwrap();
    if risen_board.matched_pairs >= pair_count {
        return Ok(crate::floor_clear_transition::finalize_level(&risen, &risen_board)?);
    }
    Ok(risen)
}

fn no_shuffle_contract(run: &RunState) -> bool {
    run.get("activeContract").and_then(|c| c.get("noShuffle")).is_some_and(crate::state::js_truthy)
}

/// `hasUsefulShuffleRow`: a row with face-down cards of more than one pair.
fn has_useful_shuffle_row(board: &crate::state::Board) -> bool {
    let cols = crate::common::board_columns(board) as usize;
    let rows = board.tiles.len().div_ceil(cols.max(1));
    (0..rows).any(|row| {
        let mut keys: Vec<&str> = Vec::new();
        for (i, t) in board.tiles.iter().enumerate() {
            if t.state == "hidden" && i / cols == row && !keys.contains(&t.pair_key.as_str()) {
                keys.push(&t.pair_key);
            }
        }
        keys.len() > 1
    })
}

/// `canRegionShuffleRow`.
fn can_region_shuffle_row(run: &RunState, row: usize) -> bool {
    let Some(board) = run.board.as_ref() else { return false };
    let can = run.status == "playing"
        && has_clear_flip_state(run)
        && !no_shuffle_contract(run)
        && run.nni("regionShuffleCharges") > 0.0
        && count_fully_hidden_pairs(&board.tiles) >= 1
        && (run.rules() < 50 || has_useful_shuffle_row(board));
    if !can {
        return false;
    }
    let cols = crate::common::board_columns(board) as usize;
    let mut hidden = 0;
    let mut keys: Vec<&str> = Vec::new();
    for (i, t) in board.tiles.iter().enumerate() {
        if t.state == "hidden" && i / cols == row {
            hidden += 1;
            if !keys.contains(&t.pair_key.as_str()) {
                keys.push(&t.pair_key);
            }
        }
    }
    hidden >= 2 && (run.rules() < 50 || keys.len() > 1)
}

/// What a row shuffle and a swap both write: a charge spent, the pins and focus gone, the cards moved forgotten.
fn spent_region_charge(run: &RunState, next: &mut RunState, nonce: f64, moved: &[String]) {
    next.set("powersUsedThisRun", true.into());
    next.set("shuffleUsedThisFloor", true.into());
    next.set("shuffleNonce", (nonce + 1.0).into());
    next.set("regionShuffleCharges", (run.nni("regionShuffleCharges") - 1.0).into());
    next.set("pinnedTileIds", Value::Array(vec![]));
    next.recall_focus = 0.0;
    next.set("forgottenTileIdsThisFloor", remember_forgotten_tiles(&forgotten(run), moved).into());
    if let Some(stats) = next.stats.as_object_mut() {
        let used = nni_value(stats.get("shufflesUsed")) + 1.0;
        stats.insert("shufflesUsed".into(), used.into());
    }
}

/// `applyRegionShuffle`: one row's face-down cards shuffled among themselves; the run unchanged when it cannot.
pub fn apply_region_shuffle(run: &RunState, row: usize) -> Step {
    if !can_region_shuffle_row(run, row) {
        return Ok(run.clone());
    }
    let board = run.board.as_ref().unwrap();
    let cols = crate::common::board_columns(board) as usize;
    let hidden: Vec<(usize, Tile)> = board.tiles.iter().enumerate().filter(|(i, t)| t.state == "hidden" && i / cols == row).map(|(i, t)| (i, t.clone())).collect();
    let nonce = run.nni("shuffleNonce");
    let mut rng = mulberry(derive_shuffle_rng_seed(run.run_seed as u32, board.level as u32, nonce as u32, run.rules()));
    let chunk: Vec<Tile> = hidden.iter().map(|(_, t)| t.clone()).collect();
    let shuffled = shuffle_power_tiles(&chunk, &mut rng, run.rules());
    let mut next = run.clone();
    {
        let tiles = &mut next.board.as_mut().unwrap().tiles;
        for (slot, (index, _)) in hidden.iter().enumerate() {
            tiles[*index] = shuffled[slot].clone();
        }
    }
    let ids: Vec<String> = hidden.iter().map(|(_, t)| t.id.clone()).collect();
    spent_region_charge(run, &mut next, nonce, &ids);
    Ok(crate::resolve::promote_run_beneath(next)?)
}

/// `applyTileSwap`: two face-down cards trade cells; the run unchanged when they cannot.
pub fn apply_tile_swap(run: &RunState, a: &str, b: &str) -> Step {
    let Some(board) = run.board.as_ref() else { return Ok(run.clone()) };
    if run.status != "playing" || !has_clear_flip_state(run) || no_shuffle_contract(run) || a == b || run.nni("regionShuffleCharges") <= 0.0 {
        return Ok(run.clone());
    }
    let (Some(i), Some(j)) = (board.tiles.iter().position(|t| t.id == a), board.tiles.iter().position(|t| t.id == b)) else { return Ok(run.clone()) };
    if board.tiles[i].state != "hidden" || board.tiles[j].state != "hidden" {
        return Ok(run.clone());
    }
    let mut next = run.clone();
    next.board.as_mut().unwrap().tiles.swap(i, j);
    let nonce = run.nni("shuffleNonce");
    spent_region_charge(run, &mut next, nonce, &[a.to_string(), b.to_string()]);
    Ok(crate::resolve::promote_run_beneath(next)?)
}

/// `applyFlashPair` (practice and Wild-menu runs): one face-down pair shown until the next flip.
pub fn apply_flash_pair(run: &RunState) -> RunState {
    let charges = run.nni("flashPairCharges");
    let Some(board) = run.board.as_ref() else { return run.clone() };
    let practice = run.get("practiceMode").is_some_and(crate::state::js_truthy) || run.get("wildMenuRun").is_some_and(crate::state::js_truthy);
    if run.status != "playing" || charges < 1.0 || !practice || !has_clear_flip_state(run) {
        return run.clone();
    }
    let mut by_key: Vec<(String, Vec<String>)> = Vec::new();
    for t in board.tiles.iter().filter(|t| t.state == "hidden") {
        match by_key.iter_mut().find(|(k, _)| *k == t.pair_key) {
            Some((_, ids)) => ids.push(t.id.clone()),
            None => by_key.push((t.pair_key.clone(), vec![t.id.clone()])),
        }
    }
    let complete: Vec<Vec<String>> = by_key.into_iter().map(|(_, ids)| ids).filter(|ids| ids.len() >= 2).collect();
    if complete.is_empty() {
        return run.clone();
    }
    let nonce = run.nni("shuffleNonce");
    let num = crate::jsmath::num_to_string;
    let mut rng = mulberry(crate::rng::hash_string_to_seed(&format!("flashPair:{}:{}:{}:{}", num(run.run_rules_version), num(run.run_seed), num(board.level), num(nonce))));
    let picked = &complete[pick_rng_index(&mut rng, complete.len())];
    let mut next = run.clone();
    next.set("flashPairCharges", decrement(charges).into());
    next.set("powersUsedThisRun", true.into());
    next.set("shuffleNonce", (nonce + 1.0).into());
    next.flash_pair_revealed_tile_ids = picked[..2].to_vec();
    next
}

/// `greetFloorCurio` (`floor-curio-greeting-rules.ts`): once a floor, the resident hands over what it has (peeks,
/// shuffles, undos), if anything; the run unchanged when there is no one to greet.
pub fn greet_floor_curio(run: &RunState) -> RunState {
    let curio = run.get("floorCurioId").and_then(Value::as_str).unwrap_or("");
    let (peeks, shuffles, undos) = match curio {
        "lost_sock" | "hoarding_rat" | "off_duty_guard" => (0.0, 0.0, 0.0),
        "nervous_torchbearer" => (1.0, 0.0, 0.0),
        "gossiping_skull" => (0.0, 0.0, 1.0),
        "sticky_toffee" => (0.0, 1.0, 0.0),
        _ => return run.clone(),
    };
    if run.status != "playing" || run.get("floorCurioGreeted") == Some(&Value::Bool(true)) {
        return run.clone();
    }
    let mut next = run.clone();
    next.set("floorCurioGreeted", true.into());
    next.set("peekCharges", (run.nni("peekCharges") + peeks).into());
    next.set("shuffleCharges", (run.nni("shuffleCharges") + shuffles).into());
    next.undo_uses_this_floor = nni(run.undo_uses_this_floor) + undos;
    next
}
