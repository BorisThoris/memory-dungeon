//! `element-alchemy-rules.ts`: how a card answers an element reaching it.

use crate::board_tile_generation_rules::{is_singleton_utility_pair_key, WILD_PAIR_KEY};
use crate::state::Tile;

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

