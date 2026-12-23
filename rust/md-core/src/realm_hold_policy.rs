//! `realm-hold-policy.ts`: frozen and vined cards are held as whole cohorts of at least two pairs, and never the last
//! free pair.

use std::collections::{HashMap, HashSet};

use serde_json::{json, Value};

use crate::common::uniq;
use crate::element_alchemy_rules::element_would_land;
use crate::state::{js_truthy, Tile};
use crate::tile_identity::{is_singleton_utility_pair_key, is_wild_pair_key};

pub const MIN_HELD_PAIRS: usize = 2;

fn frost_of(tile: &Tile) -> Option<&Value> {
    tile.rest.get("frost").filter(|v| !v.is_null())
}

pub fn vined(tile: &Tile) -> bool {
    tile.rest.get("vined") == Some(&Value::Bool(true))
}

/// `(tile.frost ?? 0) > 0`, compared as JS compares (a non-number reads through `>`; only numbers occur).
fn frost_positive(tile: &Tile) -> bool {
    frost_of(tile).and_then(Value::as_f64).is_some_and(|f| f > 0.0)
}

#[derive(Clone, Copy, PartialEq)]
pub(crate) enum Hold {
    Frost,
    Vined,
}

pub(crate) fn has_hold(tile: &Tile, kind: Hold) -> bool {
    match kind {
        Hold::Frost => frost_positive(tile),
        Hold::Vined => vined(tile),
    }
}

pub fn held(tile: &Tile) -> bool {
    frost_positive(tile) || vined(tile)
}

fn real_for_holds(tile: &Tile) -> bool {
    !is_singleton_utility_pair_key(&tile.pair_key) && !is_wild_pair_key(&tile.pair_key)
}

fn free_pair(tiles: &[Tile]) -> bool {
    let mut keys: HashSet<&str> = HashSet::new();
    for tile in tiles {
        if tile.state != "hidden" || held(tile) || !real_for_holds(tile) {
            continue;
        }
        if !keys.insert(&tile.pair_key) {
            return true;
        }
    }
    false
}

pub struct HoldResult {
    pub added: Vec<String>,
    pub freed: Vec<String>,
}

