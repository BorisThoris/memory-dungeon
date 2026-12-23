//! `?marks=1`: one card per marking, each with its name, and `?hall=<room>&step=<n>`: a test-hall room as the
//! TypeScript rules left it after a step (`rust/parity/cards-gallery.mts` writes the rooms). For pictures only.

use crate::game::Game;
use md_core::RunState;
use md_render::{hud, UiInstance};
use serde_json::{json, Value};

fn entries() -> Vec<Value> {
    serde_json::from_str(include_str!("../gallery.json")).expect("gallery.json")
}

/// The gallery's cards laid on a run.
pub fn gallery(mut run: RunState) -> Game {
    let entries = entries();
    let named = |i: usize| entries[i].get("as").and_then(Value::as_str);
    let with = |kind: &str| (0..entries.len()).filter(|&i| named(i) == Some(kind)).collect::<Vec<_>>();
    let ids = |kind: &str| with(kind).into_iter().map(|i| format!("g{i}")).collect::<Vec<_>>();
    let key = |i: usize| match named(i) {
        // The two faces of a ward and of a bounty are one pair each.
        Some(kind @ ("ward" | "bounty")) => format!("g{}", with(kind)[0]),
        _ => format!("g{i}"),
    };
    let tiles: Vec<Value> = entries
        .iter()
        .enumerate()
        .map(|(i, entry)| {
            let mut tile = json!({ "id": format!("g{i}"), "pairKey": key(i), "symbol": format!("{:02}", i % 30 + 1), "label": i.to_string(), "state": "hidden" });
            tile.as_object_mut().unwrap().extend(entry["tile"].as_object().unwrap().clone());
            tile
        })
        .collect();
    let first = |kind: &str| json!(with(kind).first().map(|i| format!("g{i}")));
    if let Some(board) = run.board.as_mut() {
        board.rest.insert("columns".into(), json!(8));
        board.rest.insert("rows".into(), json!(tiles.len().div_ceil(8)));
        board.rest.insert("pairCount".into(), json!(tiles.len()));
        board.rest.insert("wardPairKey".into(), first("ward"));
        board.rest.insert("bountyPairKey".into(), first("bounty"));
        board.tiles = serde_json::from_value(json!(tiles)).expect("gallery tiles");
        board.flipped_tile_ids.clear();
    }
    run.status = "playing".into();
    run.active_mutators = vec!["shifting_spotlight".into(), "n_back_anchor".into()];
    run.set("nBackAnchorPairKey", first("anchor"));
    run.set("pinnedTileIds", json!(ids("pinned")));
    run.set("lanternLitTileIds", json!(ids("lit")));
    run.sticky_block_index = with("sticky").first().map(|&i| i as f64);
    let mut game = Game::new(run);
    game.show_seen(ids("seen"));
    game
}

/// The run a hall room's script leaves after `step` steps (the last one if there are fewer).
pub fn hall_step(file: &[u8], step: usize) -> Result<RunState, String> {
    let mut runs: Vec<Value> = serde_json::from_slice(file).map_err(|e| e.to_string())?;
    let last = runs.len().checked_sub(1).ok_or("an empty room")?;
    serde_json::from_value(runs.swap_remove(step.min(last))).map_err(|e| e.to_string())
}

/// Each card's name under it.
pub fn draw_names(game: &Game, ui: &mut Vec<UiInstance>) {
    for (card, entry) in game.cards.iter().zip(entries()) {
        let name = entry["name"].as_str().unwrap_or("");
        let y = card.place.cy + card.place.h * 0.5 + 1.0;
        hud::text_centered(ui, card.place.cx, y, 8.0, [255, 240, 200, 255], name);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_gallery_lays_out_every_entry() {
        let game = gallery(crate::game::new_run(1.0).unwrap());
        assert_eq!(game.cards.len(), entries().len());
    }
}
