//! `realm-rules.ts` (with `dread-rules.ts`'s `countDreadFloor` and `secondary-objective-rules.ts`'s
//! `featuredRecipePairKeys`): the realm a floor is entered in, and the deck it deepens.

use serde_json::{json, Value};

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index, shuffle_with_rng};
use crate::state::{nni, nni_value, Board, RunState};

pub const REALM_IDS: [&str; 5] = ["frost", "ember", "tide", "storm", "grove"];
pub const REALM_RULES_VERSION: f64 = 51.0;
pub const DEEP_DECK_SHARE: f64 = 0.5;

#[derive(Clone, Debug, PartialEq)]
pub struct RealmDoor {
    pub realm_id: String,
    pub severity: String,
    pub confluence: Option<Value>,
}

pub fn is_realm_id(value: Option<&Value>) -> bool {
    value.and_then(Value::as_str).is_some_and(|s| REALM_IDS.contains(&s))
}

fn is_severity(value: Option<&Value>) -> bool {
    matches!(value.and_then(Value::as_str), Some("calm" | "wild" | "raging"))
}

/// `runRealmId`.
pub fn run_realm_id(run: &RunState) -> Option<String> {
    let value = run.get("realmId");
    if is_realm_id(value) { value.and_then(Value::as_str).map(str::to_string) } else { None }
}

/// `openingRealmDoor`.
pub fn opening_realm_door(run_seed: f64) -> RealmDoor {
    let mut rng = mulberry(hash_string_to_seed(&format!("realm-open:{}", num_to_string(run_seed.floor()))));
    RealmDoor { realm_id: REALM_IDS[pick_rng_index(&mut rng, REALM_IDS.len())].into(), severity: "calm".into(), confluence: None }
}

fn door_from(value: &Value) -> Option<RealmDoor> {
    if is_realm_id(value.get("realmId")) && is_severity(value.get("severity")) {
        Some(RealmDoor {
            realm_id: value["realmId"].as_str()?.into(),
            severity: value["severity"].as_str()?.into(),
            confluence: value.get("confluence").cloned(),
        })
    } else {
        None
    }
}

/// `nextFloorRealmDoor`.
pub fn next_floor_realm_door(run: &RunState) -> Option<RealmDoor> {
    if let Some(next) = run.get("nextRealm").filter(|v| !v.is_null()) {
        if let Some(door) = door_from(next) {
            return Some(door);
        }
    }
    if let Some(Value::Array(doors)) = run.get("realmDoors") {
        if let Some(first) = doors.first() {
            if let Some(door) = door_from(first) {
                return Some(door);
            }
        }
    }
    let current = run_realm_id(run)?;
    let secondary = run
        .get("realmSecondaryId")
        .filter(|v| is_realm_id(Some(v)) && v.as_str() != Some(current.as_str()))
        .cloned();
    let severity = match run.get("realmSeverity").and_then(Value::as_str) {
        Some(s @ ("calm" | "wild" | "raging")) => s.to_string(),
        _ => "calm".into(),
    };
    Some(RealmDoor { realm_id: current, severity, confluence: secondary })
}

/// `featuredRecipePairKeys` (`secondary-objective-rules.ts`).
pub fn featured_recipe_pair_keys(board: &Board) -> Vec<String> {
    let id = board.str("featuredObjectiveId");
    if id != Some("amplified_reaction") && id != Some("calm_reaction") {
        return vec![];
    }
    let (primer, catalyst) = if id == Some("calm_reaction") { ("tide", "bone") } else { ("ember", "tide") };
    let mut pairs: Vec<(String, Option<String>)> = Vec::new();
    for tile in &board.tiles {
        let suit = tile.suit().map(str::to_string);
        match pairs.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1 = suit,
            None => pairs.push((tile.pair_key.clone(), suit)),
        }
    }
    let mut out: Vec<String> = Vec::new();
    for key in pairs.iter().filter(|(_, s)| s.as_deref() == Some(primer)).take(2).map(|(k, _)| k.clone())
        .chain(pairs.iter().filter(|(_, s)| s.as_deref() == Some(catalyst)).take(1).map(|(k, _)| k.clone()))
    {
        if !out.contains(&key) {
            out.push(key);
        }
    }
    out
}

/// `featuredRecipeElementPairKeys`.
pub fn featured_recipe_element_pair_keys(board: &Board) -> Vec<String> {
    let id = board.str("featuredObjectiveId");
    if id != Some("amplified_reaction") && id != Some("calm_reaction") {
        return vec![];
    }
    let suits: [&str; 2] = if id == Some("calm_reaction") { ["tide", "bone"] } else { ["ember", "tide"] };
    let mut out: Vec<String> = Vec::new();
    for tile in &board.tiles {
        if tile.suit().is_some_and(|s| suits.contains(&s)) && !out.contains(&tile.pair_key) {
            out.push(tile.pair_key.clone());
        }
    }
    out
}

