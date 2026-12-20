//! `tile-trait-rules.ts`: the traits a generated floor is dealt (`assignTileTraitsToGeneratedBoard`), with the part of
//! the interaction preview that decides whether the deal is repaired.

use serde_json::json;

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index, shuffle_with_rng};
use crate::state::Tile;

pub const FIRST_TRAIT_FLOOR: f64 = 4.0;
const INTERACTION_SEEDS: [(&str, &str); 3] = [("conduit", "echo"), ("stasis", "conduit"), ("stasis", "heavy")];
const DEFAULT_TRAIT_INTERACTION_SEED: (&str, &str) = ("conduit", "echo");
const TRAIT_POOL: [&str; 4] = ["echo", "heavy", "conduit", "stasis"];

fn trait_of(tile: &Tile) -> Option<&str> {
    tile.rest.get("tileTraitKind").and_then(|v| v.as_str())
}

fn tile_can_receive_trait(tile: &Tile) -> bool {
    tile.state == "hidden" && !is_singleton_utility_pair_key(&tile.pair_key) && !tile.has("tileTraitKind")
}

fn calculate_core_trait_count(eligible: usize, level: f64) -> usize {
    if eligible == 0 {
        return 0;
    }
    let density = (eligible as f64 * if level >= 8.0 { 0.5 } else { 0.42 }).ceil();
    let minimum = if level >= 8.0 { 4.0 } else { 3.0 };
    density.max(minimum).min(eligible as f64) as usize
}

fn collect_adjacent_eligible_pair_keys(tiles: &[Tile], eligible: &[String], columns: usize) -> Vec<(String, String)> {
    let mut pairs: Vec<(String, String)> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    let total = tiles.len() as i64;
    let cols = columns as i64;
    for (index, tile) in tiles.iter().enumerate() {
        if !eligible.contains(&tile.pair_key) {
            continue;
        }
        let i = index as i64;
        let row = i.div_euclid(cols);
        for n in [i - 1, i + 1, i - cols, i + cols] {
            if n < 0 || n >= total {
                continue;
            }
            if (n == i - 1 || n == i + 1) && n.div_euclid(cols) != row {
                continue;
            }
            let neighbor = &tiles[n as usize];
            if !eligible.contains(&neighbor.pair_key) || neighbor.pair_key == tile.pair_key {
                continue;
            }
            // `[a, b].sort()`: string order (UTF-16 code units; the keys are ASCII).
            let (a, b) = if tile.pair_key <= neighbor.pair_key {
                (tile.pair_key.clone(), neighbor.pair_key.clone())
            } else {
                (neighbor.pair_key.clone(), tile.pair_key.clone())
            };
            let key = format!("{a}:{b}");
            if !seen.contains(&key) {
                seen.push(key);
                pairs.push((a, b));
            }
        }
    }
    pairs
}

fn orthogonal_neighbor_indexes(total: usize, columns: usize, index: usize) -> Vec<usize> {
    let columns = columns.max(1);
    let row = index / columns;
    let col = index % columns;
    let mut out = Vec::new();
    if col > 0 {
        out.push(index - 1);
    }
    if col < columns - 1 && index + 1 < total {
        out.push(index + 1);
    }
    if row > 0 {
        out.push(index - columns);
    }
    if index + columns < total {
        out.push(index + columns);
    }
    out
}

fn gone(tile: &Tile) -> bool {
    tile.state == "matched" || tile.state == "removed"
}

/// `collectAdjacentTraitTiles` for one source tile: the indexes of the trait tiles beside it.
fn adjacent_trait_tiles(tiles: &[Tile], columns: usize, index: usize) -> Vec<usize> {
    let source = &tiles[index];
    let mut out = Vec::new();
    for n in orthogonal_neighbor_indexes(tiles.len(), columns, index) {
        let neighbor = &tiles[n];
        if neighbor.id == source.id || neighbor.pair_key == source.pair_key || out.contains(&n) || !neighbor.has("tileTraitKind") || gone(neighbor)
        {
            continue;
        }
        out.push(n);
    }
    out
}

fn count_remaining_fully_hidden_pairs(tiles: &[Tile]) -> usize {
    let mut by_pair: Vec<(&str, usize)> = Vec::new();
    for tile in tiles {
        if tile.state != "hidden" || is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1 += 1,
            None => by_pair.push((&tile.pair_key, 1)),
        }
    }
    by_pair.iter().filter(|(_, n)| *n >= 2).count()
}

