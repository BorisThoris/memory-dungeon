//! `match-rule-rules.ts`: the deal of a floor's match rule (`dealMatchRule`: Opposites, Triples, Sequences, Element pairs).
//! Which floor takes which rule (`matchRuleFor`) stays in `next_floor_transition_rules.rs`.

use serde_json::{json, Value};

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{Board, Tile};

pub const THREES_KEEP_RECIPES_FROM: f64 = 99.0;

fn opposite_suit(suit: &str) -> Option<&'static str> {
    match suit {
        "ember" => Some("tide"),
        "tide" => Some("ember"),
        "moss" => Some("bone"),
        "bone" => Some("moss"),
        _ => None,
    }
}

fn group_by_key(board: &Board, keep: impl Fn(&Tile) -> bool) -> Vec<(String, Vec<usize>)> {
    let mut halves: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if !keep(tile) {
            continue;
        }
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(index),
            None => halves.push((tile.pair_key.clone(), vec![index])),
        }
    }
    halves
}

fn seed_text(run_seed: f64, level: f64) -> String {
    format!("{}:{}", num_to_string(run_seed), num_to_string(level))
}

/// `dealOpposites`.
pub fn deal_opposites(mut board: Board, run_seed: f64) -> Result<Board, String> {
    let mut rng = mulberry(hash_string_to_seed(&format!("opposites:{}", seed_text(run_seed, board.level))));
    let halves = group_by_key(&board, |tile| {
        tile.has("suit") && !is_singleton_utility_pair_key(&tile.pair_key) && !tile.has("mask") && !tile.has("turncoat") && !tile.has("shownSuit")
    });
    let mut dealt = 0;
    for (_, indices) in &halves {
        if indices.len() != 2 {
            continue;
        }
        let index = indices[pick_rng_index(&mut rng, 2)];
        let suit = board.tiles[index].suit().unwrap_or("");
        let Some(shown) = opposite_suit(suit) else { return crate::unsupported("match_rule.opposites.suit") };
        board.tiles[index].rest.insert("shownSuit".into(), json!(shown));
        dealt += 1;
    }
    if dealt > 0 {
        board.rest.insert("matchRule".into(), json!("opposites"));
    }
    Ok(board)
}

/// `isElementPairable`.
fn is_element_pairable(board: &Board, tile: &Tile) -> bool {
    tile.has("suit")
        && !is_singleton_utility_pair_key(&tile.pair_key)
        && !tile.has("mask")
        && !tile.has("shownSuit")
        && !tile.has("turncoat")
        && !tile.has("hourglass")
        && !tile.truthy("wanderer")
        && !tile.truthy("sleeper")
        && !tile.has("findableKind")
        && ["cursedPairKey", "wardPairKey", "bountyPairKey"].iter().all(|k| board.str(k) != Some(tile.pair_key.as_str()))
}

