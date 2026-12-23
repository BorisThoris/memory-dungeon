//! `player-visible-board.ts`: a face-down card tells its element and what happened to that one card, never anything that
//! sets its pair apart. A mark drawn from anything but `Shown` can give a pair away.

use super::Suit;
use md_core::state::Tile;
use serde_json::Value;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shown {
    pub suit: Option<Suit>,
    pub trait_kind: Option<String>,
    pub pickup: Option<String>,
    pub turncoat: Option<Suit>,
    pub hourglass: u32,
    pub wanderer: bool,
    pub sleeper: bool,
}

/// `element_pairs`: the floor's rule matches elements, so a back keeps its own to itself.
pub fn shown(tile: &Tile, element_pairs: bool) -> Shown {
    let word = |key: &str| tile.rest.get(key).and_then(Value::as_str);
    let suit = |key: &str| word(key).and_then(Suit::from_name);
    let own = suit("shownSuit").or(suit("suit"));
    if tile.state != "hidden" {
        return Shown {
            suit: own,
            trait_kind: word("tileTraitKind").map(str::to_string),
            pickup: word("findableKind").map(str::to_string),
            turncoat: suit("turncoat"),
            hourglass: md_core::state::nni_value(tile.rest.get("hourglass")) as u32,
            wanderer: tile.truthy("wanderer"),
            sleeper: tile.truthy("sleeper"),
        };
    }
    Shown {
        // What it was dealt, then its mask, then its own.
        suit: suit("turncoatDealt").or(suit("mask")).or(own).filter(|_| !element_pairs),
        // The player wrote an inscribed trait there; a dealt one stays on the face.
        trait_kind: word("tileTraitKind").filter(|_| tile.truthy("inscribed")).map(str::to_string),
        ..Default::default()
    }
}
