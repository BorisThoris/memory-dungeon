//! The run state, in the shape `contracts.ts` gives it (`RunState`, `BoardState`, `Tile`), so a TS run reads straight in.
//!
//! Phase 1 types the fields the ported rules read and write. Every other field rides along untouched in `rest`, in the
//! order it came: a rule that is not ported yet cannot change it, so if TS did, the harness sees the difference.
//! Numbers are `f64`, as they are in JS: counters stay exact below 2^53 and every operation rounds as V8's does.

use std::ops::{Deref, DerefMut};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub type Rest = Map<String, Value>;

/// A tile's untyped fields, shared between copies of the tile until one is written. A turn copies the board many times
/// (each rule answers a new board, as in TS) and changes a few cards, so on a 2,048-card floor the copies would be
/// most of its cost. Reads and writes go through `Map` as before.
#[derive(Clone, Debug, Default)]
pub struct TileRest(Arc<Rest>);

impl Serialize for TileRest {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.0.serialize(serializer)
    }
}
impl<'de> Deserialize<'de> for TileRest {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Rest::deserialize(deserializer).map(Self::from)
    }
}

impl TileRest {
    /// `Map::shift_remove`, copying nothing when the key is not there.
    pub fn shift_remove(&mut self, key: &str) -> Option<Value> {
        if self.0.contains_key(key) { Arc::make_mut(&mut self.0).shift_remove(key) } else { None }
    }
}
impl From<Rest> for TileRest {
    fn from(rest: Rest) -> Self {
        TileRest(Arc::new(rest))
    }
}
impl Deref for TileRest {
    type Target = Rest;
    fn deref(&self) -> &Rest {
        &self.0
    }
}
impl DerefMut for TileRest {
    fn deref_mut(&mut self) -> &mut Rest {
        Arc::make_mut(&mut self.0)
    }
}
impl PartialEq for TileRest {
    fn eq(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.0, &other.0) || self.0 == other.0
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tile {
    pub id: String,
    pub pair_key: String,
    pub state: String,
    #[serde(flatten)]
    pub rest: TileRest,
}

impl Tile {
    pub fn suit(&self) -> Option<&str> {
        self.rest.get("suit").and_then(Value::as_str)
    }
    pub fn has(&self, key: &str) -> bool {
        self.rest.get(key).is_some_and(|value| !value.is_null())
    }
    pub fn truthy(&self, key: &str) -> bool {
        self.rest.get(key).is_some_and(js_truthy)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Board {
    pub level: f64,
    pub tiles: Vec<Tile>,
    pub flipped_tile_ids: Vec<String>,
    pub matched_pairs: f64,
    #[serde(flatten)]
    pub rest: Rest,
}

impl Board {
    pub fn tile(&self, id: &str) -> Option<&Tile> {
        self.tiles.iter().find(|tile| tile.id == id)
    }
    pub fn tile_index(&self, id: &str) -> Option<usize> {
        self.tiles.iter().position(|tile| tile.id == id)
    }
    pub fn str(&self, key: &str) -> Option<&str> {
        self.rest.get(key).and_then(Value::as_str)
    }
    pub fn truthy(&self, key: &str) -> bool {
        self.rest.get(key).is_some_and(js_truthy)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerState {
    pub memorize_remaining_ms: Option<f64>,
    pub resolve_remaining_ms: Option<f64>,
    pub debug_reveal_remaining_ms: Option<f64>,
    pub paused_from_status: Option<String>,
    #[serde(flatten)]
    pub rest: Rest,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunState {
    pub status: String,
    pub board: Option<Board>,
    pub stats: Value,
    pub run_seed: f64,
    pub run_rules_version: f64,
    pub timer_state: TimerState,
    pub active_mutators: Vec<String>,
    pub relics: Vec<String>,
    pub flip_history: Vec<String>,
    pub peek_revealed_tile_ids: Vec<String>,
    pub flash_pair_revealed_tile_ids: Vec<String>,
    pub gambit_available_this_floor: bool,
    pub gambit_third_flip_used: bool,
    pub undo_uses_this_floor: f64,
    pub sticky_block_index: Option<f64>,
    pub resolve_delay_multiplier: f64,
    pub echo_feedback_enabled: bool,
    pub recall_focus: f64,
    pub last_level_result: Option<Value>,
    #[serde(flatten)]
    pub rest: Rest,
}

/// The run's typed fields, by their JSON names: `get`, `set` and `nni` read only the rest, so they never see these.
const TYPED_FIELDS: [&str; 19] = [
    "status", "board", "stats", "runSeed", "runRulesVersion", "timerState", "activeMutators", "relics", "flipHistory",
    "peekRevealedTileIds", "flashPairRevealedTileIds", "gambitAvailableThisFloor", "gambitThirdFlipUsed",
    "undoUsesThisFloor", "stickyBlockIndex", "resolveDelayMultiplier", "echoFeedbackEnabled", "recallFocus",
    "lastLevelResult",
];

impl RunState {
    pub fn get(&self, key: &str) -> Option<&Value> {
        debug_assert!(!TYPED_FIELDS.contains(&key), "RunState::get({key}): a typed field");
        self.rest.get(key)
    }
    pub fn set(&mut self, key: &str, value: Value) {
        debug_assert!(!TYPED_FIELDS.contains(&key), "RunState::set({key}): a typed field");
        if let Some(slot) = self.rest.get_mut(key) {
            *slot = value;
        } else {
            self.rest.insert(key.to_string(), value);
        }
    }
    /// `runNonNegativeInteger(run[key])`.
    pub fn nni(&self, key: &str) -> f64 {
        debug_assert!(!TYPED_FIELDS.contains(&key), "RunState::nni({key}): a typed field");
        nni_value(self.rest.get(key))
    }
    pub fn has_mutator(&self, id: &str) -> bool {
        self.active_mutators.iter().any(|m| m == id)
    }
    pub fn has_relic(&self, id: &str) -> bool {
        self.relics.iter().any(|r| r == id)
    }
    pub fn rules(&self) -> u32 {
        self.run_rules_version as u32
    }
}

/// `runNonNegativeInteger`.
pub fn nni(value: f64) -> f64 {
    if value.is_finite() {
        value.floor().max(0.0)
    } else {
        0.0
    }
}

pub fn nni_value(value: Option<&Value>) -> f64 {
    value.and_then(Value::as_f64).map(nni).unwrap_or(0.0)
}

/// JS truthiness of a JSON value.
pub fn js_truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Value::String(s) => !s.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

/// A string array field (`runFilteredStringArray`).
pub fn string_array(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items.iter().filter_map(|v| v.as_str().map(str::to_string)).collect(),
        _ => Vec::new(),
    }
}
