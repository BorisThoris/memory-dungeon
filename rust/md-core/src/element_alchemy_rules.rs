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

pub(crate) fn element_neutralizes(suit: &str) -> &'static str {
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

/// `ELEMENT_NAMES` (English).
pub fn element_name(suit: &str) -> &'static str {
    match suit {
        "ember" => "Fire",
        "tide" => "Water",
        "bone" => "Frost",
        _ => "Grove",
    }
}

pub const CHARGES_PER_GOLD: f64 = 4.0;

/// `AlchemyLog`: the cards a turn's elements charged and the ones that put them out, once each.
#[derive(Default, Debug, Clone)]
pub struct AlchemyLog {
    pub empowered: Vec<String>,
    pub neutralized: Vec<String>,
}

/// `elementLands` (mutates `tiles`; `dirty` marks a replaced card, as JS object identity would).
pub fn element_lands(tiles: &mut [Tile], dirty: &mut [bool], index: usize, element: &str, log: &mut AlchemyLog) -> bool {
    let Some(tile) = tiles.get(index) else { return false };
    match element_alchemy(tile, element) {
        None => true,
        Some("empowered") => {
            if !log.empowered.contains(&tile.id) {
                let id = tile.id.clone();
                let charge = tile_charge(tile) + 1.0;
                tiles[index].rest.insert("empowered".into(), serde_json::json!(charge));
                dirty[index] = true;
                log.empowered.push(id);
            }
            false
        }
        Some(_) => {
            if !log.neutralized.contains(&tile.id) {
                log.neutralized.push(tile.id.clone());
            }
            false
        }
    }
}

/// `chargeKin`: every reached card of the element drinks it once.
pub fn charge_kin(tiles: &mut [Tile], dirty: &mut [bool], indices: &[usize], element: &str, log: &mut AlchemyLog) -> Vec<String> {
    let mut charged = Vec::new();
    for &index in indices {
        let Some(tile) = tiles.get(index) else { continue };
        if element_alchemy(tile, element) != Some("empowered") || log.empowered.contains(&tile.id) {
            continue;
        }
        let id = tile.id.clone();
        element_lands(tiles, dirty, index, element, log);
        charged.push(id);
    }
    charged
}

/// `empoweredMatchGold`.
pub fn empowered_match_gold(tiles: &[Tile]) -> f64 {
    (tiles.iter().map(tile_charge).sum::<f64>() / CHARGES_PER_GOLD).floor()
}
