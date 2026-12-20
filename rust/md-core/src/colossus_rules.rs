//! `colossus-rules.ts`: the boss floor's Colossus, raised as the floor is dealt (`raiseColossus`, fixed form).

use serde_json::{json, Value};

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::Board;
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