fn element_for_realm(realm_id: &str) -> Option<&'static str> {
    match realm_id {
        "ember" => Some("ember"),
        "tide" => Some("tide"),
        "grove" => Some("moss"),
        "frost" => Some("bone"),
        _ => None,
    }
}

/// `deepenFloorDeck`.
pub fn deepen_floor_deck(board: Board, realm_id: &str, depth: f64, run_seed: f64, rules_version: f64) -> Board {
    let recipe = if rules_version >= 64.0 { featured_recipe_pair_keys(&board) } else { vec![] };
    let element = element_for_realm(realm_id);
    let levels = nni(depth);
    let Some(element) = element else { return board };
    if levels == 0.0 {
        return board;
    }
    let mut suit_by_pair: Vec<(String, String)> = Vec::new();
    for tile in &board.tiles {
        let Some(suit) = tile.suit() else { continue };
        if is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match suit_by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1 = suit.to_string(),
            None => suit_by_pair.push((tile.pair_key.clone(), suit.to_string())),
        }
    }
    let own = suit_by_pair.iter().filter(|(_, s)| s == element).count() as f64;
    let take = levels.min((suit_by_pair.len() as f64 * DEEP_DECK_SHARE).floor() - own);
    if take <= 0.0 {
        return board;
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "realm-deck:{}:{}:{}",
        num_to_string(run_seed.floor()),
        num_to_string(rules_version),
        num_to_string(board.level)
    )));
    let candidates: Vec<String> =
        suit_by_pair.iter().filter(|(k, s)| s != element && !recipe.contains(k)).map(|(k, _)| k.clone()).collect();
    let taken: Vec<String> = shuffle_with_rng(&mut rng, &candidates).into_iter().take(take as usize).collect();
    let mut board = board;
    for tile in board.tiles.iter_mut() {
        if taken.contains(&tile.pair_key) {
            tile.rest.insert("suit".into(), json!(element));
        }
    }
    board
}

/// `freshRealmFloorCounters`.
pub fn fresh_realm_floor_counters() -> Vec<(&'static str, Value)> {
    vec![
        ("realmWeatherThisFloor", json!(0)),
        ("realmReactionsThisFloor", json!(0)),
        ("realmDousedThisFloor", json!(0)),
        ("realmBurnoutsThisFloor", json!(0)),
        ("realmVinesCutThisFloor", json!(0)),
        ("realmFrozenThisFloor", json!(0)),
        ("realmBacklashesThisFloor", json!(0)),
        ("realmTipsThisFloor", json!(0)),
        ("elementCastsThisFloor", json!(0)),
        ("elementEmpoweredThisFloor", json!(0)),
        ("elementNeutralizedThisFloor", json!(0)),
        ("elementReactionsThisFloor", json!(0)),
        ("amplifiedGoalThisFloor", json!(false)),
        ("calmGoalThisFloor", json!(false)),
        ("realmStillTurns", json!(0)),
        ("lastRealmEvent", Value::Null),
        ("lastElementCastEvent", Value::Null),
        ("realmLitTileIds", json!([])),
        ("realmPeaksThisFloor", json!(0)),
    ]
}

