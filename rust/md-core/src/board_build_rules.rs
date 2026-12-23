//! `board-build-rules.ts`: a generated floor (`buildBoard`, without `fixedTiles`), and the elemental encounter.

use serde_json::{json, Map, Value};

use crate::authored_floors::{authored_floor_layout, is_authored_floor, lay_authored_floor_tiles};
use crate::board_tile_generation_rules::{assign_findable_kinds_to_tiles, create_tiles, is_singleton_utility_pair_key, pick_cursed_pair_key};
use crate::descent_length_rules::descent_floor_for;
use crate::floor_mutator_schedule::chapter_act_biome_for_cycle_floor;
use crate::jsmath::num_to_string;
use crate::pair_curve::pairs_for_floor;
use crate::rng::{hash_string_to_seed, mulberry, shuffle_with_rng};
use crate::shifting_spotlight_rules::pick_shifting_spotlight_keys;
use crate::state::{Board, Tile};
use crate::tile_suit_rules::{deal_board_suits, suit_deal_profile};
use crate::tile_trait_rules::assign_tile_traits_to_generated_board;

/// `dealElementalEncounter`.
pub fn deal_elemental_encounter(tiles: Vec<Tile>, seed: f64, level: f64, goal: Option<&str>) -> Vec<Tile> {
    let Some(goal) = goal.filter(|g| *g == "amplified_reaction" || *g == "calm_reaction") else { return tiles };
    let mut rng = mulberry(hash_string_to_seed(&format!("elemental-encounter:{}:{}:{goal}", num_to_string(seed), num_to_string(level))));
    let mut groups: Vec<(String, Vec<Tile>)> = Vec::new();
    for tile in &tiles {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match groups.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(tile.clone()),
            None => groups.push((tile.pair_key.clone(), vec![tile.clone()])),
        }
    }
    let whole: Vec<Vec<Tile>> = groups.into_iter().map(|(_, g)| g).filter(|g| g.len() == 2).collect();
    let pairs = shuffle_with_rng(&mut rng, &whole);
    if pairs.len() < 3 {
        return tiles;
    }
    let suits: [&str; 5] =
        if goal == "calm_reaction" { ["tide", "tide", "bone", "ember", "moss"] } else { ["ember", "ember", "tide", "moss", "bone"] };
    let dealt: Vec<Vec<Tile>> = pairs
        .iter()
        .enumerate()
        .map(|(index, pair)| {
            pair.iter()
                .map(|tile| {
                    let mut next = tile.clone();
                    next.rest.insert("suit".into(), json!(suits[index % suits.len()]));
                    next
                })
                .collect()
        })
        .collect();
    let ordered: Vec<Vec<Tile>> = if goal == "calm_reaction" {
        dealt.iter().enumerate().filter(|(i, _)| i % 3 != 1).map(|(_, p)| p.clone())
            .chain(dealt.iter().enumerate().filter(|(i, _)| i % 3 == 1).map(|(_, p)| p.clone()))
            .collect()
    } else {
        dealt
    };
    let columns = (tiles.len() as f64).sqrt().ceil() as i64;
    let first_cell = |key: &str| ordered.iter().position(|p| p[0].pair_key == key).expect("ordered") as i64;
    let n = ordered.len() as i64;
    let separation_cost = |candidate: &Vec<Vec<Tile>>| -> i64 {
        candidate
            .iter()
            .enumerate()
            .map(|(index, pair)| {
                let a = first_cell(&pair[0].pair_key);
                let b = n + index as i64;
                let distance = (a % columns - b % columns).abs() + (a / columns - b / columns).abs();
                0.max(3 - distance)
            })
            .sum()
    };
    let mut return_half = shuffle_with_rng(&mut rng, &ordered);
    let mut cost = separation_cost(&return_half);
    let mut attempt = 0;
    while attempt < 32 && cost > 0 {
        let candidate = shuffle_with_rng(&mut rng, &ordered);
        let next_cost = separation_cost(&candidate);
        if next_cost < cost {
            return_half = candidate;
            cost = next_cost;
        }
        attempt += 1;
    }
    let mut out: Vec<Tile> = ordered.iter().map(|p| p[0].clone()).collect();
    out.extend(return_half.iter().map(|p| p[1].clone()));
    out.extend(tiles.iter().filter(|t| is_singleton_utility_pair_key(&t.pair_key)).cloned());
    out
}

