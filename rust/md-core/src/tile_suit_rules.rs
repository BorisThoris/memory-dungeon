//! `tile-suit-rules.ts`: every tile's element (suit), dealt in clumps around the pinned tiles.

use serde_json::json;

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index, shuffle_with_rng};
use crate::state::Tile;

pub const TILE_SUITS: [&str; 4] = ["ember", "tide", "moss", "bone"];
pub const PAIR_HALF_SEPARATION: i64 = 3;
pub const MIX_MAX_RUN: usize = 4;
pub const MIX_REPAIR_ROUNDS: usize = 4;
pub const SUIT_TARGET_PAIRS: f64 = 3.0;
pub const MIN_PAIRS_FOR_TWO_SUITS: f64 = 6.0;
pub const SCATTERED_SUIT_CEILING: f64 = 3.0;

fn suit_rng(run_seed: f64, level: f64, rules_version: f64, stage: &str) -> impl FnMut() -> f64 {
    mulberry(hash_string_to_seed(&format!(
        "suit:{stage}:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules_version),
        num_to_string(level)
    )))
}

fn suit_of(tile: &Tile) -> &'static str {
    match tile.suit() {
        Some("tide") => "tide",
        Some("moss") => "moss",
        Some("bone") => "bone",
        // `tile.suit ?? TILE_SUITS[0]`: only null/absent fall back; any other string would be a new element.
        _ => "ember",
    }
}

/// `assignSuitsToTiles`.
pub fn assign_suits_to_tiles(tiles: &[Tile], run_seed: f64, level: f64, rules_version: f64, suit_count: f64) -> Vec<Tile> {
    let mut rng = suit_rng(run_seed, level, rules_version, "assign");
    let mut pair_keys: Vec<String> = Vec::new();
    for tile in tiles {
        if !pair_keys.contains(&tile.pair_key) {
            pair_keys.push(tile.pair_key.clone());
        }
    }
    let dealt = shuffle_with_rng(&mut rng, &pair_keys);
    let width = (TILE_SUITS.len() as f64).min(suit_count.floor()).max(1.0) as usize;
    let palette = &TILE_SUITS[..width];
    tiles
        .iter()
        .map(|tile| {
            let index = dealt.iter().position(|key| *key == tile.pair_key).expect("dealt holds every key");
            let mut next = tile.clone();
            next.rest.insert("suit".into(), json!(palette[index % palette.len()]));
            next
        })
        .collect()
}

