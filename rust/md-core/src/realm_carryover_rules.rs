//! `realm-carryover-rules.ts`: what a realm floor sends on to the next (`applyRealmChill`).

use serde_json::json;

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::element_alchemy_rules::element_would_land;
use crate::realm_hold_policy::reconcile_realm_holds;
use crate::rng::{hash_string_to_seed, mulberry, shuffle_with_rng};
use crate::state::{nni, Board};

pub const CHILL_FROST_TURNS: f64 = 2.0;

/// `applyRealmChill(board, chill, runSeed, rulesVersion)`.
pub fn apply_realm_chill(mut board: Board, chill: f64, run_seed: f64, rules: f64) -> Board {
    let count = nni(chill);
    if count == 0.0 {
        return board;
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "realm-chill:{}:{}:{}",
        num_to_string(run_seed.floor()),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let candidates: Vec<String> = board
        .tiles
        .iter()
        .filter(|t| t.state == "hidden" && !is_singleton_utility_pair_key(&t.pair_key) && element_would_land(t, "bone"))
        .map(|t| t.id.clone())
        .collect();
    let mut chosen: Vec<String> = Vec::new();
    let mut keys: Vec<String> = Vec::new();
    for id in shuffle_with_rng(&mut rng, &candidates) {
        if chosen.len() as f64 >= count {
            break;
        }
        let tile = board.tile(&id).expect("candidate on the board");
        if keys.contains(&tile.pair_key) {
            continue;
        }
        keys.push(tile.pair_key.clone());
        chosen.push(id);
    }
    let before = board.tiles.clone();
    let mut tiles = board.tiles.clone();
    for tile in tiles.iter_mut() {
        if chosen.contains(&tile.id) {
            tile.rest.insert("frost".into(), json!(CHILL_FROST_TURNS));
        }
    }
    let columns = board.rest.get("columns").and_then(serde_json::Value::as_f64).unwrap_or(f64::NAN);
    reconcile_realm_holds(&mut tiles, columns, Some(&before), &[]);
    board.tiles = tiles;
    board
}

const SMOKE_MAX: f64 = 3.0;
const CHILL_FROZEN_THRESHOLD: f64 = 4.0;
const CHILL_CARDS: f64 = 2.0;
const ATTUNEMENT_GOLD_STEP: f64 = 0.25;
const ATTUNEMENT_FULL_STEP_LEVELS: f64 = 3.0;
const ATTUNEMENT_DEEP_GOLD_STEP: f64 = 0.05;
const ATTUNEMENT_PER_CLEAR: f64 = 1.0;
const ATTUNEMENT_CLEAN_BONUS: f64 = 1.0;
const ATTUNEMENT_FADE: f64 = 1.0;

/// `attunementGoldBonus`.
pub fn attunement_gold_bonus(level: f64) -> f64 {
    let depth = nni(level);
    ATTUNEMENT_GOLD_STEP * ATTUNEMENT_FULL_STEP_LEVELS.min(depth) + ATTUNEMENT_DEEP_GOLD_STEP * 0f64.max(depth - ATTUNEMENT_FULL_STEP_LEVELS)
}

/// `realmFloorWasClean`.
fn realm_floor_was_clean(run: &crate::state::RunState, realm_id: &str, turns_taken: f64, par_turns: f64) -> bool {
    match realm_id {
        "frost" => run.nni("realmFrozenThisFloor") == 0.0,
        "ember" => run.nni("realmBurnoutsThisFloor") == 0.0,
        "tide" | "storm" => nni(turns_taken) <= nni(par_turns),
        "grove" => run.nni("realmVinesCutThisFloor") >= 2.0,
        _ => false,
    }
}

pub struct RealmCarryover {
    pub realm_smoke: f64,
    pub realm_chill: f64,
    pub realm_attunement: serde_json::Map<String, serde_json::Value>,
    pub attuned: Option<String>,
}

/// `realmCarryoverAtClear`, for a run in a realm (`realmId` given; the floor clear asks only then).
pub fn realm_carryover_at_clear(run: &crate::state::RunState, realm_id: &str, turns_taken: f64, par_turns: f64) -> RealmCarryover {
    let mut attunement = run.get("realmAttunement").and_then(serde_json::Value::as_object).cloned().unwrap_or_default();
    let clean = realm_floor_was_clean(run, realm_id, turns_taken, par_turns);
    let before = crate::state::nni_value(attunement.get(realm_id));
    let others: Vec<String> = attunement.keys().filter(|k| k.as_str() != realm_id).cloned().collect();
    for other in others {
        let faded = 0f64.max(crate::state::nni_value(attunement.get(&other)) - ATTUNEMENT_FADE);
        if faded > 0.0 {
            attunement.insert(other, json!(faded));
        } else {
            attunement.shift_remove(&other);
        }
    }
    attunement.insert(realm_id.into(), json!(before + ATTUNEMENT_PER_CLEAR + if clean { ATTUNEMENT_CLEAN_BONUS } else { 0.0 }));
    RealmCarryover {
        realm_smoke: SMOKE_MAX.min(run.nni("realmBurnoutsThisFloor")),
        realm_chill: if run.nni("realmFrozenThisFloor") >= CHILL_FROZEN_THRESHOLD { CHILL_CARDS } else { 0.0 },
        realm_attunement: attunement,
        attuned: Some(realm_id.into()),
    }
}
