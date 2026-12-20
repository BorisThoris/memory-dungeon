//! `element-ground-rules.ts`: the ground a match paints under and around its cards, and the local chemistry
//! when it meets a different element. A Fold board is refused by the caller (no fold-aware neighbours here).

use serde_json::{json, Value};

use crate::common::orthogonal_neighbour_indices;
use crate::element_alchemy_rules::{element_name, AlchemyLog};
use crate::element_resonance_match_rules::{element_reaction_of, element_reaction_summary, resolve_element_reaction};
use crate::realm_weather_rules::suit_realm;
use crate::state::{Board, Tile};
use crate::tile_identity::{is_singleton_utility_pair_key, is_wild_pair_key};

const SUITS: [&str; 4] = ["ember", "tide", "bone", "moss"];

fn realm_suit(realm: Option<&str>) -> Option<&'static str> {
    let realm = realm?;
    SUITS.iter().copied().find(|s| suit_realm(s) == realm)
}

fn real(tile: &Tile) -> bool {
    !is_singleton_utility_pair_key(&tile.pair_key) && !is_wild_pair_key(&tile.pair_key)
}

/// `readElementalGround`.
pub fn read_elemental_ground(board: &Board) -> Vec<Option<String>> {
    let ground = board.rest.get("elementalGround").and_then(Value::as_array);
    (0..board.tiles.len())
        .map(|i| ground.and_then(|g| g.get(i)).and_then(Value::as_str).filter(|s| SUITS.contains(s)).map(str::to_string))
        .collect()
}

/// `groundAnchoredTileIds`.
pub fn ground_anchored_tile_ids(tiles: &[Tile], ground: &[Option<String>]) -> Vec<String> {
    tiles
        .iter()
        .enumerate()
        .filter(|(i, t)| t.state == "hidden" && (ground.get(*i).and_then(|g| g.as_deref()) == Some("bone") || t.truthy("rime")))
        .map(|(_, t)| t.id.clone())
        .collect()
}

/// `GroundCastResult`.
#[derive(Clone, Debug)]
pub struct GroundCast {
    pub reaction_impact: Option<Value>,
    pub ground: Vec<Option<String>>,
    pub cells: f64,
    pub touched_tile_ids: Vec<String>,
    pub lit_tile_ids: Vec<String>,
    pub gold: f64,
    pub score: f64,
    pub still_turns: f64,
    pub resonance_gain: f64,
    pub reaction_elements: Vec<String>,
    pub reaction: Option<String>,
    pub detail: String,
    pub quench_fire: bool,
}

fn push_unique(list: &mut Vec<String>, id: String) {
    if !list.contains(&id) {
        list.push(id);
    }
}