pub struct BuildBoardOptions<'a> {
    pub run_seed: f64,
    pub run_rules_version: f64,
    pub active_mutators: &'a [String],
    pub include_wild_tile: bool,
    pub floor_tag: &'a str,
    pub floor_archetype_id: Option<&'a str>,
    pub featured_objective_id: Option<&'a str>,
    pub cycle_floor: Option<f64>,
    /// A first run's opening floor deals no pickups (`suppressFindables`).
    pub suppress_findables: bool,
}

fn opt_str(v: Option<&str>) -> Value {
    v.map_or(Value::Null, |s| json!(s))
}

/// `buildBoard(level, options)` for a generated floor.
pub fn build_board(level: f64, o: &BuildBoardOptions) -> Result<Board, String> {
    let run_seed = o.run_seed;
    let rules_version = o.run_rules_version;
    let descent_floor = descent_floor_for(level, rules_version);
    let act_biome = o.cycle_floor.map(chapter_act_biome_for_cycle_floor);
    let pair_count = pairs_for_floor(level, rules_version);
    let dealt = create_tiles(level, pair_count, run_seed, rules_version, o.include_wild_tile);
    let layout_tiles =
        if o.suppress_findables { dealt } else { assign_findable_kinds_to_tiles(dealt, o.active_mutators, run_seed, rules_version, level) };
    let cursed_pair_key = if o.featured_objective_id == Some("cursed_last") || (o.featured_objective_id.is_none() && !is_authored_floor(level)) {
        pick_cursed_pair_key(&layout_tiles, run_seed, rules_version, level)
    } else {
        None
    };
    let tile_count = layout_tiles.len();
    let authored = authored_floor_layout(level, run_seed, rules_version)?;
    let authored_tiles = match &authored {
        Some(layout) => {
            let mut reserved: Vec<String> = cursed_pair_key.iter().cloned().collect();
            reserved.extend(layout_tiles.iter().filter(|t| t.has("findableKind")).map(|t| t.pair_key.clone()));
            lay_authored_floor_tiles(&layout_tiles, layout, run_seed, rules_version, &reserved)?
        }
        None => None,
    };
    let max_columns = if rules_version >= 60.0 { 128.0 } else { 8.0 };
    let columns = match (&authored_tiles, &authored) {
        (Some(_), Some(layout)) => layout.columns,
        _ => ((tile_count as f64).sqrt().ceil().max(2.0).min(max_columns)) as usize,
    };
    let ordinary = match authored_tiles {
        Some(tiles) => tiles,
        None => deal_board_suits(&layout_tiles, columns, run_seed, level, rules_version, suit_deal_profile(o.floor_archetype_id)),
    };
    let tiles = if rules_version >= 64.0 { deal_elemental_encounter(ordinary, run_seed, level, o.featured_objective_id) } else { ordinary };
    let rows = (tile_count as f64 / columns as f64).ceil();

    let mut rest = Map::new();
    if descent_floor != level {
        rest.insert("descentFloor".into(), json!(descent_floor));
    }
    rest.insert("pairCount".into(), json!(pair_count));
    rest.insert("columns".into(), json!(columns));
    rest.insert("rows".into(), json!(rows));
    rest.insert("floorTag".into(), json!(o.floor_tag));
    rest.insert("cursedPairKey".into(), opt_str(cursed_pair_key.as_deref()));
    rest.insert("floorArchetypeId".into(), opt_str(o.floor_archetype_id));
    rest.insert("featuredObjectiveId".into(), opt_str(o.featured_objective_id));
    rest.insert("cycleFloor".into(), o.cycle_floor.map_or(Value::Null, |c| json!(c)));
    rest.insert("actTitle".into(), act_biome.map_or(Value::Null, |a| json!(a.0)));
    rest.insert("actFloorNumber".into(), act_biome.map_or(Value::Null, |a| json!(a.1)));
    rest.insert("actFloorCount".into(), act_biome.map_or(Value::Null, |a| json!(a.2)));
    rest.insert("biomeTitle".into(), act_biome.map_or(Value::Null, |a| json!(a.3)));
    rest.insert("biomeTone".into(), act_biome.map_or(Value::Null, |a| json!(a.4)));

    let trait_tiles = assign_tile_traits_to_generated_board(&tiles, run_seed, rules_version, level, columns)?;
    let (ward, bounty) = if o.active_mutators.iter().any(|m| m == "shifting_spotlight") {
        pick_shifting_spotlight_keys(&trait_tiles, run_seed, rules_version, level, "init")
    } else {
        (None, None)
    };
    rest.insert("wardPairKey".into(), opt_str(ward.as_deref()));
    rest.insert("bountyPairKey".into(), opt_str(bounty.as_deref()));
    Ok(Board { level, tiles: trait_tiles, flipped_tile_ids: vec![], matched_pairs: 0.0, rest })
}