/// `enterRealmFloor(run, board, door)`: the board and the run fields to write (in TS spread order).
pub fn enter_realm_floor(run: &RunState, board: Board, door: Option<&RealmDoor>) -> (Board, Vec<(&'static str, Value)>) {
    enter_realm_floor_with(
        run.run_seed,
        run.run_rules_version,
        run.get("realmAttunement"),
        run.nni("dreadRagingFloors"),
        run.nni("dreadWildFloors"),
        board,
        door,
    )
}

/// `enterRealmFloor` on the run fields it reads (`runSeed`, `runRulesVersion`, `realmAttunement`, the Dread counts).
pub fn enter_realm_floor_with(
    run_seed: f64,
    rules_version: f64,
    attunement: Option<&Value>,
    raging_before: f64,
    wild_before: f64,
    board: Board,
    door: Option<&RealmDoor>,
) -> (Board, Vec<(&'static str, Value)>) {
    let Some(door) = door else { return (board, vec![]) };
    if nni(rules_version) < REALM_RULES_VERSION {
        return (board, vec![]);
    }
    let depth = attunement.and_then(|a| a.get(&door.realm_id)).map_or(0.0, |v| nni_value(Some(v)));
    let board = deepen_floor_deck(board, &door.realm_id, depth, run_seed, rules_version);
    let secondary = match &door.confluence {
        Some(c) if is_realm_id(Some(c)) && c.as_str() != Some(door.realm_id.as_str()) => c.clone(),
        _ => Value::Null,
    };
    let raging = raging_before + if door.severity == "raging" { 1.0 } else { 0.0 };
    let wild = wild_before + if door.severity == "wild" { 1.0 } else { 0.0 };
    let mut fields: Vec<(&'static str, Value)> = vec![
        ("realmId", json!(door.realm_id)),
        ("realmSeverity", json!(door.severity)),
        ("realmSecondaryId", secondary),
        ("realmDoors", Value::Null),
        ("nextRealm", Value::Null),
        ("dreadRagingFloors", json!(raging)),
        ("dreadWildFloors", json!(wild)),
    ];
    fields.extend(fresh_realm_floor_counters());
    (board, fields)
}

const CONFLUENCE_GOLD_MULTIPLIER: f64 = 2.0;
const CONFLUENCE_FIRST_FLOOR: f64 = 4.0;
const CONFLUENCE_CHANCE: f64 = 0.34;
const REALM_DOOR_COUNT: usize = 3;

/// `REALM_SEVERITIES[severity].goldMultiplier`.
fn severity_gold_multiplier(severity: &str) -> f64 {
    match severity {
        "wild" => 1.25,
        "raging" => 1.5,
        _ => 1.0,
    }
}

/// `realmClearGold`.
pub fn realm_clear_gold(base_gold: f64, severity: Option<&str>, confluence: bool, attunement: f64) -> f64 {
    let multiplier = if confluence { CONFLUENCE_GOLD_MULTIPLIER } else { severity.map(severity_gold_multiplier).unwrap_or(1.0) };
    (nni(base_gold) * (multiplier + crate::realm_carryover_rules::attunement_gold_bonus(attunement)) + 0.5).floor()
}

/// `rollRealmDoors`: the doors a clear offers, as the JSON the run stores (`{realmId, severity, confluence?}`).
pub fn roll_realm_doors(run_seed: f64, cleared_level: f64, ended_in: Option<&str>) -> Vec<Value> {
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "realm-doors:{}:{}",
        num_to_string(run_seed.floor()),
        num_to_string(cleared_level.floor())
    )));
    let others: Vec<&str> = REALM_IDS.iter().copied().filter(|id| Some(*id) != ended_in).collect();
    let others = shuffle_with_rng(&mut rng, &others);
    let realms: Vec<&str> = match ended_in {
        Some(ended) => vec![ended, others[0], others[1]],
        None => others.iter().copied().take(REALM_DOOR_COUNT).collect(),
    };
    let severities = shuffle_with_rng(&mut rng, &["calm", "wild", "raging"]);
    let doors: Vec<(&str, &str)> = realms.iter().enumerate().map(|(i, r)| (*r, *severities.get(i).unwrap_or(&"wild"))).collect();
    let shown = shuffle_with_rng(&mut rng, &doors);
    let mut out: Vec<Value> = shown.iter().map(|(r, s)| json!({ "realmId": r, "severity": s })).collect();
    if cleared_level + 1.0 >= CONFLUENCE_FIRST_FLOOR && rng() < CONFLUENCE_CHANCE {
        if let Some(wild) = shown.iter().position(|(_, s)| *s == "wild") {
            let host = shown[wild].0;
            let partners: Vec<&str> = REALM_IDS.iter().copied().filter(|id| *id != host).collect();
            let partner = partners[pick_rng_index(&mut rng, partners.len())];
            out[wild].as_object_mut().expect("door").insert("confluence".into(), json!(partner));
        }
    }
    out
}

/// `chooseRealmDoor`: at a floor clear, the door at `index` names the next floor's realm (`nextRealm`), with its
/// confluence when that is another realm. Anything else leaves the run as it is.
pub fn choose_realm_door(run: &RunState, index: usize) -> RunState {
    let door = run.get("realmDoors").and_then(Value::as_array).and_then(|doors| doors.get(index)).cloned();
    let Some(door) = door.filter(|_| run.status == "levelComplete") else { return run.clone() };
    if !is_realm_id(door.get("realmId")) || !is_severity(door.get("severity")) {
        return run.clone();
    }
    let mut next = serde_json::Map::new();
    next.insert("realmId".into(), door["realmId"].clone());
    next.insert("severity".into(), door["severity"].clone());
    if is_realm_id(door.get("confluence")) && door.get("confluence") != door.get("realmId") {
        next.insert("confluence".into(), door["confluence"].clone());
    }
    let mut out = run.clone();
    out.set("nextRealm", Value::Object(next));
    out
}
