//! `mask-rules.ts`: masks dealt onto plain pairs.

use serde_json::Value;

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::learned_rule_rules::preferred_draw_index;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::Board;

/// `dealMasks` (`mask-rules.ts`), with `dealt` the schedule's count, the omen's and the Dread's.
pub fn deal_masks(mut board: Board, run_seed: f64, rules: f64, dealt: f64, prefer_suit: Option<&str>) -> Board {
    let mut halves: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(index),
            None => halves.push((tile.pair_key.clone(), vec![index])),
        }
    }
    let mut suits: Vec<String> = Vec::new();
    for tile in &board.tiles {
        if let Some(suit) = tile.rest.get("suit").filter(|v| crate::state::js_truthy(v)).and_then(Value::as_str) {
            if !suits.iter().any(|s| s == suit) {
                suits.push(suit.to_string());
            }
        }
    }
    suits.sort();
    if suits.len() < 2 {
        return board;
    }
    let plain = |pair: &[usize]| {
        pair.len() == 2
            && pair.iter().all(|&i| {
                let t = &board.tiles[i];
                t.state == "hidden"
                    && t.has("suit")
                    && !t.has("turncoat")
                    && !t.has("mask")
                    && !t.truthy("frost")
                    && !t.truthy("fuse")
                    && !t.truthy("vined")
                    && !t.truthy("snowed")
            })
    };
    let mut pool: Vec<String> = halves.iter().filter(|(_, pair)| plain(pair)).map(|(k, _)| k.clone()).collect();
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "masks:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let first_suit = |key: &str| -> Option<String> {
        halves.iter().find(|(k, _)| k == key).and_then(|(_, pair)| board.tiles[pair[0]].suit().map(str::to_string))
    };
    let mut masks: Vec<(String, String)> = Vec::new();
    while (masks.len() as f64) < dealt && !pool.is_empty() {
        let index = match prefer_suit {
            Some(suit) => {
                let test = |key: &str| first_suit(key).as_deref() == Some(suit);
                preferred_draw_index(&pool, &mut rng, Some(&test))
            }
            None => preferred_draw_index(&pool, &mut rng, None),
        };
        let key = pool.remove(index);
        let Some((_, pair)) = halves.iter().find(|(k, _)| *k == key) else { continue };
        let card = &board.tiles[pair[pick_rng_index(&mut rng, 2)]];
        let others: Vec<&String> = suits.iter().filter(|s| Some(s.as_str()) != card.suit()).collect();
        let mask = others[pick_rng_index(&mut rng, others.len())].clone();
        match masks.iter_mut().find(|(id, _)| *id == card.id) {
            Some(entry) => entry.1 = mask,
            None => masks.push((card.id.clone(), mask)),
        }
    }
    for tile in board.tiles.iter_mut() {
        if let Some((_, mask)) = masks.iter().find(|(id, _)| *id == tile.id) {
            tile.rest.insert("mask".into(), Value::String(mask.clone()));
        }
    }
    board
}
