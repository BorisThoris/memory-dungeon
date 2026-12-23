//! `zone-rules.ts`: igniting the Zone (`igniteZone`), its flips (`zoneFlipTile`) and its resolve (`resolveZone`).

use serde_json::{json, Value};

use crate::session_stats_rules::normalize_session_stats;
use crate::state::{nni, string_array, RunState};
use crate::tile_identity::is_singleton_utility_pair_key;

const ZONE_PAIRS_AT_INFERNO: f64 = 3.0;
const ZONE_PAIRS_AT_LEGENDARY: f64 = 4.0;
const ZONE_PAIRS_CAP: f64 = 6.0;
const HEAT_INFERNO_FROM: f64 = 16.0;
const HEAT_LEGENDARY_FROM: f64 = 25.0;
const COMBO_ASCENSION_SPAN: f64 = 25.0;

/// `zonePairsForCombo`: none below Inferno, three at it, four at Legendary and one more each ascension, to six.
fn zone_pairs_for_combo(combo: f64) -> f64 {
    let links = nni(combo);
    if links < HEAT_INFERNO_FROM {
        return 0.0;
    }
    if links < HEAT_LEGENDARY_FROM {
        return ZONE_PAIRS_AT_INFERNO;
    }
    let ascension = ((links - HEAT_LEGENDARY_FROM) / COMBO_ASCENSION_SPAN).floor() + 1.0;
    ZONE_PAIRS_CAP.min(ZONE_PAIRS_AT_LEGENDARY + (ascension - 1.0).max(0.0))
}

fn is_zone_active(run: &RunState) -> bool {
    run.get("zone").is_some_and(|z| !z.is_null() && crate::state::nni_value(z.get("pairs")) > 0.0)
}

/// `hiddenPairCount`: whole face-down pairs, a Triples three not counted.
fn hidden_pair_count(run: &RunState) -> f64 {
    let Some(board) = run.board.as_ref() else { return 0.0 };
    let triples = string_array(board.rest.get("tripleKeys"));
    let mut halves: Vec<(&str, u32)> = Vec::new();
    for tile in board.tiles.iter().filter(|t| t.state == "hidden" && !is_singleton_utility_pair_key(&t.pair_key)) {
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1 += 1,
            None => halves.push((&tile.pair_key, 1)),
        }
    }
    halves.iter().filter(|(k, n)| *n == 2 && !triples.iter().any(|t| t == k)).count() as f64
}

/// `zonePairsAvailable`.
pub fn zone_pairs_available(run: &RunState) -> f64 {
    let Some(board) = run.board.as_ref() else { return 0.0 };
    if run.status != "playing" || is_zone_active(run) || !board.flipped_tile_ids.is_empty() {
        return 0.0;
    }
    let combo = crate::state::nni_value(run.stats.get("currentStreak"));
    let pairs = zone_pairs_for_combo(combo).min(hidden_pair_count(run));
    if pairs >= 2.0 { pairs } else { 0.0 }
}

/// `igniteZone`.
pub fn ignite_zone(before: &RunState) -> Result<RunState, String> {
    let pairs = zone_pairs_available(before);
    if pairs == 0.0 {
        return Ok(before.clone());
    }
    // Ignite ends the combo by choice, so under cash-in it banks the pot first (`combo-cash-in-rules.ts`).
    let mut run = if crate::combo_cash_in_rules::active(before) { crate::combo_cash_in_rules::bank_combo_pot(before) } else { before.clone() };
    let mut stats = normalize_session_stats(&run.stats);
    stats.insert("currentStreak".into(), json!(0.0));
    run.stats = Value::Object(stats);
    run.set("zone", json!({ "pairs": pairs }));
    run.set("zonesThisRun", json!(before.nni("zonesThisRun") + 1.0));
    run.set("lastZone", Value::Null);
    run.set("powersUsedThisRun", json!(true));
    run.set("chunkPairsThisChain", json!(0.0));
    run.set("skipMomentumThisChain", json!(0.0));
    run.set("comboLinksCarried", json!(0.0));
    Ok(run)
}

