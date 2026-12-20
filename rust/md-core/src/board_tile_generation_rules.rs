//! `board-tile-generation-rules.ts` (with `curio-rules.ts`'s `curioReplacesGlint`): a floor's tiles before suits.

use serde_json::{json, Map, Value};

use crate::jsmath::num_to_string;
use crate::rng::{derive_level_tile_rng_seed, hash_string_to_seed, mulberry, pick_rng_index, shuffle_with_rng};
use crate::state::Tile;
use crate::tile_symbol_catalog::get_symbol_set_for_level;

pub const WILD_PAIR_KEY: &str = "__wild__";
const PICKUP_BASELINE_RULES_VERSION: f64 = 8.0;
pub const CURIO_RULES_VERSION: f64 = 66.0;
pub const CURIO_FROM_FLOOR: f64 = 2.0;
pub const CURIO_GLINT_SHARE: f64 = 0.2;

/// `isSingletonUtilityPairKey`.
pub fn is_singleton_utility_pair_key(pair_key: &str) -> bool {
    pair_key == WILD_PAIR_KEY
}

/// `atomicVariantForPairKey`: `(h * 31 + code) | 0` over UTF-16 units, then `Math.abs(h) % 8`.
pub fn atomic_variant_for_pair_key(pair_key: &str) -> f64 {
    let mut h: i32 = 0;
    for unit in pair_key.encode_utf16() {
        h = h.wrapping_mul(31).wrapping_add(unit as i32);
    }
    ((h as i64).abs() % 8) as f64
}

/// Unique pair keys in first-seen order, without the singleton utilities.
pub fn real_pair_keys(tiles: &[Tile]) -> Vec<String> {
    let mut keys: Vec<String> = Vec::new();
    for tile in tiles {
        if !is_singleton_utility_pair_key(&tile.pair_key) && !keys.contains(&tile.pair_key) {
            keys.push(tile.pair_key.clone());
        }
    }
    keys
}

/// `pickCursedPairKey`.
pub fn pick_cursed_pair_key(tiles: &[Tile], run_seed: f64, rules_version: f64, level: f64) -> Option<String> {
    let real_keys = real_pair_keys(tiles);
    if real_keys.len() < 2 {
        return None;
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "cursed:{}:{}:{}",
        num_to_string(rules_version),
        num_to_string(run_seed),
        num_to_string(level)
    )));
    let index = pick_rng_index(&mut rng, real_keys.len());
    real_keys.get(index).cloned()
}

fn tile(id: String, pair_key: String, fields: Value) -> Tile {
    let rest: Map<String, Value> = match fields {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    Tile { id, pair_key, state: "hidden".into(), rest }
}

/// `createTiles` (the soak's English labels).
pub fn create_tiles(level: f64, pair_count: f64, run_seed: f64, rules_version: f64, include_wild_tile: bool) -> Vec<Tile> {
    let mut rng = mulberry(derive_level_tile_rng_seed(run_seed as u32, level as u32, rules_version as u32));
    let source = get_symbol_set_for_level(level);
    let count = pair_count as usize;
    let mut pairs: Vec<Tile> = Vec::with_capacity(count * 2 + 1);
    for index in 0..count {
        let entry = &source[index % source.len()];
        let pair_key = format!("{}-{}", num_to_string(level), index);
        let atomic_variant = atomic_variant_for_pair_key(&pair_key);
        let edition = if count > source.len() { Some(index as f64 + 1.0) } else { None };
        for half in ["A", "B"] {
            let mut fields = json!({
                "symbol": entry.symbol,
                "label": match edition { None => entry.label.clone(), Some(e) => format!("{} {}", entry.label, num_to_string(e)) },
                "atomicVariant": atomic_variant,
            });
            if let Some(e) = edition {
                fields["edition"] = json!(e);
            }
            pairs.push(tile(format!("{pair_key}-{half}"), pair_key.clone(), fields));
        }
    }
    if include_wild_tile {
        pairs.push(tile(
            format!("{}-wild", num_to_string(level)),
            WILD_PAIR_KEY.into(),
            json!({ "symbol": "?", "label": "Wild", "atomicVariant": 0 }),
        ));
    }
    shuffle_with_rng(&mut rng, &pairs)
}

/// `countFindablePairs`.
pub fn count_findable_pairs(tiles: &[Tile]) -> f64 {
    let mut keys: Vec<&str> = Vec::new();
    for tile in tiles {
        if tile.has("findableKind") && !keys.contains(&tile.pair_key.as_str()) {
            keys.push(&tile.pair_key);
        }
    }
    keys.len() as f64
}

/// `pickFindableKind`: rows score_glint 80, meteor_shard 20 (the curio row weighs 0 and is filtered out).
fn pick_findable_kind(roll: f64) -> &'static str {
    let rows = [("score_glint", 80.0), ("meteor_shard", 20.0)];
    let total = 100.0;
    let mut cursor = roll * total;
    for (id, weight) in rows {
        if cursor < weight {
            return id;
        }
        cursor -= weight;
    }
    "meteor_shard"
}