fn orthogonal_neighbours(index: usize, columns: usize, total: usize) -> Vec<usize> {
    let row = index / columns;
    let col = index % columns;
    let mut out = Vec::with_capacity(4);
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

pub fn mix_max_run_for_suits(suit_count: usize) -> usize {
    if suit_count <= 2 { MIX_MAX_RUN * 2 } else { MIX_MAX_RUN }
}

/// `dealTilesInClumps` with `isLayoutPinnedTile`. Tiles are named by their index in `loose` (TS compares objects).
pub fn deal_tiles_in_clumps(tiles: &[Tile], columns: usize, run_seed: f64, level: f64, rules_version: f64) -> Vec<Tile> {
    let total = tiles.len();
    if total == 0 || columns == 0 {
        return tiles.to_vec();
    }
    let mut rng = suit_rng(run_seed, level, rules_version, "deal");
    let mut pinned_at: Vec<(usize, &Tile)> = Vec::new();
    let mut loose: Vec<&Tile> = Vec::new();
    for (index, tile) in tiles.iter().enumerate() {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            pinned_at.push((index, tile));
        } else {
            loose.push(tile);
        }
    }
    if loose.is_empty() {
        return tiles.to_vec();
    }
    let quota = |suit: &str| loose.iter().filter(|tile| suit_of(tile) == suit).count();
    let suits: Vec<&'static str> = TILE_SUITS.iter().copied().filter(|suit| quota(suit) > 0).collect();

    let mut cell_suit: Vec<Option<&'static str>> = vec![None; total];
    let open_cells: Vec<usize> = (0..total).filter(|cell| !pinned_at.iter().any(|(i, _)| i == cell)).collect();
    let mut bag: Vec<&'static str> = Vec::new();
    for &suit in &suits {
        for _ in 0..quota(suit) {
            bag.push(suit);
        }
    }
    let shuffled_bag = shuffle_with_rng(&mut rng, &bag);
    for (index, cell) in shuffle_with_rng(&mut rng, &open_cells).into_iter().enumerate() {
        if let Some(&suit) = shuffled_bag.get(index) {
            cell_suit[cell] = Some(suit);
        }
    }

    let run_at = |cell_suit: &Vec<Option<&'static str>>, cell: usize| -> Vec<usize> {
        let Some(suit) = cell_suit[cell] else { return vec![] };
        let mut seen = vec![cell];
        let mut stack = vec![cell];
        let mut run = Vec::new();
        while let Some(current) = stack.pop() {
            run.push(current);
            for neighbour in orthogonal_neighbours(current, columns, total) {
                if seen.contains(&neighbour) || cell_suit[neighbour] != Some(suit) {
                    continue;
                }
                seen.push(neighbour);
                stack.push(neighbour);
            }
        }
        run
    };
    let run_size_at = |cell_suit: &Vec<Option<&'static str>>, cell: usize| run_at(cell_suit, cell).len();

    let max_run = mix_max_run_for_suits(suits.len());
    for _round in 0..MIX_REPAIR_ROUNDS {
        let mut repaired = false;
        for &cell in &open_cells {
            let Some(suit) = cell_suit[cell] else { continue };
            if run_at(&cell_suit, cell).len() <= max_run {
                continue;
            }
            let filtered: Vec<usize> = open_cells
                .iter()
                .copied()
                .filter(|&other| matches!(cell_suit[other], Some(os) if os != suit) && run_size_at(&cell_suit, other) <= max_run)
                .collect();
            let candidates = shuffle_with_rng(&mut rng, &filtered);
            for other in candidates {
                let other_suit = cell_suit[other].expect("candidate has a suit");
                cell_suit[cell] = Some(other_suit);
                cell_suit[other] = Some(suit);
                if run_size_at(&cell_suit, cell) <= max_run && run_size_at(&cell_suit, other) <= max_run {
                    repaired = true;
                    break;
                }
                cell_suit[cell] = Some(suit);
                cell_suit[other] = Some(other_suit);
            }
        }
        if !repaired {
            break;
        }
    }

    // `out` holds loose indices (Some(i)) or a pinned tile's own index (Pinned).
    #[derive(Clone, Copy, PartialEq)]
    enum Slot {
        Empty,
        Pinned,
        Loose(usize),
    }
    let mut out: Vec<Slot> = vec![Slot::Empty; total];
    for (index, _) in &pinned_at {
        out[*index] = Slot::Pinned;
    }
    let mut placed = vec![false; loose.len()];
    let grid_distance = |a: usize, b: usize| -> i64 {
        ((a / columns) as i64 - (b / columns) as i64).abs() + ((a % columns) as i64 - (b % columns) as i64).abs()
    };
    for &suit in &suits {
        let cells: Vec<usize> = cell_suit.iter().enumerate().filter(|(_, s)| **s == Some(suit)).map(|(i, _)| i).collect();
        let own_src: Vec<usize> = (0..loose.len()).filter(|&i| suit_of(loose[i]) == suit).collect();
        let own = shuffle_with_rng(&mut rng, &own_src);
        let mut by_pair: Vec<(String, Vec<usize>)> = Vec::new();
        for &t in &own {
            let key = &loose[t].pair_key;
            match by_pair.iter_mut().find(|(k, _)| k == key) {
                Some(entry) => entry.1.push(t),
                None => by_pair.push((key.clone(), vec![t])),
            }
        }
        let whole_pairs: Vec<Vec<usize>> = by_pair.iter().filter(|(_, h)| h.len() == 2).map(|(_, h)| h.clone()).collect();
        let rest: Vec<usize> = by_pair.iter().filter(|(_, h)| h.len() != 2).flat_map(|(_, h)| h.clone()).collect();
        let mut free = cells.clone();
        for halves in &whole_pairs {
            if free.is_empty() {
                break;
            }
            let a = free.remove(pick_rng_index(&mut rng, free.len()));
            out[a] = Slot::Loose(halves[0]);
            placed[halves[0]] = true;
            if free.is_empty() {
                break;
            }
            let apart: Vec<usize> =
                free.iter().enumerate().filter(|(_, &cell)| grid_distance(a, cell) >= PAIR_HALF_SEPARATION).map(|(i, _)| i).collect();
            let mut farthest = 0;
            for (index, &cell) in free.iter().enumerate() {
                if grid_distance(a, cell) > grid_distance(a, free[farthest]) {
                    farthest = index;
                }
            }
            let take = if !apart.is_empty() { apart[pick_rng_index(&mut rng, apart.len())] } else { farthest };
            let b = free.remove(take);
            out[b] = Slot::Loose(halves[1]);
            placed[halves[1]] = true;
        }
        for &t in &rest {
            if free.is_empty() {
                break;
            }
            let c = free.remove(pick_rng_index(&mut rng, free.len()));
            out[c] = Slot::Loose(t);
            placed[t] = true;
        }

        // The repair pass: `cellOf` in the order of `cells`.
        let mut cell_of: Vec<(usize, usize)> = Vec::new(); // (loose index, cell)
        for &cell in &cells {
            if let Slot::Loose(t) = out[cell] {
                cell_of.push((t, cell));
            }
        }
        let lookup = |cell_of: &Vec<(usize, usize)>, t: usize| cell_of.iter().find(|(x, _)| *x == t).map(|(_, c)| *c);
        let separation = |cell_of: &Vec<(usize, usize)>, halves: &[usize]| -> f64 {
            let a = halves.first().and_then(|&x| lookup(cell_of, x));
            let b = halves.get(1).and_then(|&y| lookup(cell_of, y));
            match (a, b) {
                (Some(a), Some(b)) => grid_distance(a, b) as f64,
                _ => f64::INFINITY,
            }
        };
        let keys_in_order: Vec<usize> = cell_of.iter().map(|(t, _)| *t).collect();
        for halves in &whole_pairs {
            if separation(&cell_of, halves) >= PAIR_HALF_SEPARATION as f64 {
                continue;
            }
            let moving = halves[1];
            for candidate in shuffle_with_rng(&mut rng, &keys_in_order) {
                if candidate == halves[0] || candidate == moving {
                    continue;
                }
                let candidate_pair: Vec<usize> = by_pair
                    .iter()
                    .find(|(k, _)| *k == loose[candidate].pair_key)
                    .map(|(_, h)| h.clone())
                    .unwrap_or_default();
                let before = separation(&cell_of, halves).min(separation(&cell_of, &candidate_pair));
                swap(&mut out, &mut cell_of, moving, candidate);
                let after = separation(&cell_of, halves).min(separation(&cell_of, &candidate_pair));
                if after <= before {
                    swap(&mut out, &mut cell_of, moving, candidate);
                    continue;
                }
                if separation(&cell_of, halves) >= PAIR_HALF_SEPARATION as f64 {
                    break;
                }
            }
        }
        fn swap(out: &mut [Slot], cell_of: &mut [(usize, usize)], one: usize, other: usize) {
            let a = cell_of.iter().find(|(t, _)| *t == one).expect("placed").1;
            let b = cell_of.iter().find(|(t, _)| *t == other).expect("placed").1;
            out[a] = Slot::Loose(other);
            out[b] = Slot::Loose(one);
            for entry in cell_of.iter_mut() {
                if entry.0 == one {
                    entry.1 = b;
                } else if entry.0 == other {
                    entry.1 = a;
                }
            }
        }
    }
    let mut leftovers: Vec<usize> = (0..loose.len()).filter(|&i| !placed[i]).collect();
    for slot in out.iter_mut() {
        if leftovers.is_empty() {
            break;
        }
        if *slot == Slot::Empty {
            *slot = Slot::Loose(leftovers.remove(0));
        }
    }
    out.iter()
        .enumerate()
        .map(|(index, slot)| match slot {
            Slot::Loose(t) => loose[*t].clone(),
            _ => tiles[index].clone(),
        })
        .collect()
}