/// `reconcileRealmHolds` (realm-hold-policy.ts). Tiles are compared by their hold fields, which is what the TS
/// identity restore at its end amounts to; `dirty` marks a tile replaced.
pub fn reconcile_realm_holds_tracked(tiles: &mut Vec<Tile>, dirty: &mut [bool], columns: f64, before: Option<&[Tile]>, pinned: &[String]) -> HoldResult {
    // Nothing face down is held: no hold to clear, spread or free (the common turn, and every turn off a realm).
    if !tiles.iter().any(|t| t.state == "hidden" && held(t)) {
        return HoldResult { added: Vec::new(), freed: Vec::new() };
    }
    let original: Vec<Tile> = tiles.clone();
    let original_dirty: Vec<bool> = dirty.to_vec();
    // Maps for lookup only: what is iterated keeps the board's order.
    let mut before_by_id: HashMap<&str, &Tile> = HashMap::new();
    for tile in before.unwrap_or_default() {
        before_by_id.entry(&tile.id).or_insert(tile);
    }
    let prior = |id: &str| before_by_id.get(id).copied();
    let mut pairs: Vec<(String, Vec<usize>)> = Vec::new();
    let mut pair_slot: HashMap<String, usize> = HashMap::new();
    for (index, tile) in tiles.iter().enumerate() {
        if tile.state == "hidden" && real_for_holds(tile) {
            if let Some(&slot) = pair_slot.get(&tile.pair_key) {
                pairs[slot].1.push(index);
            } else {
                pair_slot.insert(tile.pair_key.clone(), pairs.len());
                pairs.push((tile.pair_key.clone(), vec![index]));
            }
        }
    }
    let clear = |tiles: &mut Vec<Tile>, kind: Hold| {
        for tile in tiles.iter_mut() {
            if tile.state != "hidden" || !has_hold(tile, kind) {
                continue;
            }
            match kind {
                Hold::Frost => {
                    tile.rest.shift_remove("frost");
                }
                Hold::Vined => {
                    tile.rest.shift_remove("vined");
                    tile.rest.shift_remove("bloom");
                }
            }
        }
    };
    let established = |kind: Hold| original.iter().any(|t| has_hold(t, kind) && prior(&t.id).is_some_and(|p| has_hold(p, kind)));
    let mut kinds = vec![Hold::Frost, Hold::Vined];
    // `kinds.sort((a, b) => Number(est(b)) - Number(est(a)))`: stable, established first.
    kinds.sort_by_key(|k| -(established(*k) as i32));
    clear(tiles, Hold::Frost);
    clear(tiles, Hold::Vined);
    for kind in kinds {
        let requested: Vec<usize> =
            original.iter().enumerate().filter(|(_, t)| t.state == "hidden" && has_hold(t, kind)).map(|(i, _)| i).collect();
        if requested.is_empty() {
            continue;
        }
        let fresh = before.is_some()
            && requested.iter().any(|&cell| prior(&tiles[cell].id).map_or(true, |p| !has_hold(p, kind)));
        let requested_keys: Vec<String> = uniq(requested.iter().map(|&c| tiles[c].pair_key.clone()));
        let existing_durations: Vec<f64> = requested
            .iter()
            .filter(|&&cell| prior(&tiles[cell].id).is_some_and(|p| frost_of(p).is_some_and(js_truthy)))
            .map(|&cell| frost_of(&original[cell]).and_then(Value::as_f64).unwrap_or(0.0))
            .filter(|n| *n > 0.0)
            .collect();
        let duration = if !existing_durations.is_empty() {
            existing_durations.iter().cloned().fold(f64::INFINITY, f64::min)
        } else {
            requested.iter().map(|&c| frost_of(&original[c]).and_then(Value::as_f64).unwrap_or(0.0)).fold(1.0, f64::max)
        };
        let bloom = requested.iter().any(|&c| original[c].truthy("bloom"));
        let width = columns.max(1.0);
        let other = if kind == Hold::Frost { Hold::Vined } else { Hold::Frost };
        let existing_pair = |tiles: &Vec<Tile>, cells: &[usize]| {
            cells.iter().all(|&cell| {
                prior(&tiles[cell].id).is_some_and(|old| has_hold(old, kind)) && has_hold(&original[cell], kind)
            })
        };
        let distance = |cells: &[usize]| {
            let mut best = f64::INFINITY;
            for &cell in cells {
                for &from in &requested {
                    let d = ((cell as f64 / width).floor() - (from as f64 / width).floor()).abs()
                        + ((cell as f64 % width) - (from as f64 % width)).abs();
                    best = best.min(d);
                }
            }
            best
        };
        let element = if kind == Hold::Frost { "bone" } else { "moss" };
        let mut candidates: Vec<Vec<usize>> = pairs
            .iter()
            .map(|(_, cells)| cells.clone())
            .filter(|cells| {
                cells.len() == 2
                    && cells.iter().all(|&cell| {
                        let tile = &tiles[cell];
                        let established_other = has_hold(&original[cell], other)
                            && (before.is_none() || prior(&tile.id).is_some_and(|p| has_hold(p, other)));
                        !established_other
                            && !pinned.contains(&tile.id)
                            && element_would_land(tile, element)
                            && !has_hold(tile, other)
                            && (fresh || has_hold(&original[cell], kind))
                    })
            })
            .collect();
        {
            let snapshot = tiles.clone();
            candidates.sort_by(|a, b| {
                let ka = (existing_pair(&snapshot, b) as i32) - (existing_pair(&snapshot, a) as i32);
                if ka != 0 {
                    return ka.cmp(&0);
                }
                let kb = (requested_keys.contains(&snapshot[b[0]].pair_key) as i32)
                    - (requested_keys.contains(&snapshot[a[0]].pair_key) as i32);
                if kb != 0 {
                    return kb.cmp(&0);
                }
                distance(a).partial_cmp(&distance(b)).unwrap_or(std::cmp::Ordering::Equal)
            });
        }
        let target = if fresh { MIN_HELD_PAIRS.max(requested_keys.len()) } else { candidates.len() };
        let mut chosen = 0;
        for cells in &candidates {
            if chosen >= target {
                break;
            }
            let saved: Vec<Tile> = cells.iter().map(|&c| tiles[c].clone()).collect();
            for &cell in cells {
                match kind {
                    Hold::Frost => {
                        tiles[cell].rest.insert("frost".into(), json!(duration));
                    }
                    Hold::Vined => {
                        tiles[cell].rest.insert("vined".into(), json!(true));
                        if bloom {
                            tiles[cell].rest.insert("bloom".into(), json!(true));
                        }
                    }
                }
            }
            if free_pair(tiles) {
                chosen += 1;
            } else {
                for (i, &cell) in cells.iter().enumerate() {
                    tiles[cell] = saved[i].clone();
                }
            }
        }
        if chosen < MIN_HELD_PAIRS {
            clear(tiles, kind);
        }
    }
    // Identity restore: a tile whose frost, vined and bloom are as they were is the tile it was.
    for (index, tile) in tiles.iter_mut().enumerate() {
        let old = &original[index];
        let same = tile.rest.get("frost") == old.rest.get("frost")
            && tile.rest.get("vined") == old.rest.get("vined")
            && tile.rest.get("bloom") == old.rest.get("bloom");
        if same {
            *tile = old.clone();
            dirty[index] = original_dirty[index];
        } else {
            dirty[index] = true;
        }
    }
    HoldResult {
        added: tiles.iter().zip(&original).filter(|(t, o)| held(t) && !held(o)).map(|(t, _)| t.id.clone()).collect(),
        freed: tiles.iter().zip(&original).filter(|(t, o)| !held(t) && held(o)).map(|(t, _)| t.id.clone()).collect(),
    }
}

/// `reconcileRealmHolds(tiles, columns, before, pinned)` where the caller reads neither list nor which tiles changed.
pub fn reconcile_realm_holds(tiles: &mut Vec<Tile>, columns: f64, before: Option<&[Tile]>, pinned: &[String]) {
    let mut dirty = vec![false; tiles.len()];
    reconcile_realm_holds_tracked(tiles, &mut dirty, columns, before, pinned);
}