/// `curioReplacesGlint` (`curio-rules.ts`).
pub fn curio_replaces_glint(run_seed: f64, rules_version: f64, level: f64, pair_key: &str) -> bool {
    rules_version >= CURIO_RULES_VERSION
        && level >= CURIO_FROM_FLOOR
        && mulberry(hash_string_to_seed(&format!(
            "curio:{}:{}:{}:{}",
            num_to_string(rules_version),
            num_to_string(run_seed),
            num_to_string(level),
            pair_key
        )))() < CURIO_GLINT_SHARE
}

/// `assignFindableKindsToTiles`.
pub fn assign_findable_kinds_to_tiles(
    tiles: Vec<Tile>,
    mutators: &[String],
    run_seed: f64,
    rules_version: f64,
    level: f64,
) -> Vec<Tile> {
    let eligible_keys = real_pair_keys(&tiles);
    if eligible_keys.is_empty() {
        return tiles;
    }
    let findables_floor = mutators.iter().any(|m| m == "findables_floor");
    let legacy = rules_version < PICKUP_BASELINE_RULES_VERSION;
    if legacy && !findables_floor {
        return tiles;
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "findables:{}:{}:{}",
        num_to_string(rules_version),
        num_to_string(run_seed),
        num_to_string(level)
    )));
    let mut target: f64;
    if legacy {
        let roll = rng();
        target = if roll < 0.2 { 0.0 } else if roll < 0.7 { 1.0 } else { 2.0 };
    } else if findables_floor {
        target = 2.0;
    } else if level <= 3.0 {
        target = 1.0;
    } else {
        target = if rng() < 0.5 { 1.0 } else { 2.0 };
    }
    if rules_version >= 60.0 && eligible_keys.len() > 24 {
        target = target.max((eligible_keys.len() as f64 / 24.0).ceil());
    }
    let n = target.min(eligible_keys.len() as f64) as usize;
    if n == 0 {
        return tiles;
    }
    let mut keys = eligible_keys.clone();
    let mut i = keys.len();
    while i > 1 {
        i -= 1;
        let j = pick_rng_index(&mut rng, i + 1);
        keys.swap(i, j);
    }
    let picked: Vec<String> = keys[..n].to_vec();
    let mut kind_by_key: Vec<(String, &'static str)> = Vec::new();
    for key in &picked {
        let roll = rng();
        kind_by_key.push((key.clone(), if rules_version < 60.0 { "score_glint" } else { pick_findable_kind(roll) }));
    }
    if rules_version >= CURIO_RULES_VERSION {
        for (key, kind) in kind_by_key.iter_mut() {
            if *kind == "score_glint" && curio_replaces_glint(run_seed, rules_version, level, key) {
                *kind = "curio";
            }
        }
    }
    tiles
        .into_iter()
        .map(|mut tile| {
            if let Some((_, kind)) = kind_by_key.iter().find(|(key, _)| *key == tile.pair_key) {
                tile.rest.insert("findableKind".into(), json!(kind));
            }
            tile
        })
        .collect()
}
