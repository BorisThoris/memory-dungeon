//! `authored-floors.ts`: floors 1-3, whose suits sit in authored shapes (shuffled from the seed from rules 50).

use serde_json::json;

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index, shuffle_with_rng};
use crate::state::Tile;

pub const AUTHORED_FLOOR_LAST_LEVEL: f64 = 3.0;

pub fn is_authored_floor(level: f64) -> bool {
    level.fract() == 0.0 && (1.0..=AUTHORED_FLOOR_LAST_LEVEL).contains(&level)
}

#[derive(Clone, Debug)]
pub struct AuthoredFloorLayout {
    pub level: f64,
    pub pairs: usize,
    pub columns: usize,
    pub rows: usize,
    pub cells: Vec<&'static str>,
    pub split_cells: Option<[usize; 2]>,
}

const E: &str = "ember";
const T: &str = "tide";
const M: &str = "moss";

fn base_layout(level: f64) -> Option<AuthoredFloorLayout> {
    match level as i64 {
        1 if level == 1.0 => Some(AuthoredFloorLayout {
            level: 1.0, pairs: 4, columns: 4, rows: 2, cells: vec![E, E, T, T, T, T, E, E], split_cells: None,
        }),
        2 if level == 2.0 => Some(AuthoredFloorLayout {
            level: 2.0, pairs: 6, columns: 4, rows: 3, cells: vec![E, T, T, M, E, M, M, T, M, E, E, T], split_cells: None,
        }),
        3 if level == 3.0 => Some(AuthoredFloorLayout {
            level: 3.0,
            pairs: 7,
            columns: 5,
            rows: 3,
            cells: vec![E, E, T, M, E, E, M, M, T, T, M, E, E, T],
            split_cells: Some([0, 4]),
        }),
        _ => None,
    }
}

fn distance(a: usize, b: usize, columns: usize) -> i64 {
    ((a % columns) as i64 - (b % columns) as i64).abs() + ((a / columns) as i64 - (b / columns) as i64).abs()
}

fn touches(a: usize, b: usize, columns: usize) -> bool {
    a != b && ((a % columns) as i64 - (b % columns) as i64).abs() <= 1 && ((a / columns) as i64 - (b / columns) as i64).abs() <= 1
}

fn within_opening_reach(cells: &[usize], columns: usize) -> bool {
    cells.iter().enumerate().all(|(index, &a)| {
        cells[index + 1..].iter().all(|&b| {
            cells.iter().all(|&target| {
                [a, b].iter().any(|&source| {
                    source == target
                        || touches(source, target, columns)
                        || cells.iter().any(|&via| touches(source, via, columns) && touches(via, target, columns))
                })
            })
        })
    })
}

fn arrangements(free: &[usize]) -> Vec<Vec<[usize; 2]>> {
    if free.is_empty() {
        return vec![vec![]];
    }
    let first = free[0];
    let mut out = Vec::new();
    for &second in &free[1..] {
        let rest: Vec<usize> = free.iter().copied().filter(|&cell| cell != first && cell != second).collect();
        for tail in arrangements(&rest) {
            let mut v = vec![[first, second]];
            v.extend(tail);
            out.push(v);
        }
    }
    out
}

/// `separatedCellPairs`.
fn separated_cell_pairs(cells: &[usize], columns: usize, rng: &mut impl FnMut() -> f64) -> Result<Vec<[usize; 2]>, String> {
    let candidates = arrangements(cells);
    let cost = |pairs: &Vec<[usize; 2]>| -> i64 {
        pairs.iter().map(|&[a, b]| (if touches(a, b, columns) { 10 } else { 0 }) + 0.max(3 - distance(a, b, columns))).sum()
    };
    let Some(best_cost) = candidates.iter().map(cost).min() else {
        // TS: `best[pickRngIndex(rng, 0)]!` is undefined and the shuffle throws.
        return crate::unsupported("authored_floors.odd_cells");
    };
    let best: Vec<&Vec<[usize; 2]>> = candidates.iter().filter(|pairs| cost(pairs) == best_cost).collect();
    let chosen = best[pick_rng_index(rng, best.len())].clone();
    let shuffled = shuffle_with_rng(rng, &chosen);
    Ok(shuffled
        .into_iter()
        .map(|pair| {
            let p = shuffle_with_rng(rng, &pair);
            [p[0], p[1]]
        })
        .collect())
}

