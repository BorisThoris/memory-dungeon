//! `spiral-rules.ts`: the Spiral (rules 85), an Abyss floor survived, not cleared. A cleared live ring seals, fresh pairs
//! are dealt into the cleared cells inside it, and the floor ends at par or with the last ring.
//!
//! Entry points: `seal_spiral_rings(board, seed, held_seed_ids)` [`sealSpiralRings`], `spiral_holds(run, board)`
//! [`spiralHolds`], `survive_fields(run)` (the fields `survive` writes before the floor clear).

use serde_json::{json, Value};

use crate::board_layers_rules::fresh_board_faces;
use crate::board_tile_generation_rules::{atomic_variant_for_pair_key, is_singleton_utility_pair_key};
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{nni_value, Board, RunState, Tile};
use crate::tile_suit_rules::TILE_SUITS;

pub const SPIRAL_RULES_FROM: f64 = 85.0;

/// `spiralHolds`.
pub fn spiral_holds(run: &RunState, board: &Board) -> bool {
    run.run_rules_version >= SPIRAL_RULES_FROM && board.str("floorArchetypeId") == Some("spiral_hall")
}

/// `boardRings` (`cartographer-rules.ts`): the board's rings, outside in, each clockwise from its top-left cell.
pub fn board_rings(columns: usize, rows: usize, total: usize) -> Vec<Vec<usize>> {
    let cols = columns.max(1);
    let height = total.div_ceil(cols).max(1);
    let usable = rows.min(height);
    let mut rings = Vec::new();
    let mut k = 0;
    while k * 2 < cols.min(usable) {
        let (top, left, bottom, right) = (k as i64, k as i64, usable as i64 - 1 - k as i64, cols as i64 - 1 - k as i64);
        let c = cols as i64;
        let mut ring: Vec<i64> = Vec::new();
        for col in left..=right {
            ring.push(top * c + col);
        }
        for r in (top + 1)..=bottom {
            ring.push(r * c + right);
        }
        if bottom > top {
            let mut col = right - 1;
            while col >= left {
                ring.push(bottom * c + col);
                col -= 1;
            }
        }
        if right > left {
            let mut r = bottom - 1;
            while r > top {
                ring.push(r * c + left);
                r -= 1;
            }
        }
        rings.push(ring.into_iter().filter(|&cell| cell >= 0 && (cell as usize) < total).map(|cell| cell as usize).collect());
        k += 1;
    }
    rings
}

pub fn board_rings_of(board: &Board) -> Vec<Vec<usize>> {
    let columns = nni_value(board.rest.get("columns")).max(1.0) as usize;
    let rows = nni_value(board.rest.get("rows")) as usize;
    board_rings(columns, rows, board.tiles.len())
}

pub struct Sealed {
    pub board: Option<Board>,
    pub sealed: f64,
    pub rings_left: bool,
}

fn is_gone(tile: &Tile) -> bool {
    tile.state == "matched" || tile.state == "removed"
}

