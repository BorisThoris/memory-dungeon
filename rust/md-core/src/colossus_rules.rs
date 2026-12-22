//! `colossus-rules.ts`: the boss floor's Colossus, raised as the floor is dealt (`raiseColossus`, fixed form), and
//! the turn it takes last: a pair of its element lands a hit, another element chips it, its clock runs out and it
//! splits (`resolveColossusTurn`, `applyColossusTurnToRun`).

use serde_json::{json, Map, Value};

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::board_tile_generation_rules::atomic_variant_for_pair_key;
use crate::state::{nni_value, Board, RunState, Tile};
use crate::tile_symbol_catalog::{all_tile_symbols_for_gallery, get_symbol_set_for_level};
use crate::tile_suit_rules::TILE_SUITS;

pub const COLOSSUS_RULES_FROM: f64 = 62.0;
pub const COLOSSUS_FIXED_FROM: f64 = 63.0;
pub const COLOSSUS_MIN_PAIRS: f64 = 6.0;

pub fn colossus_hits_for_pairs(pair_count: f64) -> f64 {
    if pair_count < 10.0 { 2.0 } else if pair_count < 16.0 { 3.0 } else { 4.0 }
}

fn gone(state: &str) -> bool {
    state == "matched" || state == "removed"
}

/// `raiseColossus`.
pub fn raise_colossus(board: Board, run_seed: f64, rules: f64) -> Result<Board, String> {
    let pair_count = board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(f64::NAN);
    if rules < COLOSSUS_RULES_FROM || board.str("floorTag") != Some("boss") || !(pair_count >= COLOSSUS_MIN_PAIRS) {
        return Ok(board);
    }
    let live = |tile: &crate::state::Tile| tile.suit().is_some_and(|s| !s.is_empty()) && !is_singleton_utility_pair_key(&tile.pair_key) && !gone(&tile.state);
    let suits: Vec<&str> = TILE_SUITS.iter().copied().filter(|s| board.tiles.iter().any(|t| live(t) && t.suit() == Some(*s))).collect();
    if suits.len() < 2 {
        return Ok(board);
    }
    if rules < COLOSSUS_FIXED_FROM {
        return crate::unsupported("colossus.turning");
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "colossus:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let held = |suit: &str| -> f64 {
        let mut keys: Vec<&str> = Vec::new();
        for tile in board.tiles.iter().filter(|t| live(t) && t.suit() == Some(suit)) {
            if !keys.contains(&tile.pair_key.as_str()) {
                keys.push(&tile.pair_key);
            }
        }
        keys.len() as f64
    };
    let want = colossus_hits_for_pairs(pair_count);
    let enough: Vec<&str> = suits.iter().copied().filter(|s| held(s) >= want).collect();
    let most = suits.iter().map(|s| held(s)).fold(f64::NEG_INFINITY, f64::max);
    let pool: Vec<&str> = if !enough.is_empty() { enough } else { suits.iter().copied().filter(|s| held(s) == most).collect() };
    let element = pool[pick_rng_index(&mut rng, pool.len())];
    let hits = 1.0_f64.max(want.min(held(element)));
    let turns = 2.0 * hits + 2.0;
    let mut board = board;
    board.rest.insert(
        "colossus".into(),
        json!({
            "cycle": [element], "step": 0, "hits": hits, "hitsMax": hits, "chips": 0,
            "turnsLeft": turns, "turnsMax": turns, "status": "standing", "form": "fixed"
        }),
    );
    Ok(board)
}

pub const COLOSSUS_BREAK_PAIRS: f64 = 2.0;
pub const COLOSSUS_CHIPS_PER_HIT: f64 = 2.0;
pub const COLOSSUS_MAX_SPLIT_PAIRS: f64 = 2.0;
pub const COLOSSUS_SCORE_PER_HIT: f64 = 90.0;
pub const COLOSSUS_GOLD_PER_HIT: f64 = 2.0;

pub struct ColossusTurn {
    pub board: Board,
    pub event: Option<Value>,
    pub score_delta: f64,
    pub gold_delta: f64,
    pub lit_tile_ids: Vec<String>,
}

fn is_gone(tile: &Tile) -> bool {
    tile.state == "matched" || tile.state == "removed"
}

fn num(colossus: &Map<String, Value>, key: &str) -> f64 {
    colossus.get(key).and_then(Value::as_f64).unwrap_or(f64::NAN)
}

fn cycle_at(colossus: &Map<String, Value>, at: f64) -> Value {
    let cycle = colossus.get("cycle").and_then(Value::as_array).cloned().unwrap_or_default();
    if cycle.is_empty() {
        return Value::Null;
    }
    cycle[(at as usize) % cycle.len()].clone()
}