fn unique_in_order(cells: &[&'static str]) -> Vec<&'static str> {
    let mut out: Vec<&'static str> = Vec::new();
    for &cell in cells {
        if !out.contains(&cell) {
            out.push(cell);
        }
    }
    out
}

/// `authoredFloorLayout(level, runSeed, rulesVersion)`.
pub fn authored_floor_layout(level: f64, run_seed: f64, rules_version: f64) -> Result<Option<AuthoredFloorLayout>, String> {
    let Some(base) = base_layout(level) else { return Ok(None) };
    if rules_version < 50.0 {
        return Ok(Some(base));
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "opening-layout:{}:{}:{}",
        num_to_string(rules_version),
        num_to_string(run_seed),
        num_to_string(level)
    )));
    let attempts = if level == 3.0 { 8192 } else if level == 2.0 { 1024 } else { 256 };
    let columns = base.columns;
    for _ in 0..attempts {
        let cells = shuffle_with_rng(&mut rng, &base.cells);
        let mut split_cells: Option<[usize; 2]> = None;
        let mut valid = true;
        for suit in unique_in_order(&cells) {
            let mut own: Vec<usize> = cells.iter().enumerate().filter(|(_, &s)| s == suit).map(|(i, _)| i).collect();
            if base.split_cells.is_some() && suit == E {
                let isolated: Vec<usize> =
                    own.iter().copied().filter(|&a| !own.iter().any(|&b| touches(a, b, columns))).collect();
                if isolated.len() != 1 {
                    valid = false;
                    break;
                }
                let iso = isolated[0];
                own.retain(|&cell| cell != iso);
                let mut near: Vec<usize> = Vec::new();
                for &cell in &own {
                    if distance(cell, iso, columns) >= 3 {
                        let others: Vec<usize> = own.iter().copied().filter(|&other| other != cell).collect();
                        if separated_cell_pairs(&others, columns, &mut rng)?.iter().all(|&[a, b]| !touches(a, b, columns)) {
                            near.push(cell);
                        }
                    }
                }
                if near.is_empty() {
                    valid = false;
                    break;
                }
                split_cells = Some([near[pick_rng_index(&mut rng, near.len())], iso]);
            }
            if !within_opening_reach(&own, columns) {
                valid = false;
                break;
            }
            let near_cell = split_cells.map(|s| s[0]);
            let free: Vec<usize> = match near_cell {
                Some(nc) if suit == E => own.iter().copied().filter(|&cell| cell != nc).collect(),
                _ => own.clone(),
            };
            if separated_cell_pairs(&free, columns, &mut rng)?.iter().any(|&[a, b]| touches(a, b, columns)) {
                valid = false;
                break;
            }
        }
        if !valid {
            continue;
        }
        let mut edges = 0.0;
        let mut same = 0.0;
        for (a, suit) in cells.iter().enumerate() {
            let right = if a % columns < columns - 1 { Some(a + 1) } else { None };
            for b in [right, Some(a + columns)].into_iter().flatten() {
                if b >= cells.len() {
                    continue;
                }
                edges += 1.0;
                if cells[b] == *suit {
                    same += 1.0;
                }
            }
        }
        let share: f64 = same / edges;
        if share < 0.15 || share > 0.55 {
            continue;
        }
        return Ok(Some(AuthoredFloorLayout { cells, split_cells, ..base }));
    }
    Ok(Some(if level == 3.0 {
        AuthoredFloorLayout { cells: vec![T, M, E, E, E, M, T, M, T, E, E, M, T, E], split_cells: Some([4, 10]), ..base }
    } else {
        base
    }))
}

