//! The rules-114 relic pool (`relic-pool-rules.ts`, `relic-pool-hooks.ts`, the family files): the shared scratch and
//! trigger helpers, and the hooks ported so far. A hook acts only when its relic is held, ready (`*_POOL_READY`) and
//! the run's rules reach its `relicPoolFromFor`.

use serde_json::{json, Map, Value};

use crate::flip::WILD_PAIR_KEY;
use crate::state::{nni_value, string_array, Board, RunState, Tile};

pub const RELIC_POOL_FROM: u32 = 114;
const RELIC_TRIGGER_LOG_MAX: usize = 12;
const RELIC_TRIGGER_TOTALS_MAX: usize = 600;

/// Every ready pool relic (`RELIC_POOL_READY`), with the rules it acts from (`relicPoolFromFor`), in hook order
/// (`RELIC_POOL_HOOKS`: trait, board, risk, wayfinding, kindling, workshop, loom, harvest, forge).
pub const READY: &[(&str, u32)] = &[
    ("lead_apron", 114),
    ("conduit_coil", 114),
    ("stasis_anchor", 114),
    ("cinder_heart", 114),
    ("bone_heart", 114),
    ("cartographers_pin", 114),
    ("hot_streak", 114),
    ("blood_price", 114),
    ("mend_thread", 114),
    ("compass_needle", 117),
    ("masons_square", 118),
    ("lodestone", 118),
    ("bellows", 119),
    ("jewelers_loupe", 120),
    ("gravediggers_spade", 120),
    ("pendulum", 123),
    ("scythe", 126),
    ("flint", 127),
];

/// The live pool relics on this run, in hook order (`live`).
pub fn live(run: &RunState) -> Vec<&'static str> {
    if run.rules() < RELIC_POOL_FROM {
        return Vec::new();
    }
    READY
        .iter()
        .filter(|(id, from)| run.has_relic(id) && run.rules() >= *from)
        .map(|(id, _)| *id)
        .collect()
}

/// `inStudy`: a card turned while the study's clock runs is a Flurry grab.
pub fn in_study(before: &RunState) -> bool {
    before.timer_state.memorize_remaining_ms.is_some()
}

fn showable(tile: &Tile) -> bool {
    tile.state == "hidden" && tile.pair_key != WILD_PAIR_KEY
}

fn real_card(tile: &Tile) -> bool {
    tile.pair_key != WILD_PAIR_KEY
}

fn object(run: &RunState, key: &str) -> Map<String, Value> {
    run.get(key).and_then(Value::as_object).cloned().unwrap_or_default()
}

/// `poolFloorScratch`.
pub fn floor_scratch(run: &RunState, id: &str) -> Map<String, Value> {
    object(run, "relicPoolFloorState").get(id).and_then(Value::as_object).cloned().unwrap_or_default()
}

/// `withPoolFloorScratch`.
pub fn with_floor_scratch(run: &mut RunState, id: &str, scratch: Map<String, Value>) {
    let mut state = object(run, "relicPoolFloorState");
    state.insert(id.to_string(), Value::Object(scratch));
    run.set("relicPoolFloorState", Value::Object(state));
}

/// `relicUsesThisFloor`.
pub fn uses_this_floor(run: &RunState, id: &str) -> f64 {
    nni_value(object(run, "relicUsesThisFloor").get(id))
}

/// `countRelicUse`.
pub fn count_use(run: &mut RunState, id: &str) {
    let mut uses = object(run, "relicUsesThisFloor");
    let next = uses_this_floor(run, id) + 1.0;
    uses.insert(id.to_string(), next.into());
    run.set("relicUsesThisFloor", Value::Object(uses));
}