/// `dealTriples`: `None` when the board is handed back as it was.
pub fn deal_triples(board: &Board, run_seed: f64, keep: &[String]) -> Option<Board> {
    let mut rng = mulberry(hash_string_to_seed(&format!("triples:{}", seed_text(run_seed, board.level))));
    let halves = group_by_key(board, |tile| {
        let marked = ["frost", "vined", "snowed", "fuse", "rime", "seeded"].iter().any(|k| tile.truthy(k));
        tile.state == "hidden" && !tile.has("tileTraitKind") && !marked && is_element_pairable(board, tile)
    });
    let mut pool: Vec<(String, Vec<usize>)> = halves
        .into_iter()
        .filter(|(key, indices)| !keep.contains(key) && indices.len() == 2 && board.tiles.iter().filter(|t| &t.pair_key == key).count() == 2)
        .collect();
    let mut i = pool.len();
    while i > 1 {
        i -= 1;
        let j = pick_rng_index(&mut rng, i + 1);
        pool.swap(i, j);
    }
    let groups = (if pool.len() >= 3 { 1 } else { 0 }).max(pool.len() / 6);
    if groups == 0 {
        return None;
    }
    let mut tiles = board.tiles.clone();
    let mut triple_keys: Vec<String> = Vec::new();
    for g in 0..groups {
        let (key_a, a) = &pool[g * 3];
        let (key_b, b) = &pool[g * 3 + 1];
        let (_, given) = &pool[g * 3 + 2];
        for (index, from) in [(given[0], a[0]), (given[1], b[0])] {
            let source = tiles[from].clone();
            let target = &mut tiles[index];
            target.pair_key = source.pair_key.clone();
            // `{ ...tile, symbol: source.symbol, ... }`: a field the source lacks is undefined, which JSON drops.
            for field in ["symbol", "label", "suit", "edition", "atomicVariant"] {
                match source.rest.get(field) {
                    Some(v) => {
                        target.rest.insert(field.into(), v.clone());
                    }
                    None => {
                        target.rest.remove(field);
                    }
                }
            }
        }
        triple_keys.push(key_a.clone());
        triple_keys.push(key_b.clone());
    }
    for tile in tiles.iter_mut() {
        if triple_keys.contains(&tile.pair_key) {
            tile.rest.insert("three".into(), Value::Bool(true));
        }
    }
    let mut dealt = board.clone();
    dealt.tiles = tiles;
    let pair_count = board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(f64::NAN);
    dealt.rest.insert("tripleKeys".into(), json!(triple_keys));
    dealt.rest.insert("pairCount".into(), json!(pair_count - groups as f64));
    dealt.rest.insert("matchRule".into(), json!("triples"));
    Some(dealt)
}

/// `dealSequences`.
pub fn deal_sequences(board: &Board, run_seed: f64, keep: &[String]) -> Option<Board> {
    let mut dealt = deal_triples(board, run_seed, keep)?;
    let mut rng = mulberry(hash_string_to_seed(&format!("sequences:{}", seed_text(run_seed, board.level))));
    let keys: Vec<String> = dealt.rest.get("tripleKeys").and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()).unwrap_or_default();
    let mut places: Vec<(String, Vec<f64>)> = Vec::new();
    for key in keys {
        let mut order = vec![1.0, 2.0, 3.0];
        let mut i = order.len();
        while i > 1 {
            i -= 1;
            let j = pick_rng_index(&mut rng, i + 1);
            order.swap(i, j);
        }
        match places.iter_mut().find(|(k, _)| *k == key) {
            Some(entry) => entry.1 = order,
            None => places.push((key, order)),
        }
    }
    for tile in dealt.tiles.iter_mut() {
        if let Some((_, order)) = places.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            if !order.is_empty() {
                let seq = order.remove(0);
                tile.rest.insert("seq".into(), json!(seq));
            } else {
                // `order.shift()!` on an empty order is undefined: the spread writes no key.
                tile.rest.remove("seq");
            }
        }
    }
    dealt.rest.insert("matchRule".into(), json!("sequences"));
    Some(dealt)
}

/// `dealMatchRule`.
pub fn deal_match_rule(board: Board, rule: Option<&str>, run_seed: f64, keep: &[String]) -> Result<Board, String> {
    let beneath = board.rest.get("beneath").and_then(Value::as_array).is_some_and(|cards| cards.iter().any(|c| !c.is_null()));
    match rule {
        None => Ok(board),
        // A floor dealt two decks deep keeps a partner beneath: it takes Opposites instead.
        Some(_) if beneath => deal_opposites(board, run_seed),
        Some("opposites") => deal_opposites(board, run_seed),
        Some(rule @ ("triples" | "sequences")) => {
            let dealt = if rule == "sequences" { deal_sequences(&board, run_seed, keep) } else { deal_triples(&board, run_seed, keep) };
            match dealt {
                Some(b) => Ok(b),
                None => deal_opposites(board, run_seed),
            }
        }
        Some(_) => {
            let mut board = board;
            board.rest.insert("matchRule".into(), json!("element_pairs"));
            Ok(board)
        }
    }
}