const ZONE_BONUS_PER_PAIR_SQUARED: f64 = 100.0;

/// `zoneFlipsLeft`.
fn zone_flips_left(run: &RunState) -> f64 {
    if !is_zone_active(run) {
        return 0.0;
    }
    let pairs = crate::state::nni_value(run.get("zone").and_then(|z| z.get("pairs")));
    let up = run.board.as_ref().map_or(0, |b| b.flipped_tile_ids.len()) as f64;
    (pairs * 2.0 - up).max(0.0)
}

fn is_tile_flip_blocked(tile: &crate::state::Tile) -> bool {
    tile.state == "hidden" && (crate::state::nni_value(tile.rest.get("frost")) > 0.0 || tile.rest.get("vined") == Some(&Value::Bool(true)))
}

/// `zoneFlipTile`: a card turned in the Zone stays up and nothing resolves; the last allowed card resolves the Zone.
pub fn zone_flip_tile(run: &RunState, tile_id: &str) -> Result<RunState, String> {
    if !is_zone_active(run) || run.status != "playing" || run.board.is_none() || zone_flips_left(run) == 0.0 {
        return Ok(run.clone());
    }
    let board = run.board.as_ref().unwrap();
    let Some(index) = board.tile_index(tile_id) else { return Ok(run.clone()) };
    let tile = &board.tiles[index];
    if tile.state != "hidden" || board.flipped_tile_ids.iter().any(|id| id == tile_id) {
        return Ok(run.clone());
    }
    if board.flipped_tile_ids.is_empty() && run.sticky_block_index == Some(index as f64) {
        return Ok(run.clone());
    }
    if is_tile_flip_blocked(tile) {
        return Ok(run.clone());
    }
    let mut next = run.clone();
    if tile.has("mask") {
        let dropped = next.nni("masksDroppedThisFloor") + 1.0;
        next.set("masksDroppedThisFloor", json!(dropped));
    }
    next.peek_revealed_tile_ids.clear();
    next.flash_pair_revealed_tile_ids.clear();
    next.set("lanternLitTileIds", json!([]));
    next.set("realmLitTileIds", json!([]));
    let board = next.board.as_mut().unwrap();
    let card = &mut board.tiles[index];
    card.rest.shift_remove("snowed");
    card.rest.shift_remove("mask");
    card.state = "flipped".into();
    board.flipped_tile_ids.push(tile_id.to_string());
    next.flip_history.push(tile_id.to_string());
    if zone_flips_left(&next) == 0.0 {
        return resolve_zone(&next);
    }
    Ok(next)
}

/// `playTurn`: one turn of the cards through the game's own flip and resolve, marked `zoneReplaying` while it plays;
/// a frozen or vined card it names is let go first (it was already in the player's hand).
fn play_turn(run: &RunState, ids: &[String]) -> Result<RunState, String> {
    let mut next = run.clone();
    next.set("zoneReplaying", json!(true));
    if let Some(board) = next.board.as_mut() {
        if board.tiles.iter().any(|t| ids.contains(&t.id) && is_tile_flip_blocked(t)) {
            for tile in board.tiles.iter_mut().filter(|t| ids.contains(&t.id)) {
                tile.rest.shift_remove("frost");
                tile.rest.shift_remove("vined");
            }
        }
    }
    for id in ids {
        next = crate::flip::flip_tile(&next, id).map_err(|crate::Refusal::Unsupported(f)| f)?;
    }
    let mut played = crate::resolve::resolve_board_turn(&next).map_err(|crate::Refusal::Unsupported(f)| f)?;
    played.rest.shift_remove("zoneReplaying");
    Ok(played)
}