/// `layAuthoredFloorTiles`.
pub fn lay_authored_floor_tiles(
    tiles: &[Tile],
    layout: &AuthoredFloorLayout,
    run_seed: f64,
    rules_version: f64,
    reserved_pair_keys: &[String],
) -> Result<Option<Vec<Tile>>, String> {
    let mut halves: Vec<(String, usize)> = Vec::new();
    let mut singletons: Vec<Tile> = Vec::new();
    for tile in tiles {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            singletons.push(tile.clone());
            continue;
        }
        match halves.iter_mut().find(|(key, _)| *key == tile.pair_key) {
            Some(entry) => entry.1 += 1,
            None => halves.push((tile.pair_key.clone(), 1)),
        }
    }
    let pair_order: Vec<String> = halves.iter().map(|(key, _)| key.clone()).collect();
    if pair_order.len() != layout.pairs || halves.iter().any(|(_, n)| *n != 2) {
        return Ok(None);
    }
    if layout.cells.len() != layout.pairs * 2 {
        return Ok(None);
    }
    let split: Vec<usize> = layout.split_cells.map(|s| s.to_vec()).unwrap_or_default();
    let mut free_cells_by_suit: Vec<(&'static str, Vec<usize>)> = Vec::new();
    for (cell, &suit) in layout.cells.iter().enumerate() {
        if split.contains(&cell) {
            continue;
        }
        match free_cells_by_suit.iter_mut().find(|(s, _)| *s == suit) {
            Some(entry) => entry.1.push(cell),
            None => free_cells_by_suit.push((suit, vec![cell])),
        }
    }
    if free_cells_by_suit.iter().any(|(_, cells)| cells.len() % 2 != 0) {
        return Ok(None);
    }
    let mut suit_by_pair_key: Vec<(String, &'static str)> = Vec::new();
    let mut cells_by_pair_key: Vec<(String, Vec<usize>)> = Vec::new();
    let mut remaining = pair_order.clone();
    if let Some(split_cells) = layout.split_cells {
        let split_key = remaining.iter().find(|key| !reserved_pair_keys.contains(key)).unwrap_or(&remaining[0]).clone();
        remaining.retain(|key| *key != split_key);
        cells_by_pair_key.push((split_key.clone(), split_cells.to_vec()));
        suit_by_pair_key.push((split_key, layout.cells[split_cells[0]]));
    }
    for (suit, cells) in &free_cells_by_suit {
        let n = (cells.len() / 2).min(remaining.len());
        for key in remaining.drain(..n) {
            suit_by_pair_key.push((key, suit));
        }
    }
    if !remaining.is_empty() {
        return Ok(None);
    }
    if rules_version >= 50.0 {
        let mut rng = mulberry(hash_string_to_seed(&format!(
            "opening-pairs:{}:{}:{}",
            num_to_string(rules_version),
            num_to_string(run_seed),
            num_to_string(layout.level)
        )));
        for (suit, cells) in &free_cells_by_suit {
            let pairs = separated_cell_pairs(cells, layout.columns, &mut rng)?;
            let candidates: Vec<String> = suit_by_pair_key
                .iter()
                .filter(|(key, s)| s == suit && !cells_by_pair_key.iter().any(|(k, _)| k == key))
                .map(|(key, _)| key.clone())
                .collect();
            let keys = shuffle_with_rng(&mut rng, &candidates);
            for (index, key) in keys.into_iter().enumerate() {
                let Some(pair) = pairs.get(index) else {
                    return crate::unsupported("authored_floors.missing_pair");
                };
                cells_by_pair_key.push((key, pair.to_vec()));
            }
        }
    }
    let mut placed: Vec<Option<Tile>> = vec![None; layout.cells.len()];
    for tile in tiles {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        let suit = suit_by_pair_key.iter().find(|(key, _)| *key == tile.pair_key).map(|(_, s)| *s).expect("every key has a suit");
        let cell = match cells_by_pair_key.iter_mut().find(|(key, _)| *key == tile.pair_key) {
            Some((_, own)) => {
                if own.is_empty() { None } else { Some(own.remove(0)) }
            }
            None => free_cells_by_suit
                .iter_mut()
                .find(|(s, _)| *s == suit)
                .and_then(|(_, cells)| if cells.is_empty() { None } else { Some(cells.remove(0)) }),
        };
        let Some(cell) = cell else { return Ok(None) };
        let mut next = tile.clone();
        next.rest.insert("suit".into(), json!(suit));
        placed[cell] = Some(next);
    }
    if placed.iter().any(Option::is_none) {
        return Ok(None);
    }
    let mut out: Vec<Tile> = placed.into_iter().map(Option::unwrap).collect();
    for tile in singletons {
        let mut next = tile.clone();
        if next.suit().is_none() {
            next.rest.insert("suit".into(), json!(layout.cells[0]));
        }
        out.push(next);
    }
    Ok(Some(out))
}