pub fn suit_deal_profile(floor_archetype_id: Option<&str>) -> &'static str {
    match floor_archetype_id {
        Some("speed_trial" | "trap_hall" | "rush_recall") => "scattered",
        Some("spotlight_hunt" | "breather") => "two_suit",
        _ => "clumped",
    }
}

fn breakable_pair_count(tiles: &[Tile]) -> f64 {
    let mut halves: Vec<(&str, usize)> = Vec::new();
    for tile in tiles {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1 += 1,
            None => halves.push((&tile.pair_key, 1)),
        }
    }
    halves.iter().filter(|(_, n)| *n == 2).count() as f64
}

pub fn suit_count_for_pairs(pairs: f64) -> f64 {
    let count = pairs.max(0.0);
    let floor: f64 = if count >= MIN_PAIRS_FOR_TWO_SUITS { 2.0 } else { 1.0 };
    floor.max((TILE_SUITS.len() as f64).min((count / SUIT_TARGET_PAIRS).ceil()))
}

pub fn suit_count_for_deal(profile: &str, pairs: f64) -> f64 {
    let ceiling = if profile == "two_suit" || profile == "scattered" { SCATTERED_SUIT_CEILING } else { TILE_SUITS.len() as f64 };
    ceiling.min(suit_count_for_pairs(pairs))
}

/// `dealBoardSuits`.
pub fn deal_board_suits(tiles: &[Tile], columns: usize, run_seed: f64, level: f64, rules_version: f64, profile: &str) -> Vec<Tile> {
    let suit_count = suit_count_for_deal(profile, breakable_pair_count(tiles));
    deal_tiles_in_clumps(&assign_suits_to_tiles(tiles, run_seed, level, rules_version, suit_count), columns, run_seed, level, rules_version)
}
