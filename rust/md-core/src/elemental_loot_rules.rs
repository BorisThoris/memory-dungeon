//! `elemental-loot-rules.ts`: the forged focus ranks a cast reads (`focusOf`, `applyForgedCast`), and whether a clear drops essence.

use serde_json::{json, Value};

use crate::element_alchemy_rules::tile_charge;
use crate::state::{nni, nni_value, RunState, Tile};

/// `focusOf`: the run's forged rank of an element.
pub fn focus_of(run: &RunState, suit: &str) -> f64 {
    nni_value(run.get("elementalFocus").and_then(|f| f.get(suit)))
}

pub struct ForgedCast {
    pub lit: Vec<String>,
    pub charged: Vec<String>,
    pub bloomed: Vec<String>,
}

/// `applyForgedCast` (mutates `tiles`).
pub fn apply_forged_cast(tiles: &mut [Tile], dirty: &mut [bool], touched_ids: &[String], suit: &str, rank: f64) -> ForgedCast {
    let mut remaining = nni(rank);
    let mut out = ForgedCast { lit: vec![], charged: vec![], bloomed: vec![] };
    let mut index = 0;
    while index < tiles.len() && remaining > 0.0 {
        let tile = &tiles[index];
        if !touched_ids.contains(&tile.id) || tile.state != "hidden" {
            index += 1;
            continue;
        }
        let id = tile.id.clone();
        if suit == "ember" && tile.has("fuse") {
            let charge = tile_charge(tile) + 1.0;
            tiles[index].rest.shift_remove("fuse");
            tiles[index].rest.insert("empowered".into(), json!(charge));
            dirty[index] = true;
            out.charged.push(id);
            remaining -= 1.0;
        } else if suit == "tide" {
            out.lit.push(id);
            remaining -= 1.0;
        } else if suit == "moss" && tile.rest.get("seeded").and_then(Value::as_f64) == Some(1.0) {
            tiles[index].rest.insert("seeded".into(), json!(2));
            dirty[index] = true;
            out.bloomed.push(id);
            remaining -= 1.0;
        }
        index += 1;
    }
    out
}

const ELEMENTAL_LOOT_RULES_VERSION: f64 = 55.0;

/// `usesElementalLoot`.
pub fn uses_elemental_loot(run: &RunState) -> bool {
    run.run_rules_version >= ELEMENTAL_LOOT_RULES_VERSION && run.run_rules_version < 58.0
}
