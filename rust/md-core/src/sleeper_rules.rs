//! `sleeper-rules.ts`, the play side: a Sleeper matched on a chain under three sleeps and wakes four turns later in two
//! other cleared cells (`apply_sleeper_turn`); a board cleared with one asleep wakes it (`wake_all_sleepers`).

use serde_json::{json, Value};

use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{nni, nni_value, Board, RunState, Tile};

pub const SLEEPER_RULES_FROM: f64 = 84.0;
const SLEEPER_WAKE_TURNS: f64 = 4.0;
const SLEEPER_CHAIN_HOLDS: f64 = 3.0;
const SLEEPER_WAKES_CLEAN_FROM: f64 = 122.0;

fn is_gone(tile: &Tile) -> bool {
    tile.state == "matched" || tile.state == "removed"
}

fn sealed(tile: &Tile) -> bool {
    tile.rest.get("sealed").is_some_and(crate::state::js_truthy)
}

/// `wokenCard`.
fn woken_card(tile: &Tile, rules: f64) -> Tile {
    let mut card = tile.clone();
    if rules >= SLEEPER_WAKES_CLEAN_FROM {
        for key in ["frost", "snowed", "vined", "bloom", "fuse"] {
            card.rest.shift_remove(key);
        }
    }
    card.state = "hidden".into();
    card
}

/// `wakeSleeper`: None when nothing wakes (its cards not gone, or sealed by a Spiral).
fn wake_sleeper(board: &Board, pair_key: &str, seed: &str, keep: &[String], rules: f64) -> Option<Board> {
    let mut rng = mulberry(hash_string_to_seed(seed));
    let mut tiles = board.tiles.clone();
    let own: Vec<usize> = tiles.iter().enumerate().filter(|(_, t)| t.pair_key == pair_key).map(|(i, _)| i).collect();
    if own.len() != 2 || own.iter().any(|&cell| sealed(&tiles[cell]) || !is_gone(&tiles[cell])) {
        return None;
    }
    let mut free: Vec<usize> = tiles
        .iter()
        .enumerate()
        .filter(|(_, t)| t.pair_key != pair_key && is_gone(t) && !sealed(t) && !keep.contains(&t.id))
        .map(|(i, _)| i)
        .collect();
    for &from in &own {
        let to = if free.len() >= own.len() { free.remove(pick_rng_index(&mut rng, free.len())) } else { from };
        let sleeper = woken_card(&tiles[from], rules);
        if to != from {
            tiles[from] = tiles[to].clone();
        }
        tiles[to] = sleeper;
    }
    let mut next = board.clone();
    next.tiles = tiles;
    next.matched_pairs = (nni(next.matched_pairs) - 1.0).max(0.0);
    Some(next)
}

fn string_ids(value: Option<&Value>) -> Option<Vec<String>> {
    value.and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
}

/// `withoutWokenSeeds`.
fn without_woken_seeds(held: &[String], board: &Board, pair_keys: &[String]) -> Vec<String> {
    held.iter()
        .filter(|id| !pair_keys.contains(&board.tile(id).map(|t| t.pair_key.clone()).unwrap_or_default()))
        .cloned()
        .collect()
}

fn sleeping_pairs(run: &RunState) -> Vec<(String, f64)> {
    run.get("sleepingPairs")
        .and_then(Value::as_array)
        .map(|a| a.iter().map(|p| (p.get("pairKey").and_then(Value::as_str).unwrap_or("").to_string(), nni_value(p.get("wakeTurn")))).collect())
        .unwrap_or_default()
}

fn sleeping_value(pairs: &[(String, f64)]) -> Value {
    Value::Array(pairs.iter().map(|(k, t)| json!({ "pairKey": k, "wakeTurn": t })).collect())
}

/// `wakeAllSleepers`: the run's fields and the board, None for the board when nothing woke.
pub fn wake_all_sleepers(run: &RunState, board: &Board) -> (RunState, Option<Board>) {
    let sleeping = sleeping_pairs(run);
    let rules = nni(run.run_rules_version);
    let keep = string_ids(run.get("heldSeedIds")).unwrap_or_default();
    let mut next: Option<Board> = None;
    let mut woken = 0.0;
    for (index, (pair_key, _)) in sleeping.iter().enumerate() {
        let seed = format!(
            "sleeper-wake:{}:{}:{}:{}:{}:clear",
            num_to_string(run.run_seed),
            num_to_string(run.run_rules_version),
            num_to_string(board.level),
            pair_key,
            index
        );
        if let Some(waking) = wake_sleeper(next.as_ref().unwrap_or(board), pair_key, &seed, &keep, rules) {
            woken += 1.0;
            next = Some(waking);
        }
    }
    let keys: Vec<String> = sleeping.iter().map(|(k, _)| k.clone()).collect();
    let mut out = run.clone();
    out.set("heldSeedIds", json!(without_woken_seeds(&keep, board, &keys)));
    out.set("sleepingPairs", json!([]));
    let before = run.nni("sleepersWokenThisFloor");
    out.set("sleepersWokenThisFloor", json!(before + woken));
    (out, next)
}