/// `castElementalGround` (mutates `tiles`).
#[allow(clippy::too_many_arguments)]
pub fn cast_elemental_ground(
    tiles: &mut [Tile],
    dirty: &mut [bool],
    columns: f64,
    previous: &[Option<String>],
    group_tile_ids: &[String],
    reaction_tile_ids: &[String],
    suit: &str,
    realm_id: &str,
    secondary_id: Option<&str>,
    alchemy: &mut AlchemyLog,
    fold: Option<&crate::board_fold_rules::BoardFold>,
) -> GroundCast {
    let mut ground: Vec<Option<String>> = (0..tiles.len()).map(|i| previous.get(i).cloned().flatten()).collect();
    let mut sources: Vec<usize> = group_tile_ids.iter().filter_map(|id| tiles.iter().position(|t| t.id == *id)).collect();
    sources.sort_unstable();
    let mut footprint: Vec<usize> = Vec::new();
    for &i in sources.iter() {
        if !footprint.contains(&i) {
            footprint.push(i);
        }
    }
    for &i in sources.iter() {
        for n in orthogonal_neighbour_indices(i, columns.max(1.0), tiles.len(), fold) {
            if !footprint.contains(&n) {
                footprint.push(n);
            }
        }
    }
    let neighbours: Vec<usize> = footprint.iter().copied().filter(|&i| tiles.get(i).is_some_and(|t| t.state == "hidden" && real(t))).collect();
    let mut touched: Vec<String> = Vec::new();
    let mut lit: Vec<String> = Vec::new();
    let mut notes: Vec<String> = Vec::new();
    let prev_at = |i: usize| previous.get(i).cloned().flatten();
    let mut gold = if sources.iter().any(|&i| prev_at(i).as_deref() == Some("moss")) { 1.0 } else { 0.0 };
    if gold > 0.0 {
        notes.push("Roots harvested +1 gold".into());
    }
    let primary = realm_suit(Some(realm_id));
    let substrate = if primary == Some(suit) { realm_suit(secondary_id).or(primary) } else { primary };
    let mut origins: Vec<usize> = reaction_tile_ids.iter().filter_map(|id| tiles.iter().position(|t| t.id == *id)).collect();
    origins.sort_unstable();
    let met: Option<String> = origins
        .iter()
        .map(|&i| prev_at(i).or(substrate.map(str::to_string)))
        .find(|other| other.as_deref().is_some_and(|o| o != suit))
        .flatten();
    let reaction = met.as_deref().and_then(|m| element_reaction_of(suit, m));
    for &i in &footprint {
        ground[i] = Some(suit.to_string());
    }
    let chemistry = reaction.map(|r| resolve_element_reaction(r.kind, 1.0, tiles, dirty, &neighbours, Some(alchemy)));
    if let (Some(chem), Some(r)) = (&chemistry, reaction) {
        gold += chem.gold;
        for id in &chem.touched_tile_ids {
            push_unique(&mut touched, id.clone());
        }
        for id in &chem.lit_tile_ids {
            push_unique(&mut lit, id.clone());
        }
        notes.push(format!(
            "{} + {} ground → {}: {}",
            element_name(suit),
            element_name(met.as_deref().unwrap()),
            r.name,
            element_reaction_summary(r.kind, 1.0)
        ));
        if r.kind == "freezeover" {
            for &i in &footprint {
                ground[i] = Some("bone".into());
            }
        }
        if r.kind == "flood" {
            for &i in &footprint {
                ground[i] = Some("moss".into());
            }
        }
    }
    if realm_id == "storm" || secondary_id == Some("storm") {
        if let Some(&index) = neighbours.iter().find(|&&i| !lit.contains(&tiles[i].id)) {
            lit.push(tiles[index].id.clone());
            notes.push("Storm reveals an extra face".into());
        }
    }
    for id in lit.clone() {
        push_unique(&mut touched, id);
    }
    if notes.is_empty() {
        notes.push(match suit {
            "bone" => "Ice anchors the ground".to_string(),
            "moss" => "Roots planted for your next match".to_string(),
            _ => format!("{} ground spreads", element_name(suit)),
        });
    }
    let reaction_impact = chemistry.as_ref().map(|c| {
        json!({
            "kind": c.kind, "scope": "ground", "potency": c.potency, "sourceCells": origins,
            "changes": c.changes, "gold": c.gold, "score": c.score, "stillTurns": c.still_turns, "resonanceGain": c.resonance_gain
        })
    });
    GroundCast {
        reaction_impact,
        ground,
        cells: footprint.len() as f64,
        touched_tile_ids: touched,
        lit_tile_ids: lit,
        gold,
        score: chemistry.as_ref().map_or(0.0, |c| c.score),
        still_turns: chemistry.as_ref().map_or(0.0, |c| c.still_turns),
        resonance_gain: chemistry.as_ref().map_or(0.0, |c| c.resonance_gain),
        reaction_elements: reaction.map(|r| r.elements.iter().map(|s| s.to_string()).collect()).unwrap_or_default(),
        reaction: reaction.map(|r| r.name.to_string()),
        detail: notes.join(" · "),
        quench_fire: reaction.is_some_and(|r| r.kind == "steam" || r.kind == "melt"),
    }
}
