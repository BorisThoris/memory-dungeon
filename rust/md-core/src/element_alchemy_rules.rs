//! `element-alchemy-rules.ts`: how a card answers an element reaching it (drinks it, puts it out, or lets it land).

use serde_json::Value;

use crate::state::Tile;
use crate::tile_identity::{is_singleton_utility_pair_key, is_wild_pair_key};

/// `isElemental` (element-alchemy-rules.ts).
pub fn is_elemental(tile: &Tile) -> bool {
    tile.suit().is_some() && !is_singleton_utility_pair_key(&tile.pair_key) && !is_wild_pair_key(&tile.pair_key)
}

/// `tileCharge`.
pub fn tile_charge(tile: &Tile) -> f64 {
    match tile.rest.get("empowered") {
        Some(Value::Bool(true)) => 1.0,
        Some(Value::Number(n)) => n.as_f64().filter(|x| x.is_finite()).map(|x| x.floor().max(0.0)).unwrap_or(0.0),
        _ => 0.0,
    }
}

fn element_neutralizes(suit: &str) -> &'static str {
    match suit {
        "tide" => "ember",
        "ember" => "bone",
        "bone" => "moss",
        _ => "tide",
    }
}

/// `elementAlchemy`.
pub fn element_alchemy(tile: &Tile, element: &str) -> Option<&'static str> {
    if !is_elemental(tile) {
        return None;
    }
    let suit = tile.suit().unwrap();
    if suit == element {
        return Some("empowered");
    }
    if element_neutralizes(suit) == element {
        return Some("neutralized");
    }
    None
}

/// `elementWouldLand`.
pub fn element_would_land(tile: &Tile, element: &str) -> bool {
    element_alchemy(tile, element).is_none()
}