/// `applySleeperTurn`.
pub fn apply_sleeper_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    let (Some(bb), Some(ab)) = (before.board.as_ref(), after.board.as_ref()) else { return Ok(after) };
    if after.run_rules_version < SLEEPER_RULES_FROM || ab.level != bb.level || after.status != "playing" {
        return Ok(after);
    }
    let turns = after.nni("turnsThisFloor");
    if turns == before.nni("turnsThisFloor") {
        return Ok(after);
    }
    let was_matched: Vec<&str> = bb.tiles.iter().filter(|t| t.state == "matched").map(|t| t.id.as_str()).collect();
    let mut newly: Vec<String> = Vec::new();
    for tile in &ab.tiles {
        if tile.truthy("sleeper") && tile.state == "matched" && !was_matched.contains(&tile.id.as_str()) && !newly.contains(&tile.pair_key) {
            newly.push(tile.pair_key.clone());
        }
    }
    let chained = nni_value(after.stats.get("currentStreak")) >= SLEEPER_CHAIN_HOLDS;
    let sleeping_before = sleeping_pairs(&after);
    let mut sleeping = sleeping_before.clone();
    let kept_before = after.nni("sleepersKeptDownThisFloor");
    let woken_before = after.nni("sleepersWokenThisFloor");
    let mut kept_down = kept_before;
    for key in &newly {
        if chained {
            kept_down += 1.0;
        } else {
            sleeping.push((key.clone(), turns + SLEEPER_WAKE_TURNS));
        }
    }
    let mut board = ab.clone();
    let mut woken = woken_before;
    let keep = string_ids(after.get("heldSeedIds")).unwrap_or_default();
    let mut woken_keys: Vec<String> = Vec::new();
    let rules = nni(after.run_rules_version);
    let mut still: Vec<(String, f64)> = Vec::new();
    for (index, (pair_key, wake_turn)) in sleeping.into_iter().enumerate() {
        if turns < wake_turn {
            still.push((pair_key, wake_turn));
            continue;
        }
        let seed = format!(
            "sleeper-wake:{}:{}:{}:{}:{}:{}",
            num_to_string(after.run_seed),
            num_to_string(after.run_rules_version),
            num_to_string(board.level),
            pair_key,
            num_to_string(turns),
            index
        );
        match wake_sleeper(&board, &pair_key, &seed, &keep, rules) {
            None => kept_down += 1.0,
            Some(next) => {
                woken_keys.push(pair_key);
                woken += 1.0;
                board = next;
            }
        }
    }
    if newly.is_empty() && woken == woken_before && kept_down == kept_before && still.len() == sleeping_before.len() {
        return Ok(after);
    }
    let mut next = after.clone();
    next.board = Some(board);
    if !woken_keys.is_empty() {
        next.set("heldSeedIds", json!(without_woken_seeds(&keep, ab, &woken_keys)));
    }
    next.set("sleepingPairs", sleeping_value(&still));
    next.set("sleepersWokenThisFloor", json!(woken));
    next.set("sleepersKeptDownThisFloor", json!(kept_down));
    Ok(next)
}

/// `dealSleepers`, with `dealt` the schedule's count, the omen's and the Dread's: plain pairs, never a marked one, put to
/// sleep from the run's seed (a learned rule draws from its element's pairs first).
pub fn deal_sleepers(mut board: Board, run_seed: f64, rules: f64, dealt: f64, prefer_suit: Option<&str>) -> Board {
    use crate::rng::{hash_string_to_seed, mulberry};
    let num = crate::jsmath::num_to_string;
    let marked: Vec<String> = ["cursedPairKey", "wardPairKey", "bountyPairKey"].iter().filter_map(|k| board.str(k).map(str::to_string)).collect();
    let mut halves: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if crate::tile_identity::is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(index),
            None => halves.push((tile.pair_key.clone(), vec![index])),
        }
    }
    let plain = |pair: &[usize]| {
        pair.len() == 2
            && pair.iter().all(|&i| {
                let t = &board.tiles[i];
                t.state == "hidden"
                    && t.rest.get("suit").is_some_and(|v| !v.is_null())
                    && t.rest.get("turncoat").map_or(true, Value::is_null)
                    && !t.truthy("wanderer")
                    && !t.truthy("sleeper")
                    && !["frost", "fuse", "vined", "snowed"].iter().any(|k| t.truthy(k))
            })
    };
    let mut pool: Vec<String> = halves.iter().filter(|(k, pair)| !marked.contains(k) && plain(pair)).map(|(k, _)| k.clone()).collect();
    let mut rng = mulberry(hash_string_to_seed(&format!("sleepers:{}:{}:{}", num(run_seed), num(rules), num(board.level))));
    let first_suit = |key: &str| -> Option<String> {
        halves.iter().find(|(k, _)| k == key).and_then(|(_, pair)| board.tiles[pair[0]].suit().map(str::to_string))
    };
    let mut chosen: Vec<String> = Vec::new();
    while (chosen.len() as f64) < dealt && !pool.is_empty() {
        let index = match prefer_suit {
            Some(suit) => {
                let test = |key: &str| first_suit(key).as_deref() == Some(suit);
                crate::learned_rule_rules::preferred_draw_index(&pool, &mut rng, Some(&test))
            }
            None => crate::learned_rule_rules::preferred_draw_index(&pool, &mut rng, None),
        };
        let key = pool.remove(index);
        if !chosen.contains(&key) {
            chosen.push(key);
        }
    }
    for tile in board.tiles.iter_mut().filter(|t| chosen.contains(&t.pair_key)) {
        tile.rest.insert("sleeper".into(), serde_json::json!(true));
    }
    board
}
