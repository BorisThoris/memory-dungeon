//! `realm-carryover-rules.ts`: what a realm floor sends on to the next (`applyRealmChill`).

use serde_json::json;

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::element_alchemy_rules::element_would_land;
use crate::realm_hold_policy::reconcile_realm_holds;
use crate::rng::{hash_string_to_seed, mulberry, shuffle_with_rng};
use crate::state::{nni, Board};

pub const CHILL_FROST_TURNS: f64 = 2.0;

/// `applyRealmChill(board, chill, runSeed, rulesVersion)`.
pub fn apply_realm_chill(mut board: Board, chill: f64, run_seed: f64, rules: f64) -> Board {
    let count = nni(chill);
    if count == 0.0 {
        return board;
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "realm-chill:{}:{}:{}",
        num_to_string(run_seed.floor()),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let candidates: Vec<String> = board
        .tiles
        .iter()
        .filter(|t| t.state == "hidden" && !is_singleton_utility_pair_key(&t.pair_key) && element_would_land(t, "bone"))
        .map(|t| t.id.clone())
        .collect();
    let mut chosen: Vec<String> = Vec::new();
    let mut keys: Vec<String> = Vec::new();
    for id in shuffle_with_rng(&mut rng, &candidates) {
        if chosen.len() as f64 >= count {
            break;
        }
        let tile = board.tile(&id).expect("candidate on the board");
        if keys.contains(&tile.pair_key) {
            continue;
        }
        keys.push(tile.pair_key.clone());
        chosen.push(id);
    }
    let before = board.tiles.clone();
    let mut tiles = board.tiles.clone();
    for tile in tiles.iter_mut() {
        if chosen.contains(&tile.id) {
            tile.rest.insert("frost".into(), json!(CHILL_FROST_TURNS));
        }
    }
    let columns = board.rest.get("columns").and_then(serde_json::Value::as_f64).unwrap_or(f64::NAN);
    reconcile_realm_holds(&mut tiles, columns, Some(&before), &[]);
    board.tiles = tiles;
    board
}