/// `recordRelicTrigger`: `trigger` holds id, effect, amount and any extra fields, in the TS's order.
pub fn record_trigger(run: &mut RunState, mut trigger: Map<String, Value>, floor: Option<f64>) {
    let log: Vec<Value> = run.get("relicTriggers").and_then(Value::as_array).cloned().unwrap_or_default();
    let seq = log.last().map(|e| nni_value(e.get("seq"))).unwrap_or(0.0) + 1.0;
    let floor = floor.unwrap_or_else(|| run.board.as_ref().map(|b| b.level).unwrap_or(0.0));
    trigger.insert("seq".into(), seq.into());
    trigger.insert("floor".into(), floor.into());
    let entry = Value::Object(trigger);
    let mut log = log;
    log.push(entry.clone());
    let skip = log.len().saturating_sub(RELIC_TRIGGER_LOG_MAX);
    run.set("relicTriggers", Value::Array(log.split_off(skip)));
    // `countTrigger`.
    let mut totals: Vec<Value> = run.get("relicTriggerTotals").and_then(Value::as_array).cloned().unwrap_or_default();
    let amount = entry.get("amount").and_then(Value::as_f64).filter(|a| a.is_finite()).map(|a| a.max(0.0)).unwrap_or(0.0);
    let id = entry.get("id").cloned().unwrap_or(Value::Null);
    let at = totals.iter().position(|row| row.get("floor").and_then(Value::as_f64) == Some(floor) && row.get("id") == Some(&id));
    match at {
        None => {
            totals.push(json!({ "floor": floor, "id": id, "times": 1, "amount": amount }));
            let skip = totals.len().saturating_sub(RELIC_TRIGGER_TOTALS_MAX);
            totals = totals.split_off(skip);
        }
        Some(at) => {
            let row = totals[at].as_object_mut().expect("row");
            let times = row.get("times").and_then(Value::as_f64).unwrap_or(0.0) + 1.0;
            let total = row.get("amount").and_then(Value::as_f64).unwrap_or(0.0) + amount;
            row.insert("times".into(), times.into());
            row.insert("amount".into(), total.into());
        }
    }
    run.set("relicTriggerTotals", Value::Array(totals));
}

/// `lightPoolCards`: true when anything new was lit (the TS returns the same run otherwise).
pub fn light_cards(run: &mut RunState, id: &str, tile_ids: &[String], effect: &str) -> bool {
    let mut lit: Vec<String> = Vec::new();
    for tile_id in string_array(run.get("lanternLitTileIds")) {
        if !lit.contains(&tile_id) {
            lit.push(tile_id);
        }
    }
    let hidden: Vec<&str> =
        run.board.as_ref().map(|b| b.tiles.iter().filter(|t| t.state == "hidden").map(|t| t.id.as_str()).collect()).unwrap_or_default();
    let mut fresh: Vec<String> = Vec::new();
    for tile_id in tile_ids {
        if !fresh.contains(tile_id) && hidden.contains(&tile_id.as_str()) && !lit.contains(tile_id) {
            fresh.push(tile_id.clone());
        }
    }
    if fresh.is_empty() {
        return false;
    }
    lit.extend(fresh.iter().cloned());
    run.set("lanternLitTileIds", lit.into());
    let mut trigger = Map::new();
    trigger.insert("id".into(), id.into());
    trigger.insert("effect".into(), effect.into());
    trigger.insert("amount".into(), (fresh.len() as f64).into());
    trigger.insert("tileIds".into(), fresh.into());
    record_trigger(run, trigger, None);
    true
}

/// The ids of the face-down partners of `tile` (`partnersHidden`, `pairedHidden`).
fn partners_hidden(board: &Board, tile: &Tile) -> Vec<String> {
    board.tiles.iter().filter(|o| o.id != tile.id && o.pair_key == tile.pair_key && showable(o)).map(|o| o.id.clone()).collect()
}

fn first_card_of_turn(run: &RunState, tile_id: &str) -> bool {
    run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.len() == 1 && b.flipped_tile_ids[0] == tile_id)
}

fn turned_tile<'a>(run: &'a RunState, tile_id: &str) -> Option<&'a Tile> {
    run.board.as_ref()?.tile(tile_id).filter(|t| t.state == "flipped")
}

/// `noteTurned` (forge: unchanged when already noted).
fn note_turned_forge(run: &mut RunState, id: &str, tile_id: &str) {
    let mut scratch = floor_scratch(run, id);
    let mut turned = string_array(scratch.get("tileIds"));
    if turned.iter().any(|t| t == tile_id) {
        return;
    }
    turned.push(tile_id.to_string());
    scratch.insert("tileIds".into(), turned.into());
    with_floor_scratch(run, id, scratch);
}

