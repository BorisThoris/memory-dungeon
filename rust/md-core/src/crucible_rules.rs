//! `crucible-rules.ts`: the Crucible melts the one face-up card and its twin, and recasts the rest of that element's whole
//! face-down pairs as the element it neutralizes, with new faces, shuffled among their own cells.

use serde_json::{json, Value};

use crate::tile_identity::is_singleton_utility_pair_key;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{js_truthy, string_array, RunState, Tile};
use crate::Step;

fn is_realm_held(tile: &Tile) -> bool {
    ["frost", "fuse", "vined", "snowed"].iter().any(|k| tile.rest.get(*k).is_some_and(js_truthy))
}

fn is_odd_card(tile: &Tile) -> bool {
    tile.has("turncoat") || tile.has("hourglass")
}

/// `crucibleTargetTileId`.
pub fn crucible_target_tile_id(run: &RunState) -> Option<String> {
    let board = run.board.as_ref()?;
    if run.status != "playing" || run.nni("crucibleCharges") < 1.0 || board.flipped_tile_ids.len() != 1 {
        return None;
    }
    let tile = board.tile(&board.flipped_tile_ids[0])?;
    if tile.state != "flipped" || is_singleton_utility_pair_key(&tile.pair_key) {
        return None;
    }
    let partner = board.tiles.iter().find(|t| t.pair_key == tile.pair_key && t.id != tile.id)?;
    if partner.state != "hidden" {
        return None;
    }
    let mut live: Vec<&str> = Vec::new();
    for t in board.tiles.iter().filter(|t| !is_singleton_utility_pair_key(&t.pair_key) && (t.state == "hidden" || t.state == "flipped")) {
        if !live.contains(&t.pair_key.as_str()) {
            live.push(&t.pair_key);
        }
    }
    (live.len() > 1).then(|| tile.id.clone())
}

/// `CrucibleResult`.
pub struct Crucible {
    pub run: RunState,
    pub melted_tile_ids: Vec<String>,
    pub recast_tile_ids: Vec<String>,
    pub from_suit: Option<String>,
    pub to_suit: Option<String>,
}

/// `applyCrucible`'s run; the run unchanged when the crucible cannot take this card.
pub fn apply_crucible(run: &RunState, tile_id: &str) -> Step {
    Ok(melt_in_crucible(run, tile_id)?.map_or_else(|| run.clone(), |result| result.run))
}

