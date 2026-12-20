//! `wanderer-rules.ts`: the Wanderers dealt onto plain pairs.

use serde_json::Value;

use crate::jsmath::num_to_string;
use crate::learned_rule_rules::preferred_draw_index;
use crate::rng::{hash_string_to_seed, mulberry};
use crate::state::Board;

/// `dealWanderers` (`wanderer-rules.ts`), with `wanted` the schedule's count, the omen's and the Dread's.
pub fn deal_wanderers(mut board: Board, run_seed: f64, rules: f64, wanted: f64, prefer_suit: Option<&str>) -> Board {
    let mut pool: Vec<String> = crate::next_floor_transition_rules::plain_pair_keys(&board)
        .into_iter()
        .filter(|key| board.tiles.iter().filter(|t| &t.pair_key == key).all(|t| !t.truthy("wanderer")))
        .collect();
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "wanderers:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let suit_of = |key: &str| board.tiles.iter().find(|t| t.pair_key == key).and_then(|t| t.suit().map(str::to_string));
    let mut chosen: Vec<String> = Vec::new();
    while (chosen.len() as f64) < wanted && !pool.is_empty() {
        let index = match prefer_suit {
            Some(suit) => {
                let test = |key: &str| suit_of(key).as_deref() == Some(suit);
                preferred_draw_index(&pool, &mut rng, Some(&test))
            }
            None => preferred_draw_index(&pool, &mut rng, None),
        };
        let key = pool.remove(index);
        if !chosen.contains(&key) {
            chosen.push(key);
        }
    }
    for tile in board.tiles.iter_mut() {
        if chosen.contains(&tile.pair_key) {
            tile.rest.insert("wanderer".into(), Value::Bool(true));
        }
    }
    board
}