/// `noteTurned` (harvest: always rewrites the scratch).
fn note_turned_harvest(run: &mut RunState, id: &str, tile_id: &str) {
    let mut scratch = floor_scratch(run, id);
    let mut turned = string_array(scratch.get("tileIds"));
    if !turned.iter().any(|t| t == tile_id) {
        turned.push(tile_id.to_string());
    }
    scratch.insert("tileIds".into(), turned.into());
    with_floor_scratch(run, id, scratch);
}

/// `onPoolFlip`: the live relics answer a card the player turned. `before` is the run before the flip.
pub fn on_pool_flip(before: &RunState, run: &mut RunState, tile_id: &str) -> Result<(), String> {
    for id in live(before) {
        if run.board.is_none() {
            continue;
        }
        match id {
            "bone_heart" => {
                if uses_this_floor(run, "bone_heart") >= 1.0 {
                    continue;
                }
                if turned_tile(run, tile_id).and_then(Tile::suit) != Some("bone") {
                    continue;
                }
                let bones: Vec<String> = run.board.as_ref().unwrap().tiles.iter().filter(|t| t.suit() == Some("bone") && showable(t)).map(|t| t.id.clone()).collect();
                if light_cards(run, "bone_heart", &bones, "reveal") {
                    count_use(run, "bone_heart");
                }
            }
            "compass_needle" => {
                if in_study(before) || !first_card_of_turn(run, tile_id) {
                    continue;
                }
                let board = run.board.as_ref().unwrap();
                let index = board.tile_index(tile_id).unwrap();
                let Some(turned) = turned_tile(run, tile_id).filter(|t| real_card(t)).cloned() else { continue };
                let cols = board.rest.get("columns").and_then(Value::as_f64).unwrap_or(1.0).floor().max(1.0) as usize;
                let share = |a: usize, b: usize| a != b && (a / cols == b / cols || a % cols == b % cols);
                let partners: Vec<String> = board
                    .tiles
                    .iter()
                    .enumerate()
                    .filter(|(cell, t)| *cell != index && t.pair_key == turned.pair_key && showable(t) && share(index, *cell))
                    .map(|(_, t)| t.id.clone())
                    .collect();
                light_cards(run, "compass_needle", &partners, "reveal");
            }
            "lodestone" => {
                if in_study(before) || floor_scratch(run, "lodestone").get("armed") != Some(&Value::Bool(true)) {
                    continue;
                }
                if !first_card_of_turn(run, tile_id) {
                    continue;
                }
                let Some(turned) = turned_tile(run, tile_id).filter(|t| real_card(t)).cloned() else { continue };
                let partners = partners_hidden(run.board.as_ref().unwrap(), &turned);
                if partners.is_empty() {
                    continue;
                }
                light_cards(run, "lodestone", &partners, "reveal");
                with_floor_scratch(run, "lodestone", Map::new());
                count_use(run, "lodestone");
            }
            "pendulum" => {
                if in_study(before) {
                    continue;
                }
                let Some(turned) = turned_tile(run, tile_id).cloned() else { continue };
                let count = nni_value(floor_scratch(run, "pendulum").get("count")) + 1.0;
                let open = uses_this_floor(run, "pendulum") < 4.0;
                let mut scratch = Map::new();
                scratch.insert("count".into(), count.into());
                with_floor_scratch(run, "pendulum", scratch);
                if count % 3.0 != 0.0 || !open || !real_card(&turned) {
                    continue;
                }
                let partners = partners_hidden(run.board.as_ref().unwrap(), &turned);
                if light_cards(run, "pendulum", &partners, "reveal") {
                    count_use(run, "pendulum");
                }
            }
            "scythe" => {
                if !in_study(before) {
                    note_turned_harvest(run, "scythe", tile_id);
                }
            }
            "flint" => {
                if !in_study(before) {
                    note_turned_forge(run, "flint", tile_id);
                }
            }
            // Live relics with no flip hook.
            _ => {}
        }
    }
    Ok(())
}

/// `onPoolFloorClear`: on a floor clear, with `lastLevelResult` written. Of the pool's hooks only Clean Sweep answers a
/// clear, and it is held back (not in `READY`), so no live relic acts: the run is the one it was.
pub fn on_pool_floor_clear(_before: &RunState, run: RunState) -> RunState {
    debug_assert!(!READY.iter().any(|(id, _)| *id == "clean_sweep"), "Clean Sweep became ready: port its onFloorClear");
    run
}