/// `resolveZone`: the matches first, then the misses, then the bonus; whatever was face up goes down first.
pub fn resolve_zone(run: &RunState) -> Result<RunState, String> {
    if !is_zone_active(run) || run.board.is_none() {
        return Ok(run.clone());
    }
    let board = run.board.as_ref().unwrap();
    let pairs = crate::state::nni_value(run.get("zone").and_then(|z| z.get("pairs")));
    let up = board.flipped_tile_ids.clone();
    let triples = string_array(board.rest.get("tripleKeys"));
    let mut by_pair: Vec<(String, Vec<String>)> = Vec::new();
    for id in &up {
        if let Some(tile) = board.tile(id) {
            match by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
                Some(entry) => entry.1.push(id.clone()),
                None => by_pair.push((tile.pair_key.clone(), vec![id.clone()])),
            }
        }
    }
    let mut matches: Vec<Vec<String>> = Vec::new();
    let mut leftovers: Vec<String> = Vec::new();
    for (pair_key, ids) in by_pair {
        // A Triples floor's three (`match-rule-rules.ts`) is a match only with all three seen; on Sequences the replay
        // turns them one, two, three (`inSequenceOrder`, a stable sort by `seq`).
        let size = if triples.contains(&pair_key) { 3 } else { 2 };
        if ids.len() >= size {
            if size == 3 {
                let mut ordered: Vec<&String> = ids.iter().collect();
                ordered.sort_by(|a, b| {
                    let seq = |id: &String| board.tile(id).and_then(|t| t.rest.get("seq")).and_then(Value::as_f64).unwrap_or(0.0);
                    seq(a).partial_cmp(&seq(b)).unwrap_or(std::cmp::Ordering::Equal)
                });
                matches.push(ordered[..3].iter().map(|id| (*id).clone()).collect());
            } else {
                matches.push(ids[..2].to_vec());
            }
            leftovers.extend(ids[size..].iter().cloned());
        } else {
            leftovers.extend(ids);
        }
    }
    let mut next = run.clone();
    let b = next.board.as_mut().unwrap();
    for tile in b.tiles.iter_mut() {
        if up.contains(&tile.id) {
            tile.state = "hidden".into();
        }
    }
    b.flipped_tile_ids = Vec::new();
    next.set("zone", Value::Null);
    let still_hidden = |state: &RunState, id: &str| state.board.as_ref().and_then(|b| b.tile(id)).is_some_and(|t| t.state == "hidden");
    let (mut matched, mut missed) = (0.0, 0.0);
    for ids in &matches {
        if next.status != "playing" {
            break;
        }
        if !ids.iter().all(|id| still_hidden(&next, id)) {
            continue;
        }
        next = play_turn(&next, ids)?;
        matched += 1.0;
    }
    let mut pending: Option<String> = None;
    for id in &leftovers {
        if next.status != "playing" {
            break;
        }
        if !still_hidden(&next, id) {
            continue;
        }
        match pending.take() {
            None => pending = Some(id.clone()),
            Some(first) => {
                next = play_turn(&next, &[first, id.clone()])?;
                missed += 1.0;
            }
        }
    }
    let bonus = ZONE_BONUS_PER_PAIR_SQUARED * matched * matched;
    let mut stats = normalize_session_stats(&next.stats);
    let total = crate::state::nni_value(stats.get("totalScore")) + bonus;
    let level_score = crate::state::nni_value(stats.get("currentLevelScore")) + bonus;
    let key = format!(
        "zone:{}:{}:{}",
        crate::jsmath::num_to_string(run.run_seed),
        crate::jsmath::num_to_string(board.level),
        crate::jsmath::num_to_string(run.nni("zonesThisRun"))
    );
    next.set("zone", Value::Null);
    next.set("zonePairsThisRun", json!(run.nni("zonePairsThisRun") + matched));
    next.set("lastZone", json!({ "key": key, "pairs": pairs, "matched": matched, "missed": missed, "bonus": bonus }));
    stats.insert("totalScore".into(), json!(total));
    stats.insert("currentLevelScore".into(), json!(level_score));
    next.stats = Value::Object(stats);
    Ok(next)
}
