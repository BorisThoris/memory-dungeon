//! `realm-hold-policy.ts` (with `element-alchemy-rules.ts`'s `elementWouldLand`): frozen and vined cards are held as
//! whole cohorts of at least two pairs, and never the last free pair.

use std::collections::HashMap;

use serde_json::{json, Value};

use crate::board_tile_generation_rules::{is_singleton_utility_pair_key, WILD_PAIR_KEY};
use crate::state::Tile;

pub const MIN_HELD_PAIRS: usize = 2;

#[derive(Clone, Copy, PartialEq)]
enum Hold {
    Frost,
    Vined,
}

fn real(tile: &Tile) -> bool {
    !is_singleton_utility_pair_key(&tile.pair_key) && tile.pair_key != WILD_PAIR_KEY
}

fn frost(tile: &Tile) -> f64 {
    // `tile.frost ?? 0`: a number in practice; anything else compares as NaN would, never above 0.
    tile.rest.get("frost").and_then(Value::as_f64).unwrap_or(0.0)
}

fn has(tile: &Tile, kind: Hold) -> bool {
    match kind {
        Hold::Frost => frost(tile) > 0.0,
        Hold::Vined => tile.rest.get("vined") == Some(&Value::Bool(true)),
    }
}

fn held(tile: &Tile) -> bool {
    has(tile, Hold::Frost) || has(tile, Hold::Vined)
}

fn free_pair(tiles: &[Tile]) -> bool {
    let mut keys: Vec<&str> = Vec::new();
    for tile in tiles {
        if tile.state != "hidden" || held(tile) || !real(tile) {
            continue;
        }
        if keys.contains(&tile.pair_key.as_str()) {
            return true;
        }
        keys.push(&tile.pair_key);
    }
    false
}

/// `elementWouldLand(tile, element)`: the card neither drinks the element (its own) nor puts it out.
pub fn element_would_land(tile: &Tile, element: &str) -> bool {
    let elemental = tile.has("suit") && !is_singleton_utility_pair_key(&tile.pair_key) && tile.pair_key != WILD_PAIR_KEY;
    if !elemental {
        return true;
    }
    let suit = tile.suit().unwrap_or("");
    let neutralizes = match suit {
        "tide" => "ember",
        "ember" => "bone",
        "bone" => "moss",
        "moss" => "tide",
        _ => "",
    };
    suit != element && neutralizes != element
}