/// `splitInto`: the Colossus breaks into `want` fresh pairs, reusing whole gone pairs' cells (the pop's first).
fn split_into(board: &Board, colossus: &Map<String, Value>, want: f64) -> (Board, Vec<String>, Vec<String>) {
    let mut gone_by_pair: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if !is_gone(tile) || is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match gone_by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some((_, cells)) => cells.push(index),
            None => gone_by_pair.push((tile.pair_key.clone(), vec![index])),
        }
    }
    let whole: Vec<Vec<usize>> = gone_by_pair.into_iter().map(|(_, c)| c).filter(|c| c.len() == 2).collect();
    let broken = |cells: &Vec<usize>| board.tiles[cells[0]].rest.get("brokenByChunk") == Some(&Value::Bool(true));
    let mut reusable: Vec<Vec<usize>> = whole.iter().filter(|c| broken(c)).cloned().collect();
    reusable.extend(whole.iter().filter(|c| !broken(c)).cloned());
    let shown: Vec<&str> = board.tiles.iter().filter_map(|t| t.rest.get("symbol").and_then(Value::as_str)).collect();
    let mut fresh = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    for entry in get_symbol_set_for_level(board.level).into_iter().chain(all_tile_symbols_for_gallery()) {
        let first = !seen.contains(&entry.symbol);
        seen.push(entry.symbol.clone());
        if first && !shown.contains(&entry.symbol.as_str()) {
            fresh.push(entry);
        }
    }
    let mut tiles = board.tiles.clone();
    let mut new_tile_ids = Vec::new();
    let mut new_pair_keys = Vec::new();
    let step = num(colossus, "step");
    let mut reused = 0.0;
    let mut slot = 0usize;
    while (slot as f64) < want {
        let (symbol, label) = match fresh.get(slot) {
            Some(entry) => (entry.symbol.clone(), entry.label.clone()),
            None => (format!("C{}", slot + 1), format!("Shard {}", slot + 1)),
        };
        let pair_key = format!("{}-colossus-{}", num_to_string(board.level), slot);
        let suit = cycle_at(colossus, step + slot as f64);
        let halves: Vec<Tile> = ["A", "B"]
            .iter()
            .map(|half| {
                let mut rest = crate::state::Rest::new();
                rest.insert("symbol".into(), json!(symbol));
                rest.insert("label".into(), json!(label));
                rest.insert("atomicVariant".into(), json!(atomic_variant_for_pair_key(&pair_key)));
                rest.insert("suit".into(), suit.clone());
                Tile { id: format!("{pair_key}-{half}"), pair_key: pair_key.clone(), state: "hidden".into(), rest: rest.into() }
            })
            .collect();
        match reusable.get(slot) {
            Some(cells) => {
                tiles[cells[0]] = halves[0].clone();
                tiles[cells[1]] = halves[1].clone();
                reused += 1.0;
            }
            None => tiles.extend(halves.iter().cloned()),
        }
        new_tile_ids.push(halves[0].id.clone());
        new_tile_ids.push(halves[1].id.clone());
        new_pair_keys.push(pair_key);
        slot += 1;
    }
    let appended = want - reused;
    let mut next = board.clone();
    next.matched_pairs = (board.matched_pairs - reused).max(0.0);
    let pair_count = board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(0.0);
    next.rest.insert("pairCount".into(), json!(pair_count + appended));
    let columns = crate::common::board_columns(board).max(1.0);
    let rows = board.rest.get("rows").and_then(Value::as_f64).unwrap_or(0.0);
    next.rest.insert("rows".into(), json!(rows.max((tiles.len() as f64 / columns).ceil())));
    next.tiles = tiles;
    (next, new_tile_ids, new_pair_keys)
}