/// `getBoardTraitInteractionPreviewLines(board).length > 0` on a freshly dealt board.
fn has_interaction_preview(tiles: &[Tile], columns: usize) -> Result<bool, String> {
    if tiles.len() > 48 {
        // TS reads `getBoardReadIndex` above 48 tiles: not ported.
        return crate::unsupported("board_read_index.large_board");
    }
    for (index, tile) in tiles.iter().enumerate() {
        let Some(kind) = trait_of(tile) else { continue };
        if gone(tile) {
            continue;
        }
        let adjacent = adjacent_trait_tiles(tiles, columns, index);
        if kind == "conduit" && !adjacent.is_empty() {
            return Ok(true);
        }
        if kind == "stasis" && count_remaining_fully_hidden_pairs(tiles) > 1 {
            if adjacent.iter().any(|&n| tiles[n].state == "hidden" && tiles[n].pair_key != tile.pair_key) {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

fn with_traits(tiles: &[Tile], traits: &[(String, &'static str)]) -> Vec<Tile> {
    tiles
        .iter()
        .map(|tile| {
            let mut next = tile.clone();
            if let Some((_, kind)) = traits.iter().find(|(key, _)| *key == tile.pair_key) {
                next.rest.insert("tileTraitKind".into(), json!(kind));
            }
            next
        })
        .collect()
}

/// `assignTileTraitsToGeneratedBoard`.
pub fn assign_tile_traits_to_generated_board(
    tiles: &[Tile],
    run_seed: f64,
    rules_version: f64,
    level: f64,
    columns: usize,
) -> Result<Vec<Tile>, String> {
    if level < FIRST_TRAIT_FLOOR {
        return Ok(tiles.to_vec());
    }
    let mut eligible: Vec<String> = Vec::new();
    for tile in tiles.iter().filter(|t| tile_can_receive_trait(t)) {
        if !eligible.contains(&tile.pair_key) {
            eligible.push(tile.pair_key.clone());
        }
    }
    eligible.retain(|key| tiles.iter().filter(|t| t.pair_key == *key && tile_can_receive_trait(t)).count() == 2);
    if eligible.is_empty() {
        return Ok(tiles.to_vec());
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "tileTraits:{}:{}:{}:none",
        num_to_string(rules_version),
        num_to_string(run_seed),
        num_to_string(level)
    )));
    let trait_count = calculate_core_trait_count(eligible.len(), level);
    let shuffled_pair_keys = shuffle_with_rng(&mut rng, &eligible);
    let mut trait_by_pair_key: Vec<(String, &'static str)> = Vec::new();
    let has = |m: &Vec<(String, &'static str)>, key: &str| m.iter().any(|(k, _)| k == key);
    if trait_count >= 2 {
        let adjacent = collect_adjacent_eligible_pair_keys(tiles, &eligible, columns);
        let shuffled_adjacent = shuffle_with_rng(&mut rng, &adjacent);
        let mut seed_index = pick_rng_index(&mut rng, INTERACTION_SEEDS.len());
        for (first, second) in shuffled_adjacent {
            if trait_by_pair_key.len() + 2 > trait_count {
                break;
            }
            if has(&trait_by_pair_key, &first) || has(&trait_by_pair_key, &second) {
                continue;
            }
            let (a, b) = INTERACTION_SEEDS[seed_index % INTERACTION_SEEDS.len()];
            trait_by_pair_key.push((first, a));
            trait_by_pair_key.push((second, b));
            seed_index += 1;
        }
    }
    let fill_order = shuffle_with_rng(&mut rng, &TRAIT_POOL);
    let mut dealt: Vec<(&'static str, usize)> = fill_order.iter().map(|&t| (t, 0)).collect();
    for (_, kind) in &trait_by_pair_key {
        if let Some(entry) = dealt.iter_mut().find(|(t, _)| t == kind) {
            entry.1 += 1;
        }
    }
    let count_of = |dealt: &Vec<(&'static str, usize)>, kind: &str| dealt.iter().find(|(t, _)| *t == kind).map(|(_, n)| *n).unwrap_or(0);
    for key in &shuffled_pair_keys {
        if trait_by_pair_key.len() >= trait_count || has(&trait_by_pair_key, key) {
            continue;
        }
        let mut fewest = fill_order[0];
        for &candidate in &fill_order {
            if count_of(&dealt, candidate) < count_of(&dealt, fewest) {
                fewest = candidate;
            }
        }
        if let Some(entry) = dealt.iter_mut().find(|(t, _)| *t == fewest) {
            entry.1 += 1;
        }
        trait_by_pair_key.push((key.clone(), fewest));
    }

    let assigned = with_traits(tiles, &trait_by_pair_key);
    if trait_by_pair_key.len() >= 2 && !has_interaction_preview(&assigned, columns)? {
        let adjacent = collect_adjacent_eligible_pair_keys(tiles, &eligible, columns);
        let found = adjacent
            .iter()
            .find(|(first, second)| has(&trait_by_pair_key, first) || has(&trait_by_pair_key, second))
            .or(adjacent.first())
            .cloned();
        if let Some((first, second)) = found {
            let repair_index = pick_rng_index(&mut rng, INTERACTION_SEEDS.len());
            let (a, b) = INTERACTION_SEEDS.get(repair_index).copied().unwrap_or(DEFAULT_TRAIT_INTERACTION_SEED);
            let mut repaired: Vec<(String, &'static str)> = vec![(first, a)];
            if has(&repaired, &second) {
                repaired[0].1 = b;
            } else {
                repaired.push((second, b));
            }
            for (key, kind) in &trait_by_pair_key {
                if repaired.len() >= trait_count {
                    break;
                }
                if !has(&repaired, key) {
                    repaired.push((key.clone(), kind));
                }
            }
            return Ok(with_traits(tiles, &repaired));
        }
    }
    Ok(assigned)
}
