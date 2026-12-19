//! `shifting-spotlight-rules.ts`: the ward and bounty pairs (`pickShiftingSpotlightKeys`).

use crate::board_tile_generation_rules::WILD_PAIR_KEY;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::Tile;

pub fn eligible_spotlight_pair_keys(tiles: &[Tile]) -> Vec<String> {
    let mut groups: Vec<(String, Vec<&Tile>)> = Vec::new();
    for tile in tiles {
        if tile.pair_key == WILD_PAIR_KEY {
            continue;
        }
        match groups.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(tile),
            None => groups.push((tile.pair_key.clone(), vec![tile])),
        }
    }
    groups
        .into_iter()
        .filter(|(_, ts)| !ts.iter().any(|t| t.state == "removed") && !ts.iter().all(|t| t.state == "matched"))
        .map(|(k, _)| k)
        .collect()
}

/// `pickShiftingSpotlightKeys(board, runSeed, rulesVersion, level, step)`: (wardPairKey, bountyPairKey).
pub fn pick_shifting_spotlight_keys(tiles: &[Tile], run_seed: f64, rules_version: f64, level: f64, step: &str) -> (Option<String>, Option<String>) {
    let keys = eligible_spotlight_pair_keys(tiles);
    if keys.is_empty() {
        return (None, None);
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "shiftSpotlight:{}:{}:{}:{step}",
        num_to_string(rules_version),
        num_to_string(run_seed),
        num_to_string(level)
    )));
    let mut shuffled = keys.clone();
    let mut i = shuffled.len();
    while i > 1 {
        i -= 1;
        let j = pick_rng_index(&mut rng, i + 1);
        shuffled.swap(i, j);
    }
    let first = shuffled.first().cloned();
    if shuffled.len() == 1 {
        return (None, first);
    }
    (first, shuffled.get(1).cloned())
}
