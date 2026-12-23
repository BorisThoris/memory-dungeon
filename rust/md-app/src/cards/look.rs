//! What a card shows: its body and its marks, bottom to top, for each side. The order and the rules are the TypeScript
//! board's (`cardStatusPaint.ts`, `TileBoardReadabilityMarkers.tsx`).

use super::visible::shown;
use super::Suit;
use md_core::state::nni_value;
use md_core::state::Tile;
use md_core::RunState;
use serde_json::Value;
use std::collections::HashSet;

#[derive(Clone, Debug, PartialEq)]
pub enum Mark {
    /// Snowed over: a blank with a question mark.
    Snow,
    /// The card cannot be turned: its back dims.
    Veil,
    Ice(u32),
    Vines,
    /// The sticky lock's strap.
    Band,
    /// Turns left; true beside ice, whose count has the right corner.
    Fuse(u32, bool),
    Lock(&'static str),
    Rime,
    /// Gold it will pay; true beside rime.
    Seeds(u32, bool),
    /// Vines in bloom; true below a fuse that shares its corner.
    Bloom(bool),
    /// What it turns to next.
    Turncoat(Suit),
    Footprint,
    Three,
    Sequence(u32),
    Hourglass(u32),
    /// The line round a card singled out, in this colour.
    Ring(u32),
    Ward,
    Bounty,
    Sticky,
    Anchor,
    Aimed,
    SwapFirst,
    Seen,
    Pin,
    Trait(String),
    Pickup(String),
    Wanderer,
    Sleeper,
    /// The study's warning: leave this pair for last.
    Curse,
    Edition(u32),
    Charge,
    /// A line at the card's edge: turned, matched, missed.
    Edge(u32),
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct CardLook {
    pub suit: Option<Suit>,
    pub cell: u32,
    /// A numbered card's picture sits on a dark panel.
    pub panelled: bool,
    pub back: Vec<Mark>,
    pub face: Vec<Mark>,
    pub back_tint: u32,
    pub face_tint: u32,
}

/// What the run says of its cards, read once for the whole board.
#[derive(Default)]
pub struct Facts {
    pub lit: HashSet<String>,
    pinned: HashSet<String>,
    seen: HashSet<String>,
    ward: Option<String>,
    bounty: Option<String>,
    cursed: Option<String>,
    anchor: Option<String>,
    sticky: Option<usize>,
    spotlight: bool,
    element_pairs: bool,
    study: bool,
    zone: bool,
    /// A tool waits for a face-down card, and the first card given to a swap.
    aiming: bool,
    first: Option<String>,
}

/// The cards the run shows without turning them.
pub fn lit_cards(run: &RunState) -> HashSet<String> {
    let list = |key: &str| md_core::state::string_array(run.get(key));
    let chalk = run.get("relicPoolFloorState").and_then(|p| p.get("chalk_mark")).and_then(|c| c.get("tileIds"));
    list("lanternLitTileIds")
        .into_iter()
        .chain(list("realmLitTileIds"))
        .chain(md_core::state::string_array(chalk))
        .chain(run.peek_revealed_tile_ids.iter().cloned())
        .chain(run.flash_pair_revealed_tile_ids.iter().cloned())
        .collect()
}

impl Facts {
    pub fn read(run: &RunState, seen: &HashSet<String>, aiming: bool, first: Option<&str>) -> Facts {
        let Some(board) = run.board.as_ref() else { return Facts::default() };
        let key = |k: &str| board.str(k).map(str::to_string);
        let opening = run.status == "playing" && board.flipped_tile_ids.is_empty();
        Facts {
            lit: lit_cards(run),
            pinned: md_core::state::string_array(run.get("pinnedTileIds")).into_iter().collect(),
            seen: seen.clone(),
            ward: key("wardPairKey"),
            bounty: key("bountyPairKey"),
            cursed: key("cursedPairKey"),
            anchor: run.get("nBackAnchorPairKey").and_then(Value::as_str).filter(|_| run.has_mutator("n_back_anchor")).map(str::to_string),
            sticky: run.sticky_block_index.filter(|_| opening).map(|i| i as usize),
            spotlight: run.has_mutator("shifting_spotlight"),
            element_pairs: board.str("matchRule") == Some("element_pairs"),
            study: run.status == "memorize",
            zone: run.get("zone").is_some_and(|z| !z.is_null()),
            aiming,
            first: first.map(str::to_string),
        }
    }
}

/// `tileTraitColor`.
pub fn trait_color(kind: &str) -> u32 {
    match kind {
        "echo" => 0x32fdf9,
        "heavy" => 0xc09766,
        "conduit" => 0xf7f986,
        _ => 0x2146fd,
    }
}

/// `paintCardStatus`: what the floor did to a face-down card, seen on its back, or on its face while it is lit.
fn status(tile: &Tile, locked: bool, on_face: bool) -> Vec<Mark> {
    let n = |key: &str| nni_value(tile.rest.get(key)) as u32;
    let (frost, fuse, vined) = (n("frost"), n("fuse"), tile.truthy("vined"));
    let blocked = frost > 0 || vined || locked;
    let mut out = Vec::new();
    let mut add = |when: bool, mark: Mark| {
        if when {
            out.push(mark);
        }
    };
    add(tile.truthy("snowed") && !on_face, Mark::Snow);
    add(blocked && !on_face, Mark::Veil);
    add(frost > 0, Mark::Ice(frost));
    add(vined, Mark::Vines);
    add(locked && !vined && frost == 0, Mark::Band);
    add(fuse > 0, Mark::Fuse(fuse, frost > 0));
    add(blocked, Mark::Lock(if vined { "bound" } else if frost > 0 { "frozen" } else { "wait" }));
    let rime = tile.truthy("rime") && !blocked;
    add(rime, Mark::Rime);
    add(n("seeded") > 0 && !blocked, Mark::Seeds(n("seeded").min(2), rime));
    add(vined && tile.truthy("bloom"), Mark::Bloom(frost > 0 && fuse > 0));
    add(tile.truthy("footprint"), Mark::Footprint);
    if tile.truthy("three") {
        out.push(match n("seq") {
            0 => Mark::Three,
            place => Mark::Sequence(place),
        });
    }
    out
}

pub fn look(tile: &Tile, index: usize, facts: &Facts, strip: &[u32]) -> CardLook {
    let seen = shown(tile, facts.element_pairs);
    let hidden = tile.state == "hidden";
    let is = |key: &Option<String>| key.as_deref() == Some(&tile.pair_key);
    let sticky = hidden && facts.sticky == Some(index);
    let pinned = facts.pinned.contains(&tile.id);
    let anchor = is(&facts.anchor);
    let first = facts.first.as_deref() == Some(&tile.id);
    let aimed = facts.aiming && hidden;
    let charge = tile.truthy("empowered");
    let symbol = tile.rest.get("symbol").and_then(Value::as_str).unwrap_or("?");

    let mut back = if hidden { status(tile, sticky, false) } else { Vec::new() };
    if hidden {
        let ward = facts.spotlight && is(&facts.ward);
        let bounty = facts.spotlight && is(&facts.bounty);
        let accent = if sticky {
            Some(0xc65a28)
        } else if anchor {
            Some(0x5fe0cf)
        } else if let Some(kind) = &seen.trait_kind {
            Some(trait_color(kind))
        } else if first {
            Some(0xf2f9ff)
        } else if aimed {
            Some(0x59b4d9)
        } else if ward || bounty {
            Some(0xb6a4bd)
        } else {
            None
        };
        back.extend(accent.map(Mark::Ring));
        back.extend(seen.trait_kind.clone().map(Mark::Trait));
        let marks = [
            (ward, Mark::Ward),
            (bounty, Mark::Bounty),
            (sticky, Mark::Sticky),
            (anchor, Mark::Anchor),
            (first, Mark::SwapFirst),
            (aimed && !first, Mark::Aimed),
            (facts.seen.contains(&tile.id), Mark::Seen),
            (pinned, Mark::Pin),
        ];
        back.extend(marks.into_iter().filter(|(on, _)| *on).map(|(_, mark)| mark));
    }
    let mut face = if hidden { status(tile, sticky, true) } else { Vec::new() };
    // A Turncoat's next element and an Hourglass's sand are read off a turned card.
    face.extend(seen.turncoat.map(Mark::Turncoat));
    if seen.hourglass > 0 {
        face.push(Mark::Hourglass(seen.hourglass));
    }
    if tile.state != "matched" && tile.state != "removed" {
        let marks = [(is(&facts.ward), Mark::Ward), (is(&facts.bounty), Mark::Bounty), (facts.study && is(&facts.cursed), Mark::Curse)];
        face.extend(marks.into_iter().filter(|(on, _)| *on).map(|(_, mark)| mark));
    }
    face.extend(seen.trait_kind.map(Mark::Trait));
    face.extend(seen.pickup.map(Mark::Pickup));
    if seen.wanderer {
        face.push(Mark::Wanderer);
    }
    if seen.sleeper {
        face.push(Mark::Sleeper);
    }
    let edition = nni_value(tile.rest.get("edition")) as u32;
    if edition > 0 {
        face.push(Mark::Edition(edition));
    }
    match tile.state.as_str() {
        "matched" => face.push(Mark::Edge(0xb4eb8d)),
        "flipped" if facts.zone => face.push(Mark::Edge(0x59b4d9)),
        "flipped" => face.push(Mark::Edge(0xf2d39d)),
        _ => {}
    }
    if charge {
        back.push(Mark::Charge);
        face.push(Mark::Charge);
    }
    CardLook {
        suit: seen.suit,
        cell: md_render::atlas::panel_cell_for(symbol, &tile.pair_key, strip),
        panelled: (1..=4).contains(&symbol.trim().len()) && symbol.trim().bytes().all(|b| b.is_ascii_digit()),
        back,
        face,
        back_tint: if sticky { 0x9a94a3 } else { 0xffffff },
        face_tint: if tile.state == "matched" { 0xc8c8c8 } else { 0xffffff },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn tile(fields: Value) -> Tile {
        let mut all = json!({ "id": "a", "pairKey": "p", "symbol": "07", "label": "x", "state": "hidden", "suit": "ember" });
        all.as_object_mut().unwrap().extend(fields.as_object().unwrap().clone());
        serde_json::from_value(all).unwrap()
    }

    fn seen(fields: Value, facts: &Facts) -> CardLook {
        look(&tile(fields), 0, facts, &md_render::atlas::weighted_panel_strip())
    }

    /// The fields of an interface in `contracts.ts`.
    fn fields(name: &str) -> Vec<String> {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/shared/contracts.ts");
        let source = std::fs::read_to_string(path).unwrap();
        let start = source.find(&format!("export interface {name} {{")).unwrap();
        let body = &source[start..start + source[start..].find("\n}").unwrap()];
        body.lines()
            .skip(1)
            .filter(|l| l.starts_with("    ") && !l[4..].starts_with([' ', '/', '*']))
            .filter_map(|l| l[4..].split_once(':').map(|(n, _)| n.trim_end_matches('?').trim_start_matches("readonly ").to_string()))
            .collect()
    }

    /// A tile's fields that a card shows, with a value and the state it shows in.
    fn marked() -> Vec<(&'static str, Value)> {
        vec![
            ("edition", json!({ "edition": 12, "state": "flipped" })),
            ("pairKey", json!({ "pairKey": "other", "symbol": "A" })),
            ("symbol", json!({ "symbol": "15" })),
            ("state", json!({ "state": "matched" })),
            ("suit", json!({ "suit": "tide" })),
            ("findableKind", json!({ "findableKind": "curio", "state": "flipped" })),
            ("tileTraitKind", json!({ "tileTraitKind": "echo", "state": "flipped" })),
            ("inscribed", json!({ "tileTraitKind": "echo", "inscribed": true })),
            ("turncoat", json!({ "turncoat": "tide", "state": "flipped" })),
            ("turncoatDealt", json!({ "turncoatDealt": "bone" })),
            ("hourglass", json!({ "hourglass": 3, "state": "flipped" })),
            ("three", json!({ "three": true })),
            ("seq", json!({ "three": true, "seq": 2 })),
            ("wanderer", json!({ "wanderer": true, "state": "flipped" })),
            ("footprint", json!({ "footprint": 1 })),
            ("frost", json!({ "frost": 2 })),
            ("snowed", json!({ "snowed": true })),
            ("mask", json!({ "mask": "moss" })),
            ("shownSuit", json!({ "shownSuit": "tide" })),
            ("sleeper", json!({ "sleeper": true, "state": "flipped" })),
            ("fuse", json!({ "fuse": 3 })),
            ("vined", json!({ "vined": true })),
            ("bloom", json!({ "vined": true, "bloom": true })),
            ("rime", json!({ "rime": true })),
            ("seeded", json!({ "seeded": 1 })),
            ("empowered", json!({ "empowered": 2 })),
        ]
    }

    /// The rest, and why no card shows them.
    const UNMARKED_TILE: [(&str, &str); 7] = [
        ("id", "a name for the rules"),
        ("label", "read by the legend, not painted"),
        ("brokenByChunk", "a card taken off the board: motion.rs plays its leaving"),
        ("brokenAtTier", "as brokenByChunk"),
        ("brokenAtWave", "as brokenByChunk: when it leaves"),
        ("meteorStruck", "as brokenByChunk: thrown from the crater"),
        ("atomicVariant", "no rule reads it"),
    ];
    const SEALED: (&str, &str) = ("sealed", "drawn in the empty cell by props.rs");

    #[test]
    fn every_tile_field_is_marked_or_says_why_not() {
        let plain = Facts::default();
        for field in fields("Tile") {
            if UNMARKED_TILE.iter().chain([&SEALED]).any(|(name, _)| *name == field) {
                continue;
            }
            let (_, value) = marked().into_iter().find(|(name, _)| *name == field).unwrap_or_else(|| panic!("Tile.{field} has no mark and no reason"));
            // The same card without the field looks different.
            let mut without = value.clone();
            without.as_object_mut().unwrap().remove(&field);
            assert_ne!(seen(value, &plain), seen(without, &plain), "Tile.{field} changes nothing on the card");
        }
    }

    /// Where the player reads each of the board's fields.
    const BOARD: [(&str, &str); 31] = [
        ("descentFloor", "the HUD's floor"),
        ("matchRule", "backs without an element, pips; the HUD names it"),
        ("tripleKeys", "each of their cards wears the three pips"),
        ("spiralRingsSealed", "props.rs: a slab in each sealed cell"),
        ("meteorImpact", "motion.rs: the strike"),
        ("level", "the HUD's floor"),
        ("pairCount", "the HUD"),
        ("columns", "the layout"),
        ("rows", "the layout"),
        ("tiles", "the cards"),
        ("elementalGround", "AGENTS.md: no mark"),
        ("elementCast", "what it did is on each card it touched"),
        ("flippedTileIds", "the turned cards"),
        ("matchedPairs", "the HUD"),
        ("cursedPairKey", "a ring in the study"),
        ("wardPairKey", "a triangle"),
        ("bountyPairKey", "a ring"),
        ("floorTag", "the HUD"),
        ("floorArchetypeId", "the room"),
        ("featuredObjectiveId", "the HUD"),
        ("cycleFloor", "no rule the player acts on"),
        ("actTitle", "the HUD"),
        ("actFloorNumber", "the HUD"),
        ("actFloorCount", "the HUD"),
        ("biomeTitle", "the HUD"),
        ("biomeTone", "the HUD"),
        ("colossus", "props.rs"),
        ("fold", "props.rs: the wall"),
        ("beneath", "props.rs: the edge of the card below"),
        ("layerKey", "a name for the renderer"),
        ("spent", "gone from the board"),
    ];

    #[test]
    fn every_board_field_says_where_it_is_read() {
        for field in fields("BoardState") {
            assert!(BOARD.iter().any(|(name, _)| *name == field), "BoardState.{field} is shown nowhere: say where, or why not");
        }
    }

    #[test]
    fn a_back_never_tells_its_pair_apart() {
        let plain = Facts::default();
        for (field, value) in [
            ("findableKind", json!("curio")),
            ("tileTraitKind", json!("echo")),
            ("hourglass", json!(3)),
            ("turncoat", json!("tide")),
            ("wanderer", json!(true)),
            ("sleeper", json!(true)),
        ] {
            let mut with = serde_json::Map::new();
            with.insert(field.into(), value);
            assert_eq!(seen(Value::Object(with), &plain), seen(json!({}), &plain), "{field} shows on a face-down card");
        }
        assert_eq!(seen(json!({ "mask": "moss" }), &plain).suit, Some(Suit::Moss));
        assert_eq!(seen(json!({ "turncoatDealt": "bone", "turncoat": "tide" }), &plain).suit, Some(Suit::Bone));
        let elements = Facts { element_pairs: true, ..Default::default() };
        assert_eq!(seen(json!({}), &elements).suit, None);
        assert_eq!(seen(json!({ "state": "flipped" }), &elements).suit, Some(Suit::Ember));
    }

    #[test]
    fn the_run_marks_its_cards() {
        let id = || HashSet::from(["a".to_string()]);
        let key = || Some("p".to_string());
        let has = |facts: Facts, state: &str, mark: Mark| {
            let look = seen(json!({ "state": state }), &facts);
            assert!(look.back.contains(&mark) || look.face.contains(&mark), "{mark:?}");
        };
        has(Facts { pinned: id(), ..Default::default() }, "hidden", Mark::Pin);
        has(Facts { seen: id(), ..Default::default() }, "hidden", Mark::Seen);
        has(Facts { sticky: Some(0), ..Default::default() }, "hidden", Mark::Lock("wait"));
        has(Facts { ward: key(), spotlight: true, ..Default::default() }, "hidden", Mark::Ward);
        has(Facts { bounty: key(), spotlight: true, ..Default::default() }, "hidden", Mark::Bounty);
        has(Facts { anchor: key(), ..Default::default() }, "hidden", Mark::Anchor);
        has(Facts { cursed: key(), study: true, ..Default::default() }, "hidden", Mark::Curse);
        has(Facts { zone: true, ..Default::default() }, "flipped", Mark::Edge(0x59b4d9));
        // Out of the study the curse says nothing.
        assert!(!seen(json!({}), &Facts { cursed: key(), ..Default::default() }).face.contains(&Mark::Curse));
    }

    #[test]
    fn a_frozen_card_says_so_and_for_how_long() {
        let back = seen(json!({ "frost": 2, "fuse": 3 }), &Facts::default()).back;
        assert_eq!(back, vec![Mark::Veil, Mark::Ice(2), Mark::Fuse(3, true), Mark::Lock("frozen")]);
    }
}