/// `applyCrucible`; None when the crucible cannot take this card.
pub fn melt_in_crucible(run: &RunState, tile_id: &str) -> Result<Option<Crucible>, crate::Refusal> {
    if crucible_target_tile_id(run).as_deref() != Some(tile_id) {
        return Ok(None);
    }
    let board = run.board.as_ref().unwrap();
    let target = board.tile(tile_id).unwrap().clone();
    let from_suit = target.suit().map(str::to_string);
    let to_suit = from_suit.as_deref().map(crate::element_alchemy_rules::element_neutralizes);
    let uses = run.nni("crucibleUsesThisRun");
    let num = crate::jsmath::num_to_string;
    let mut rng = mulberry(hash_string_to_seed(&format!("crucible:{}:{}:{}:{}", num(run.run_seed), num(run.run_rules_version), num(board.level), num(uses))));
    let melted: Vec<String> = board.tiles.iter().filter(|t| t.pair_key == target.pair_key).map(|t| t.id.clone()).collect();
    let mut tiles: Vec<Tile> = board.tiles.clone();
    for tile in tiles.iter_mut().filter(|t| melted.contains(&t.id)) {
        tile.state = "removed".into();
        for key in ["findableKind", "turncoat", "hourglass"] {
            tile.rest.shift_remove(key);
        }
    }
    // The rest of the element: whole pairs face down, neither card held by the realm nor odd.
    let mut cells_by_pair: Vec<(String, Vec<usize>)> = Vec::new();
    if let (Some(from), Some(_)) = (&from_suit, to_suit) {
        for (index, tile) in tiles.iter().enumerate() {
            if tile.state != "hidden" || tile.suit() != Some(from.as_str()) || is_singleton_utility_pair_key(&tile.pair_key) {
                continue;
            }
            match cells_by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
                Some((_, cells)) => cells.push(index),
                None => cells_by_pair.push((tile.pair_key.clone(), vec![index])),
            }
        }
        cells_by_pair.retain(|(_, cells)| cells.len() == 2 && !cells.iter().any(|&c| is_realm_held(&tiles[c]) || is_odd_card(&tiles[c])));
    }
    let fresh = crate::board_layers_rules::fresh_board_faces(&tiles, board.level);
    let mut recast_cells: Vec<usize> = Vec::new();
    for (slot, (_, cells)) in cells_by_pair.iter().enumerate() {
        let (symbol, label) = match fresh.get(slot) {
            Some(face) => (face.symbol.clone(), face.label.clone()),
            None => (format!("C{}.{}", num(uses + 1.0), slot + 1), format!("Recast {}.{}", num(uses + 1.0), slot + 1)),
        };
        let pair_key = format!("{}-crucible-{}-{}", num(board.level), num(uses), slot);
        let atomic = crate::board_tile_generation_rules::atomic_variant_for_pair_key(&pair_key);
        for &cell in cells {
            let old = tiles[cell].clone();
            let mut rest = crate::state::Rest::default();
            rest.insert("symbol".into(), json!(symbol));
            rest.insert("label".into(), json!(label));
            rest.insert("atomicVariant".into(), json!(atomic));
            rest.insert("suit".into(), json!(to_suit.unwrap()));
            for key in ["findableKind", "tileTraitKind"] {
                if let Some(v) = old.rest.get(key).filter(|v| js_truthy(v)) {
                    rest.insert(key.into(), v.clone());
                }
            }
            tiles[cell] = Tile { id: old.id, pair_key: pair_key.clone(), state: "hidden".into(), rest: rest.into() };
            recast_cells.push(cell);
        }
    }
    // The recast cards trade places among themselves.
    let mut order: Vec<Tile> = recast_cells.iter().map(|&c| tiles[c].clone()).collect();
    let mut index = order.len();
    while index > 1 {
        index -= 1;
        let swap = pick_rng_index(&mut rng, index + 1);
        order.swap(index, swap);
    }
    for (slot, &cell) in recast_cells.iter().enumerate() {
        tiles[cell] = order[slot].clone();
    }
    let mut dirty = vec![false; tiles.len()];
    crate::realm_weather_rules::release_realm_holds_if_stuck(&mut tiles, &mut dirty);
    let mut changed: Vec<String> = melted.clone();
    changed.extend(recast_cells.iter().map(|&c| tiles[c].id.clone()));
    let recast_tile_ids: Vec<String> = recast_cells.iter().map(|&c| tiles[c].id.clone()).collect();
    let keep = |key: &str| Value::from(string_array(run.get(key)).into_iter().filter(|id| !changed.contains(id)).collect::<Vec<_>>());
    let mut next = run.clone();
    next.set("crucibleCharges", json!((run.nni("crucibleCharges") - 1.0).max(0.0)));
    next.set("crucibleUsesThisRun", json!(uses + 1.0));
    next.set("powersUsedThisRun", json!(true));
    next.set("pinnedTileIds", keep("pinnedTileIds"));
    next.peek_revealed_tile_ids = run.peek_revealed_tile_ids.iter().filter(|id| !changed.contains(id)).cloned().collect();
    next.flash_pair_revealed_tile_ids = run.flash_pair_revealed_tile_ids.iter().filter(|id| !changed.contains(id)).cloned().collect();
    next.set("lanternLitTileIds", keep("lanternLitTileIds"));
    if run.get("realmLitTileIds").is_some_and(js_truthy) {
        next.set("realmLitTileIds", keep("realmLitTileIds"));
    }
    let mut next_board = board.clone();
    next_board.flipped_tile_ids = Vec::new();
    next_board.matched_pairs = crate::state::nni(board.matched_pairs) + 1.0;
    next_board.tiles = tiles;
    next.board = Some(next_board);
    Ok(Some(Crucible {
        run: crate::resolve::promote_run_beneath(next)?,
        melted_tile_ids: melted,
        recast_tile_ids,
        to_suit: to_suit.map(|s| s.to_string()),
        from_suit,
    }))
}

/// The hall's `crucible` step and the soak's: the crucible aimed at the one face-up card.
pub fn crucible_step(run: &RunState) -> Step {
    match crucible_target_tile_id(run) {
        Some(target) => apply_crucible(run, &target),
        None => Err(String::from("hall.turn_refused").into()),
    }
}