/// `resolveColossusTurn`. `pairs_by_suit` is the match's sway input (None on a miss).
pub fn resolve_colossus_turn(board: Board, pairs_by_suit: Option<&[(String, f64)]>, turns_this_floor: f64, blows: f64) -> ColossusTurn {
    let none = |board: Board| ColossusTurn { board, event: None, score_delta: 0.0, gold_delta: 0.0, lit_tile_ids: vec![] };
    let Some(colossus) = board.rest.get("colossus").and_then(Value::as_object).cloned() else { return none(board) };
    if colossus.get("status").and_then(Value::as_str) != Some("standing") {
        return none(board);
    }
    let fixed = colossus.get("form").and_then(Value::as_str) == Some("fixed");
    let step = num(&colossus, "step");
    let showing = cycle_at(&colossus, step);
    let key = format!("colossus:{}:{}", num_to_string(board.level), num_to_string(turns_this_floor));
    let mut hits = num(&colossus, "hits");
    let mut chips = num(&colossus, "chips");
    let mut landed = 0.0;
    let mut chipped = 0.0;
    if let Some(pairs) = pairs_by_suit {
        let of = |suit: &str| pairs.iter().find(|(s, _)| s == suit).map_or(0.0, |(_, n)| n.floor().max(0.0));
        let on = showing.as_str().map_or(0.0, of);
        let all: f64 = TILE_SUITS.iter().map(|s| of(s)).sum();
        chipped = if on > 0.0 || all == 0.0 || fixed { 0.0 } else { 1.0 };
        chips += chipped;
        landed = hits.min(if on > 0.0 { blows.floor().max(1.0) } else { 0.0 } + (chips / COLOSSUS_CHIPS_PER_HIT).floor());
        chips %= COLOSSUS_CHIPS_PER_HIT;
        hits -= landed;
    }
    let turns_left_before = num(&colossus, "turnsLeft");
    if hits == 0.0 {
        let hits_max = num(&colossus, "hitsMax");
        let mut felled = colossus.clone();
        felled.insert("hits".into(), json!(0));
        felled.insert("chips".into(), json!(0));
        felled.insert("status".into(), json!("felled"));
        let mut next = board;
        next.rest.insert("colossus".into(), Value::Object(felled));
        return ColossusTurn {
            board: next,
            event: Some(json!({ "key": key, "kind": "felled", "element": showing, "hits": landed, "hitsLeft": 0, "turnsLeft": turns_left_before, "pairs": 0 })),
            score_delta: COLOSSUS_SCORE_PER_HIT * hits_max,
            gold_delta: COLOSSUS_GOLD_PER_HIT * hits_max,
            lit_tile_ids: vec![],
        };
    }
    let turns_left = turns_left_before - 1.0;
    if turns_left <= 0.0 {
        let want = if fixed { COLOSSUS_BREAK_PAIRS } else { COLOSSUS_MAX_SPLIT_PAIRS.min(hits) };
        let (mut next, new_tile_ids, new_pair_keys) = split_into(&board, &colossus, want);
        let mut split = colossus.clone();
        split.insert("hits".into(), json!(hits));
        split.insert("chips".into(), json!(chips));
        split.insert("turnsLeft".into(), json!(0));
        split.insert("status".into(), json!("split"));
        split.insert("splitPairKeys".into(), json!(new_pair_keys));
        next.rest.insert("colossus".into(), Value::Object(split));
        return ColossusTurn {
            board: next,
            event: Some(json!({ "key": key, "kind": "split", "element": showing, "hits": landed, "hitsLeft": hits, "turnsLeft": 0, "pairs": want })),
            score_delta: 0.0,
            gold_delta: 0.0,
            lit_tile_ids: if fixed { vec![] } else { new_tile_ids },
        };
    }
    let mut next_colossus = colossus.clone();
    next_colossus.insert("hits".into(), json!(hits));
    next_colossus.insert("chips".into(), json!(chips));
    next_colossus.insert("turnsLeft".into(), json!(turns_left));
    next_colossus.insert("step".into(), json!(if fixed { 0.0 } else { step + 1.0 }));
    let kind = if landed > 0.0 { "hit" } else if chipped > 0.0 { "chip" } else { "turn" };
    let mut next = board;
    next.rest.insert("colossus".into(), Value::Object(next_colossus));
    ColossusTurn {
        board: next,
        event: Some(json!({ "key": key, "kind": kind, "element": showing, "hits": landed, "hitsLeft": hits, "turnsLeft": turns_left, "pairs": 0 })),
        score_delta: 0.0,
        gold_delta: 0.0,
        lit_tile_ids: vec![],
    }
}

/// `applyColossusTurnToRun` (merged into `run`).
pub fn apply_colossus_turn_to_run(run: &mut RunState, turn: ColossusTurn) {
    let Some(event) = turn.event else { return };
    let kind = event.get("kind").and_then(Value::as_str).unwrap_or("").to_string();
    let hits = nni_value(event.get("hits"));
    run.board = Some(turn.board);
    run.set("lastColossusEvent", event);
    let n = |run: &RunState, k: &str| run.nni(k);
    let hits_floor = n(run, "colossusHitsThisFloor") + hits;
    run.set("colossusHitsThisFloor", json!(hits_floor));
    let splits = n(run, "colossusSplitsThisFloor") + if kind == "split" { 1.0 } else { 0.0 };
    run.set("colossusSplitsThisFloor", json!(splits));
    let felled = n(run, "colossiFelledThisRun") + if kind == "felled" { 1.0 } else { 0.0 };
    run.set("colossiFelledThisRun", json!(felled));
    if !turn.lit_tile_ids.is_empty() {
        let mut lit = crate::state::string_array(run.get("realmLitTileIds"));
        for id in turn.lit_tile_ids {
            if !lit.contains(&id) {
                lit.push(id);
            }
        }
        run.set("realmLitTileIds", lit.into());
    }
    if turn.gold_delta > 0.0 {
        let gold = n(run, "gold") + turn.gold_delta;
        run.set("gold", json!(gold));
    }
    if turn.score_delta > 0.0 {
        if let Value::Object(stats) = &mut run.stats {
            let total = nni_value(stats.get("totalScore"));
            let level = nni_value(stats.get("currentLevelScore"));
            let best = nni_value(stats.get("bestScore"));
            stats.insert("totalScore".into(), json!(total + turn.score_delta));
            stats.insert("currentLevelScore".into(), json!(level + turn.score_delta));
            stats.insert("bestScore".into(), json!(best.max(total + turn.score_delta)));
        }
    }
}
