//! `board-layers-rules.ts`: the Deep's second deck, dealt under some cells (`dealLayers`), with `void-spew-rules.ts`'s
//! `freshBoardFaces`.

use serde_json::{json, Value};

use crate::board_tile_generation_rules::{atomic_variant_for_pair_key, is_singleton_utility_pair_key};
use crate::descent_length_rules::content_floor;
use crate::floor_mutator_schedule::descent_act_for_floor;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{js_truthy, Board, Tile};
use crate::tile_suit_rules::TILE_SUITS;
use crate::tile_symbol_catalog::{all_tile_symbols_for_gallery, get_symbol_set_for_level, SymbolEntry};

pub const LAYERS_RULES_FROM: f64 = 72.0;
pub const LAYERS_APART_FROM: f64 = 74.0;
pub const LAYERS_COVER: f64 = 0.4;
pub const LAYERS_CARTOGRAPHER_COVER: f64 = 0.25;

/// `isLayersFloor`.
pub fn is_layers_floor(board: &Board, rules: f64) -> bool {
    rules >= LAYERS_RULES_FROM
        && descent_act_for_floor(content_floor(board)).id == "deep"
        && (board.str("floorTag") != Some("boss") || (rules >= 82.0 && board.str("floorArchetypeId") == Some("cartographer_hall")))
        && !board.rest.get("fold").is_some_and(js_truthy)
        && !(rules >= LAYERS_APART_FROM && board.str("floorArchetypeId") == Some("restless_hall"))
        && board.tiles.len() >= 8
}

/// `freshBoardFaces(tiles, level)`: faces not on the board, the floor's band first, each symbol once.
pub fn fresh_board_faces(tiles: &[Tile], level: f64) -> Vec<SymbolEntry> {
    let shown: Vec<&str> = tiles.iter().filter_map(|t| t.rest.get("symbol").and_then(Value::as_str)).collect();
    let mut seen: Vec<String> = Vec::new();
    let mut out = Vec::new();
    for entry in get_symbol_set_for_level(level).into_iter().chain(all_tile_symbols_for_gallery()) {
        // `list.findIndex(other => other.symbol === entry.symbol) === index`: the first of each symbol in the list.
        let first = !seen.contains(&entry.symbol);
        seen.push(entry.symbol.clone());
        if first && !shown.contains(&entry.symbol.as_str()) {
            out.push(entry);
        }
    }
    out
}

/// `layerKeyOf`.
fn layer_key_of(tiles: &[Tile], beneath: &[Option<Value>]) -> String {
    let mut ids: Vec<String> = tiles.iter().map(|t| t.id.clone()).collect();
    for card in beneath.iter().flatten() {
        if let Some(id) = card.get("id").and_then(Value::as_str) {
            ids.push(id.to_string());
        }
    }
    // `[...].sort()`: UTF-16 order, which is byte order for these ASCII ids.
    ids.sort();
    ids.join("|")
}

/// `dealLayers`.
pub fn deal_layers(mut board: Board, run_seed: f64, rules: f64) -> Result<Board, String> {
    if !is_layers_floor(&board, rules) {
        return Ok(board);
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "layers:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let cells: Vec<usize> = board.tiles.iter().enumerate().filter(|(_, t)| !is_singleton_utility_pair_key(&t.pair_key)).map(|(i, _)| i).collect();
    let cover = if board.str("floorArchetypeId") == Some("cartographer_hall") { LAYERS_CARTOGRAPHER_COVER } else { LAYERS_COVER };
    let pairs = ((cells.len() as f64 * cover) / 2.0).floor() as usize;
    if pairs == 0 {
        return Ok(board);
    }
    let mut pool = cells.clone();
    let mut covered: Vec<usize> = Vec::new();
    for _ in 0..pairs * 2 {
        let i = pick_rng_index(&mut rng, pool.len());
        covered.push(pool.remove(i));
    }
    let mut suits: Vec<&str> = TILE_SUITS.to_vec();
    let first = suits.remove(pick_rng_index(&mut rng, suits.len()));
    let second = suits.remove(pick_rng_index(&mut rng, suits.len()));
    let palette = [first, second];
    let faces = fresh_board_faces(&board.tiles, board.level);
    let mut beneath: Vec<Option<Value>> = vec![None; board.tiles.len()];
    for pair in 0..pairs {
        let pair_key = format!("{}-deep-{}", num_to_string(board.level), pair);
        let (symbol, label) = match faces.get(pair) {
            Some(face) => (face.symbol.clone(), face.label.clone()),
            None => (format!("D{}", pair + 1), format!("Deep {}", pair + 1)),
        };
        let suit = palette[pair % palette.len()];
        let atomic_variant = atomic_variant_for_pair_key(&pair_key);
        for half in ["A", "B"] {
            let i = pick_rng_index(&mut rng, covered.len());
            let cell = covered.remove(i);
            beneath[cell] = Some(json!({
                "id": format!("{pair_key}-{half}"), "pairKey": pair_key, "state": "hidden", "symbol": symbol, "label": label,
                "atomicVariant": atomic_variant, "suit": suit
            }));
        }
    }
    let pair_count = board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(f64::NAN);
    let key = layer_key_of(&board.tiles, &beneath);
    board.rest.insert("beneath".into(), Value::Array(beneath.into_iter().map(|c| c.unwrap_or(Value::Null)).collect()));
    board.rest.insert("pairCount".into(), json!(pair_count + pairs as f64));
    board.rest.insert("layerKey".into(), json!(key));
    Ok(board)
}