/// `sealSpiralRings`: `board` is None when no ring sealed (the board stands as it was).
pub fn seal_spiral_rings(board: &Board, seed: &str, held_seed_ids: &[String]) -> Sealed {
    let rings = board_rings_of(board);
    let mut tiles = board.tiles.clone();
    let mut rng = mulberry(hash_string_to_seed(seed));
    let mut sealed_count = nni_value(board.rest.get("spiralRingsSealed")) as usize;
    let mut sealed = 0.0;
    let mut dealt = 0.0;
    let held = |tile: &Tile| held_seed_ids.contains(&tile.id);
    let truthy = |tile: &Tile, key: &str| tile.rest.get(key).is_some_and(crate::state::js_truthy);
    while sealed_count < rings.len() {
        let ring = &rings[sealed_count];
        if !ring.iter().all(|&cell| is_gone(&tiles[cell]) && !held(&tiles[cell])) {
            break;
        }
        let inside: Vec<usize> = rings[sealed_count + 1..].iter().flatten().copied().collect();
        let mut by_pair: Vec<(String, Vec<usize>)> = Vec::new();
        for (index, tile) in tiles.iter().enumerate() {
            let movable = is_gone(tile) && !truthy(tile, "sealed") && !truthy(tile, "sleeper") && !held(tile) && !is_singleton_utility_pair_key(&tile.pair_key);
            if movable && (ring.contains(&index) || inside.contains(&index)) {
                match by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
                    Some(entry) => entry.1.push(index),
                    None => by_pair.push((tile.pair_key.clone(), vec![index])),
                }
            }
        }
        let whole: Vec<Vec<usize>> = by_pair.into_iter().map(|(_, cells)| cells).filter(|cells| cells.len() == 2).collect();
        let pool: Vec<usize> = whole.iter().flatten().copied().collect();
        let inside_pool: Vec<usize> = pool.iter().copied().filter(|c| inside.contains(c)).collect();
        let ring_pool: Vec<usize> = pool.iter().copied().filter(|c| !inside.contains(c)).collect();
        let cards: Vec<Tile> = whole.iter().flatten().map(|&cell| tiles[cell].clone()).collect();
        for (index, cell) in inside_pool.iter().chain(ring_pool.iter()).enumerate() {
            tiles[*cell] = cards[index].clone();
        }
        for &cell in ring {
            tiles[cell].state = "removed".into();
            tiles[cell].rest.insert("sealed".into(), json!(true));
        }
        sealed_count += 1;
        sealed += 1.0;
        let reusable: Vec<[usize; 2]> = inside_pool.chunks_exact(2).map(|c| [c[0], c[1]]).collect();
        let faces = fresh_board_faces(&tiles, board.level);
        for (slot, cells) in reusable.iter().enumerate() {
            let (symbol, label) = match faces.get(slot) {
                Some(face) => (face.symbol.clone(), face.label.clone()),
                None => (format!("S{}", slot + 1), format!("Spiral {}", slot + 1)),
            };
            let pair_key = format!("{}-spiral-{}-{}-{}", crate::jsmath::num_to_string(board.level), sealed_count, slot, pick_rng_index(&mut rng, 1_000_000));
            let suit = TILE_SUITS[pick_rng_index(&mut rng, TILE_SUITS.len())];
            let order = if pick_rng_index(&mut rng, 2) == 0 { [cells[0], cells[1]] } else { [cells[1], cells[0]] };
            for (half, cell) in order.into_iter().enumerate() {
                let mut rest = crate::state::Rest::new();
                rest.insert("symbol".into(), json!(symbol));
                rest.insert("label".into(), json!(label));
                rest.insert("atomicVariant".into(), json!(atomic_variant_for_pair_key(&pair_key)));
                rest.insert("suit".into(), json!(suit));
                tiles[cell] = Tile { id: format!("{pair_key}-{}", if half == 0 { "A" } else { "B" }), pair_key: pair_key.clone(), state: "hidden".into(), rest: rest.into() };
            }
        }
        dealt += reusable.len() as f64;
        if !reusable.is_empty() || tiles.iter().any(|t| t.state == "hidden") {
            break;
        }
    }
    let rings_left = sealed_count < rings.len();
    if sealed == 0.0 {
        return Sealed { board: None, sealed: 0.0, rings_left };
    }
    let mut next = board.clone();
    next.tiles = tiles;
    next.rest.insert("spiralRingsSealed".into(), json!(sealed_count as f64));
    next.matched_pairs = (crate::state::nni(next.matched_pairs) - dealt).max(0.0);
    Sealed { board: Some(next), sealed, rings_left }
}

/// What a survived Spiral writes before the floor clear: `spiralSurvived`, the Hold's stack and the Sleepers let go.
pub fn survive_fields(run: &mut RunState) {
    run.set("spiralSurvived", json!(true));
    run.set("holding", json!(false));
    run.set("heldSeedIds", json!([]));
    run.set("sleepingPairs", json!([]));
}

/// `wipeFootprints`.
pub fn wipe_footprints(board: &mut Board) {
    for tile in board.tiles.iter_mut() {
        if tile.rest.get("footprint").is_some_and(crate::state::js_truthy) {
            tile.rest.shift_remove("footprint");
        }
    }
}

pub fn held_seed_ids(run: &RunState) -> Vec<String> {
    run.get("heldSeedIds").and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()).unwrap_or_default()
}