/// `reconcileRealmHolds(tiles, columns, before, pinned)`, editing `tiles` in place. Returns nothing: no caller here
/// reads the added and freed lists.
pub fn reconcile_realm_holds(tiles: &mut Vec<Tile>, columns: f64, before: Option<&[Tile]>, pinned: &[String]) {
    let original = tiles.clone();
    let prior: HashMap<&str, &Tile> = before.map(|b| b.iter().map(|t| (t.id.as_str(), t)).collect()).unwrap_or_default();
    let mut pairs: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in tiles.iter().enumerate() {
        if tile.state == "hidden" && real(tile) {
            match pairs.iter_mut().find(|(k, _)| *k == tile.pair_key) {
                Some(entry) => entry.1.push(index),
                None => pairs.push((tile.pair_key.clone(), vec![index])),
            }
        }
    }
    let clear = |tiles: &mut Vec<Tile>, kind: Hold| {
        for tile in tiles.iter_mut() {
            if tile.state != "hidden" || !has(tile, kind) {
                continue;
            }
            match kind {
                Hold::Frost => {
                    tile.rest.remove("frost");
                }
                Hold::Vined => {
                    tile.rest.remove("vined");
                    tile.rest.remove("bloom");
                }
            }
        }
    };
    let established = |kind: Hold| original.iter().any(|t| has(t, kind) && prior.get(t.id.as_str()).is_some_and(|p| has(p, kind)));
    let mut kinds = vec![Hold::Frost, Hold::Vined];
    kinds.sort_by_key(|k| if established(*k) { 0 } else { 1 });
    clear(tiles, Hold::Frost);
    clear(tiles, Hold::Vined);
    let width = columns.max(1.0);
    for kind in kinds {
        let requested: Vec<usize> = original.iter().enumerate().filter(|(_, t)| t.state == "hidden" && has(t, kind)).map(|(i, _)| i).collect();
        if requested.is_empty() {
            continue;
        }
        let fresh = before.is_some() && requested.iter().any(|&c| prior.get(tiles[c].id.as_str()).is_none_or(|p| !has(p, kind)));
        let mut requested_keys: Vec<String> = Vec::new();
        for &c in &requested {
            if !requested_keys.contains(&tiles[c].pair_key) {
                requested_keys.push(tiles[c].pair_key.clone());
            }
        }
        let existing: Vec<f64> = requested
            .iter()
            .filter(|&&c| prior.get(tiles[c].id.as_str()).is_some_and(|p| crate::state::js_truthy(p.rest.get("frost").unwrap_or(&Value::Null))))
            .map(|&c| frost(&original[c]))
            .filter(|n| *n > 0.0)
            .collect();
        let duration = if !existing.is_empty() {
            existing.iter().copied().fold(f64::INFINITY, f64::min)
        } else {
            requested.iter().map(|&c| frost(&original[c])).fold(1.0, f64::max)
        };
        let bloom = requested.iter().any(|&c| original[c].truthy("bloom"));
        let existing_pair = |cells: &[usize], tiles: &[Tile]| {
            cells.iter().all(|&c| prior.get(tiles[c].id.as_str()).is_some_and(|old| has(old, kind) && has(&original[c], kind)))
        };
        let distance = |cells: &[usize]| {
            let mut best = f64::INFINITY;
            for &cell in cells {
                for &from in &requested {
                    let (cell, from) = (cell as f64, from as f64);
                    let d = ((cell / width).floor() - (from / width).floor()).abs() + (cell % width - from % width).abs();
                    best = best.min(d);
                }
            }
            best
        };
        let other = if kind == Hold::Frost { Hold::Vined } else { Hold::Frost };
        let element = if kind == Hold::Frost { "bone" } else { "moss" };
        let mut candidates: Vec<Vec<usize>> = pairs
            .iter()
            .filter(|(_, cells)| {
                cells.len() == 2
                    && cells.iter().all(|&c| {
                        let tile = &tiles[c];
                        let established_other =
                            has(&original[c], other) && (before.is_none() || prior.get(tile.id.as_str()).is_some_and(|p| has(p, other)));
                        !established_other
                            && !pinned.contains(&tile.id)
                            && element_would_land(tile, element)
                            && !has(tile, other)
                            && (fresh || has(&original[c], kind))
                    })
            })
            .map(|(_, cells)| cells.clone())
            .collect();
        let snapshot = tiles.clone();
        candidates.sort_by(|a, b| {
            let ea = existing_pair(a, &snapshot) as i32;
            let eb = existing_pair(b, &snapshot) as i32;
            let ka = requested_keys.contains(&snapshot[a[0]].pair_key) as i32;
            let kb = requested_keys.contains(&snapshot[b[0]].pair_key) as i32;
            (eb - ea).cmp(&0).then((kb - ka).cmp(&0)).then(distance(a).partial_cmp(&distance(b)).unwrap_or(std::cmp::Ordering::Equal))
        });
        let target = if fresh { MIN_HELD_PAIRS.max(requested_keys.len()) } else { candidates.len() };
        let mut chosen = 0;
        for cells in &candidates {
            if chosen >= target {
                break;
            }
            let saved: Vec<Tile> = cells.iter().map(|&c| tiles[c].clone()).collect();
            for &c in cells {
                match kind {
                    Hold::Frost => {
                        tiles[c].rest.insert("frost".into(), json!(duration));
                    }
                    Hold::Vined => {
                        tiles[c].rest.insert("vined".into(), Value::Bool(true));
                        if bloom {
                            tiles[c].rest.insert("bloom".into(), Value::Bool(true));
                        }
                    }
                }
            }
            if free_pair(tiles) {
                chosen += 1;
            } else {
                for (i, &c) in cells.iter().enumerate() {
                    tiles[c] = saved[i].clone();
                }
            }
        }
        if chosen < MIN_HELD_PAIRS {
            clear(tiles, kind);
        }
    }
}
