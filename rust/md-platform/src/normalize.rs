//! `normalizeUnknownSaveData` (`src/shared/save-data.ts`) and every sub-normalizer it reaches, ported line for line
//! over `serde_json::Value`. Each function names its TS original; output objects are built in the TS's key order.
//!
//! The boundary tolerates anything: a value that is not an object reads as the default save, a field of the wrong
//! type reads as its default, a damaged list entry is dropped, and fields the TS does not know are not kept (as the
//! TS drops them). `normalize_unknown_save_data_or_throw` is the stricter door both TS loaders use.

use indexmap::IndexSet;
use serde_json::{json, Map, Value};

use crate::catalog::*;
use crate::js::{self, array, finite, max, min, num, number, record, run_non_negative_integer as nni, utf16_len, utf16_slice};
use crate::journal_schema::normalize_journal_snapshot;
use crate::js_date::date_parse;

type Obj = Map<String, Value>;

fn get<'a>(map: Option<&'a Obj>, key: &str) -> Option<&'a Value> {
    map.and_then(|m| m.get(key))
}

fn is_str_in(value: Option<&Value>, list: &[&str]) -> bool {
    matches!(value, Some(Value::String(s)) if list.contains(&s.as_str()))
}

/// `PERSISTED_COLLECTION_LIMITS`.
const ENCORE_PAIR_KEYS_LIMIT: usize = if cfg!(feature = "break-parity") { 79 } else { 80 };
const ENTRY_TEXT_LENGTH: usize = 128;
const INSPECTED_ENTRIES: usize = 1024;
const UNLOCK_TAGS_LIMIT: usize = 128;

const RUN_END_REASONS: &[&str] =
    &["turn_ceiling", "miss_budget", "quit", "contract", "pass_and_play_final_floor", "warden_cleared", "rent_unpaid", "slain"];
const DISPLAY_MODE_VALUES: &[&str] = &["windowed", "fullscreen"];
const GRAPHICS_QUALITY_VALUES: &[&str] = &["low", "medium", "high"];
const BOARD_SCREEN_SPACE_AA_VALUES: &[&str] = &["auto", "smaa", "msaa", "off"];
const BOARD_PRESENTATION_VALUES: &[&str] = &["standard", "spaghetti", "breathing"];
const CAMERA_VIEWPORT_MODE_PREFERENCE_VALUES: &[&str] = &["auto", "always", "never"];
const WEAKER_SHUFFLE_MODE_VALUES: &[&str] = &["full", "rows_only"];

/// `SETTINGS_NUMERIC_RANGES`.
pub const UI_SCALE_RANGE: (f64, f64) = (0.8, 1.2);
const VOLUME_RANGE: (f64, f64) = (0.0, 1.0);
const SHAKE_RANGE: (f64, f64) = (0.0, 1.0);
const RESOLVE_DELAY_RANGE: (f64, f64) = (0.5, 2.5);

/// `DEFAULT_KEY_BINDINGS` (`key-bindings.ts`), in `KEY_ACTION_IDS` order.
pub const DEFAULT_KEY_BINDINGS: &[(&str, &str)] = &[
    ("pause", "KeyP"),
    ("help", "F1"),
    ("tool1", "Digit1"),
    ("tool2", "Digit2"),
    ("tool3", "Digit3"),
    ("tool4", "Digit4"),
    ("tool5", "Digit5"),
    ("tool6", "Digit6"),
    ("tool7", "Digit7"),
    ("tool8", "Digit8"),
    ("tool9", "Digit9"),
];

/// `RESERVED_KEY_CODES` (`key-bindings.ts`).
const RESERVED_KEY_CODES: &[&str] = &[
    "Escape", "Enter", "NumpadEnter", "Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft",
    "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "CapsLock", "ContextMenu",
];

/// `DEFAULT_SETTINGS` (`save-data.ts`). Its literal lists `reduceMotion` before `screenShakeIntensity`, where
/// `normalizeSettings` writes them the other way round, so a save that never went through the normalizer (the
/// default save, `createDefaultSaveData`) has its own key order.
pub fn default_settings() -> Value {
    in_default_settings_order(normalize_settings(None))
}

/// Settings in `DEFAULT_SETTINGS`' key order: `reduceMotion` moved to just before `screenShakeIntensity`.
pub fn in_default_settings_order(settings: Value) -> Value {
    let Value::Object(map) = settings else { return settings };
    let reduce_motion = map.get("reduceMotion").cloned();
    let mut out = Map::new();
    for (key, value) in map {
        if key == "reduceMotion" {
            continue;
        }
        if key == "screenShakeIntensity" {
            if let Some(rm) = &reduce_motion {
                out.insert("reduceMotion".into(), rm.clone());
            }
        }
        out.insert(key, value);
    }
    if !out.contains_key("reduceMotion") {
        if let Some(rm) = reduce_motion {
            out.insert("reduceMotion".into(), rm);
        }
    }
    Value::Object(out)
}

/// Whether a settings object has `DEFAULT_SETTINGS`' key order (see [`default_settings`]).
pub fn has_default_settings_order(settings: &Value) -> bool {
    let Some(map) = settings.as_object() else { return false };
    let index_of = |key: &str| map.keys().position(|k| k == key);
    match (index_of("reduceMotion"), index_of("screenShakeIntensity")) {
        (Some(rm), Some(ss)) => rm < ss,
        _ => false,
    }
}

/// `finiteClampedNumber`.
fn clamped(value: Option<&Value>, fallback: f64, (lo, hi): (f64, f64)) -> f64 {
    min(hi, max(lo, js::run_finite_number_or(value, fallback)))
}

fn bool_or(value: Option<&Value>, fallback: bool) -> Value {
    Value::Bool(value.and_then(Value::as_bool).unwrap_or(fallback))
}

fn one_of(value: Option<&Value>, allowed: &[&str], fallback: &str) -> Value {
    match value {
        Some(Value::String(s)) if allowed.contains(&s.as_str()) => Value::String(s.clone()),
        _ => Value::String(fallback.into()),
    }
}

/// `isBindableKeyCode`: `/^[A-Za-z][A-Za-z0-9]{0,23}$/` and not reserved.
fn is_bindable_key_code(code: &str) -> bool {
    let bytes = code.as_bytes();
    !bytes.is_empty()
        && bytes.len() <= 24
        && bytes[0].is_ascii_alphabetic()
        && bytes.iter().all(u8::is_ascii_alphanumeric)
        && !RESERVED_KEY_CODES.contains(&code)
}

/// `normalizeKeyBindings` (`key-bindings.ts`).
pub fn normalize_key_bindings(value: Option<&Value>) -> Value {
    let source = record(value);
    let mut out: Vec<(&str, String)> = DEFAULT_KEY_BINDINGS.iter().map(|(id, code)| (*id, code.to_string())).collect();
    let mut taken: IndexSet<String> = IndexSet::new();
    let mut unresolved: Vec<usize> = Vec::new();
    for (i, (id, default_code)) in DEFAULT_KEY_BINDINGS.iter().enumerate() {
        let code = match get(source, id) {
            Some(Value::String(raw)) if raw.is_empty() || is_bindable_key_code(raw) => raw.clone(),
            _ => default_code.to_string(),
        };
        if !code.is_empty() && taken.contains(&code) {
            unresolved.push(i);
            continue;
        }
        out[i].1 = code.clone();
        if !code.is_empty() {
            taken.insert(code);
        }
    }
    for i in unresolved {
        let fallback = DEFAULT_KEY_BINDINGS[i].1;
        out[i].1 = if taken.contains(fallback) { String::new() } else { fallback.to_string() };
        if !out[i].1.is_empty() {
            taken.insert(fallback.to_string());
        }
    }
    Value::Object(out.into_iter().map(|(id, code)| (id.to_string(), Value::String(code))).collect())
}

/// `normalizeSettings` (`save-data.ts`). `input` is what the boundary schema kept: an object, or nothing.
pub fn normalize_settings(input: Option<&Obj>) -> Value {
    let f = |key: &str| get(input, key);
    let debug_flags = record(f("debugFlags"));
    let df = |key: &str, fallback: bool| bool_or(get(debug_flags, key), fallback);
    json!({
        "masterVolume": clamped(f("masterVolume"), 0.8, VOLUME_RANGE),
        "musicVolume": clamped(f("musicVolume"), 0.55, VOLUME_RANGE),
        "dailyMusicEnabled": bool_or(f("dailyMusicEnabled"), true),
        "sfxVolume": clamped(f("sfxVolume"), 0.8, VOLUME_RANGE),
        "displayMode": one_of(f("displayMode"), DISPLAY_MODE_VALUES, "windowed"),
        "uiScale": clamped(f("uiScale"), 1.0, UI_SCALE_RANGE),
        "screenShakeIntensity": clamped(f("screenShakeIntensity"), 1.0, SHAKE_RANGE),
        "reduceMotion": bool_or(f("reduceMotion"), false),
        "graphicsQuality": one_of(f("graphicsQuality"), GRAPHICS_QUALITY_VALUES, "medium"),
        "boardScreenSpaceAA": one_of(f("boardScreenSpaceAA"), BOARD_SCREEN_SPACE_AA_VALUES, "auto"),
        "boardBloomEnabled": bool_or(f("boardBloomEnabled"), false),
        "debugFlags": {
            "showDebugTools": df("showDebugTools", false),
            "allowBoardReveal": df("allowBoardReveal", false),
            "disableAchievementsOnDebug": df("disableAchievementsOnDebug", true)
        },
        "boardPresentation": one_of(f("boardPresentation"), BOARD_PRESENTATION_VALUES, "standard"),
        "cameraViewportModePreference": one_of(f("cameraViewportModePreference"), CAMERA_VIEWPORT_MODE_PREFERENCE_VALUES, "auto"),
        "tileFocusAssist": bool_or(f("tileFocusAssist"), false),
        "resolveDelayMultiplier": clamped(f("resolveDelayMultiplier"), 1.0, RESOLVE_DELAY_RANGE),
        "weakerShuffleMode": one_of(f("weakerShuffleMode"), WEAKER_SHUFFLE_MODE_VALUES, "full"),
        "echoFeedbackEnabled": bool_or(f("echoFeedbackEnabled"), true),
        "distractionChannelEnabled": bool_or(f("distractionChannelEnabled"), false),
        "shuffleScoreTaxEnabled": bool_or(f("shuffleScoreTaxEnabled"), false),
        "pairProximityHintsEnabled": bool_or(f("pairProximityHintsEnabled"), true),
        "seenCardMarksEnabled": bool_or(f("seenCardMarksEnabled"), false),
        "highContrast": bool_or(f("highContrast"), false),
        "vibration": bool_or(f("vibration"), true),
        "largerText": bool_or(f("largerText"), false),
        "waitOnMiss": bool_or(f("waitOnMiss"), false),
        "keyBindings": normalize_key_bindings(f("keyBindings"))
    })
    .pipe_numbers()
}

/// `json!` writes `f64`s; the save's numbers go through [`js::num`] so whole values print as integers.
trait PipeNumbers {
    fn pipe_numbers(self) -> Value;
}

impl PipeNumbers for Value {
    fn pipe_numbers(self) -> Value {
        match self {
            Value::Number(n) => num(n.as_f64().unwrap_or(f64::NAN)),
            Value::Array(items) => Value::Array(items.into_iter().map(PipeNumbers::pipe_numbers).collect()),
            Value::Object(map) => Value::Object(map.into_iter().map(|(k, v)| (k, v.pipe_numbers())).collect()),
            other => other,
        }
    }
}

/// `normalizeAchievements`.
fn normalize_achievements(input: Option<&Value>) -> Value {
    let source = record(input);
    Value::Object(
        ACHIEVEMENT_IDS.iter().map(|id| (id.to_string(), Value::Bool(matches!(get(source, id), Some(Value::Bool(true)))))).collect(),
    )
}

fn valid_unlock_tag(tag: &str) -> bool {
    tag.strip_prefix("achievement:").is_some_and(|id| ACHIEVEMENT_IDS.contains(&id))
        || tag.strip_prefix("cosmetic:").is_some_and(|id| COSMETIC_IDS.contains(&id))
        || tag.strip_prefix("honor:").is_some_and(|id| HONOR_UNLOCK_IDS.contains(&id))
        || tag == ENDLESS_UNLOCK_TAG
        || FEAT_TAGS.contains(&tag)
        || FEAT_OPTION_TAGS.contains(&tag)
}

/// `normalizeUnlocks`.
fn normalize_unlocks(input: Option<&Value>) -> Value {
    let mut out: IndexSet<String> = IndexSet::new();
    for value in array(input).iter().take(INSPECTED_ENTRIES) {
        if let Value::String(s) = value {
            if utf16_len(s) <= ENTRY_TEXT_LENGTH && valid_unlock_tag(s) {
                out.insert(s.clone());
                if out.len() >= UNLOCK_TAGS_LIMIT {
                    break;
                }
            }
        }
    }
    Value::Array(out.into_iter().map(Value::String).collect())
}

/// `normalizeStringLedger`.
fn normalize_string_ledger(input: Option<&Value>, limit: usize) -> Value {
    let mut out: IndexSet<String> = IndexSet::new();
    for value in array(input).iter().take(INSPECTED_ENTRIES) {
        if let Value::String(s) = value {
            let len = utf16_len(s);
            if len > 0 && len <= ENTRY_TEXT_LENGTH {
                out.insert(s.clone());
                if out.len() >= limit {
                    break;
                }
            }
        }
    }
    Value::Array(out.into_iter().map(Value::String).collect())
}

/// `normalizeContractFlags`.
fn normalize_contract_flags(input: Option<&Value>) -> Option<Value> {
    let source = record(input)?;
    let no_shuffle = source.get("noShuffle").and_then(Value::as_bool)?;
    let max_mismatches = source.get("maxMismatches");
    if !matches!(max_mismatches, Some(Value::Null)) && finite(max_mismatches).is_none() {
        return None;
    }
    let max_pins = source.get("maxPinsTotalRun");
    if !matches!(max_pins, None | Some(Value::Null)) && finite(max_pins).is_none() {
        return None;
    }
    let mut out = Map::new();
    out.insert("noShuffle".into(), Value::Bool(no_shuffle));
    out.insert(
        "maxMismatches".into(),
        if matches!(max_mismatches, Some(Value::Null)) { Value::Null } else { num(js::run_non_negative_integer_or(max_mismatches, 0.0)) },
    );
    match max_pins {
        Some(Value::Null) => {
            out.insert("maxPinsTotalRun".into(), Value::Null);
        }
        Some(Value::Number(_)) => {
            out.insert("maxPinsTotalRun".into(), num(js::run_non_negative_integer_or(max_pins, 0.0)));
        }
        _ => {}
    }
    Some(Value::Object(out))
}

/// `finiteNonNegativeInteger(value, NaN)`, with NaN as None.
fn whole(value: Option<&Value>) -> Option<f64> {
    finite(value).map(|n| max(0.0, n.floor()))
}

/// `source.x === undefined ? undefined : finiteNonNegativeInteger(source.x, NaN)`, then `Number.isFinite`.
fn optional_whole(source: &Obj, key: &str) -> Option<f64> {
    source.get(key).and_then(|v| whole(Some(v)))
}

/// `normalizeRunSummary` (`save-data.ts`).
pub fn normalize_run_summary(input: Option<&Value>) -> Value {
    let Some(source) = record(input) else { return Value::Null };
    let g = |key: &str| source.get(key);
    let (Some(total_score), Some(best_score), Some(levels_cleared), Some(highest_level), Some(best_streak), Some(perfect_clears)) = (
        whole(g("totalScore")),
        whole(g("bestScore")),
        whole(g("levelsCleared")),
        whole(g("highestLevel")),
        whole(g("bestStreak")),
        whole(g("perfectClears")),
    ) else {
        return Value::Null;
    };
    let run_seed = optional_whole(source, "runSeed");
    let run_rules_version = optional_whole(source, "runRulesVersion");
    let game_mode = matches!(g("gameMode"), Some(Value::String(s)) if s == "endless");
    let active_contract = normalize_contract_flags(g("activeContract"));
    let active_mutators: Option<Vec<Value>> = match g("activeMutators") {
        Some(Value::Array(items)) => {
            let set: IndexSet<&str> = items.iter().filter_map(Value::as_str).filter(|s| MUTATOR_IDS.contains(s)).collect();
            Some(set.into_iter().map(|s| Value::String(s.into())).collect())
        }
        _ => None,
    };
    let payoff_pickup_claimed_raw = optional_whole(source, "payoffPickupClaimed");
    let payoff_pickup_total = optional_whole(source, "payoffPickupTotal");
    let payoff_pickup_claimed = match (payoff_pickup_claimed_raw, payoff_pickup_total) {
        (Some(claimed), Some(total)) => Some(min(claimed, total)),
        (claimed, _) => claimed,
    };
    let payoff_pressure_extra = optional_whole(source, "payoffPressureExtra");
    let (commands, events) = normalize_journal_snapshot(g("gameplayCommandJournal"), g("gameplayEventJournal"));
    let peak_chain_tier = match g("peakChainTier") {
        Some(Value::String(s)) if ["none", "clean", "sharp", "fever"].contains(&s.as_str()) => Some(s.clone()),
        _ => None,
    };
    let unlocked: IndexSet<&str> = match g("unlockedAchievements") {
        Some(Value::Array(items)) => items.iter().filter_map(Value::as_str).filter(|s| ACHIEVEMENT_IDS.contains(s)).collect(),
        _ => IndexSet::new(),
    };

    let mut out = Map::new();
    let mut put = |key: &str, value: Value| {
        out.insert(key.into(), value);
    };
    put("totalScore", num(total_score));
    put("bestScore", num(best_score));
    put("levelsCleared", num(levels_cleared));
    put("highestLevel", num(highest_level));
    put("achievementsEnabled", Value::Bool(matches!(g("achievementsEnabled"), Some(Value::Bool(true)))));
    put("unlockedAchievements", Value::Array(unlocked.into_iter().map(|s| Value::String(s.into())).collect()));
    put("bestStreak", num(best_streak));
    put("perfectClears", num(perfect_clears));
    for key in ["biggestChunk", "bestChain", "bestRipple", "sharpFloors", "feverFloors"] {
        if let Some(n) = optional_whole(source, key) {
            put(key, num(n));
        }
    }
    if let Some(tier) = peak_chain_tier {
        // `...(peakChainTier ? { peakChainTier } : {})`: every tier name is a non-empty string.
        put("peakChainTier", Value::String(tier));
    }
    if let Some(n) = run_seed {
        put("runSeed", num(n));
    }
    if let Some(n) = run_rules_version {
        put("runRulesVersion", num(n));
    }
    if game_mode {
        put("gameMode", Value::String("endless".into()));
    }
    if let Some(mutators) = active_mutators {
        put("activeMutators", Value::Array(mutators));
    }
    if let Some(n) = payoff_pickup_claimed {
        put("payoffPickupClaimed", num(n));
    }
    if let Some(n) = payoff_pickup_total {
        put("payoffPickupTotal", num(n));
    }
    if let Some(n) = payoff_pressure_extra {
        put("payoffPressureExtra", num(n));
    }
    if let Some(Value::Bool(b)) = g("practiceMode") {
        put("practiceMode", Value::Bool(*b));
    }
    if let Some(Value::Bool(b)) = g("wildMenuRun") {
        put("wildMenuRun", Value::Bool(*b));
    }
    if matches!(g("assisted"), Some(Value::Bool(true))) {
        put("assisted", Value::Bool(true));
    }
    if is_str_in(g("runEndReason"), RUN_END_REASONS) {
        put("runEndReason", g("runEndReason").cloned().unwrap_or(Value::Null));
    }
    if matches!(g("activeContract"), Some(Value::Null)) {
        put("activeContract", Value::Null);
    } else if let Some(contract) = active_contract {
        put("activeContract", contract);
    }
    if !commands.is_empty() {
        put("gameplayCommandJournal", Value::Array(commands));
    }
    if !events.is_empty() {
        put("gameplayEventJournal", Value::Array(events));
    }
    Value::Object(out)
}

/// `normalizeRunHistoryRecord` (`run-history-log.ts`).
fn normalize_run_history_record(input: &Value) -> Option<Value> {
    let source = input.as_object()?;
    let g = |key: &str| source.get(key);
    let mode = match g("mode") {
        Some(Value::String(s)) => js::trim(s).to_string(),
        _ => String::new(),
    };
    let ended_at_iso = match g("endedAtIso") {
        Some(Value::String(s)) => s.clone(),
        _ => String::new(),
    };
    if mode.is_empty() || date_parse(&ended_at_iso).is_nan() {
        return None;
    }
    let best_chain = nni(g("bestChain"));
    let biggest_chunk = nni(g("biggestChunk"));
    let safe = |key: &str| number(g(key)).filter(|n| js::is_safe_integer(*n));
    let mut out = Map::new();
    out.insert("endedAtIso".into(), Value::String(ended_at_iso));
    out.insert("highestLevel".into(), num(nni(g("highestLevel"))));
    out.insert("mode".into(), Value::String(mode));
    out.insert(
        "shareKey".into(),
        match g("shareKey") {
            Some(Value::String(s)) if !s.is_empty() => Value::String(s.clone()),
            _ => Value::Null,
        },
    );
    out.insert("totalScore".into(), num(nni(g("totalScore"))));
    if safe("missesSpent").is_some() {
        out.insert("missesSpent".into(), num(nni(g("missesSpent"))));
    }
    if let Some(n) = safe("turnsRelativeToPar") {
        out.insert("turnsRelativeToPar".into(), num(n));
    }
    if let Some(n) = safe("clearedTurnsRelativeToPar") {
        out.insert("clearedTurnsRelativeToPar".into(), num(n));
    }
    if safe("strongestReaction").is_some() {
        out.insert("strongestReaction".into(), num(nni(g("strongestReaction"))));
    }
    if best_chain > 0.0 {
        out.insert("bestChain".into(), num(best_chain));
    }
    if biggest_chunk > 0.0 {
        out.insert("biggestChunk".into(), num(biggest_chunk));
    }
    if matches!(g("assisted"), Some(Value::Bool(true))) {
        out.insert("assisted".into(), Value::Bool(true));
    }
    if safe("matchesFound").is_some() {
        out.insert("matchesFound".into(), num(nni(g("matchesFound"))));
    }
    if safe("mismatches").is_some() {
        out.insert("mismatches".into(), num(nni(g("mismatches"))));
    }
    Some(Value::Object(out))
}

/// `RUN_HISTORY_LIMIT` (`run-history-log.ts`).
const RUN_HISTORY_LIMIT: usize = 20;

/// `normalizeRunHistory`.
pub fn normalize_run_history(input: Option<&Value>) -> Value {
    match input {
        Some(Value::Array(items)) => {
            Value::Array(items.iter().filter_map(normalize_run_history_record).take(RUN_HISTORY_LIMIT).collect())
        }
        _ => Value::Array(vec![]),
    }
}

/// `input && typeof input === 'object' ? input : {}`, where an array is an object with no named fields.
fn object_like(input: Option<&Value>) -> Option<&Obj> {
    match input {
        Some(Value::Object(map)) => Some(map),
        _ => None,
    }
}

/// `normalizeDescentRecord` (`descent-record.ts`).
fn normalize_descent_record(input: Option<&Value>) -> Value {
    let source = object_like(input);
    let act = match get(source, "deepestActId") {
        Some(Value::String(s)) if DESCENT_ACT_IDS.contains(&s.as_str()) => Value::String(s.clone()),
        _ => Value::Null,
    };
    let tier = match get(source, "deepestDreadTierId") {
        Some(Value::String(s)) if DREAD_TIER_IDS.contains(&s.as_str()) => Value::String(s.clone()),
        _ => Value::Null,
    };
    let mut out = Map::new();
    out.insert("wardenClears".into(), num(nni(get(source, "wardenClears"))));
    out.insert("deepestFloor".into(), num(nni(get(source, "deepestFloor"))));
    out.insert("deepestActId".into(), act);
    out.insert("deepestDreadTierId".into(), tier);
    out.insert("bestDepth".into(), num(nni(get(source, "bestDepth"))));
    Value::Object(out)
}

/// `count` (`replay-record.ts`, `playtest-run-log.ts`): a positive finite number floored, else 0.
fn count(value: Option<&Value>) -> f64 {
    match finite(value) {
        Some(n) if n > 0.0 => n.floor(),
        _ => 0.0,
    }
}

const REPLAY_RECORD_HISTORY_LIMIT: usize = 50;
const REPLAY_QUICK_WINDOW_SECONDS: f64 = 600.0;
const MAX_GAP_SECONDS: f64 = 366.0 * 24.0 * 60.0 * 60.0;

/// `normalizeEntry` (`replay-record.ts`).
fn normalize_replay_entry(input: &Value) -> Option<Value> {
    let entry = input.as_object()?;
    let ended_at_ms = finite(entry.get("endedAtMs")).filter(|n| *n >= 0.0)?;
    let session_id = match entry.get("sessionId") {
        Some(Value::String(s)) => utf16_slice(s, 0, 64),
        _ => String::new(),
    };
    let mut out = Map::new();
    out.insert("endedAtMs".into(), num(ended_at_ms));
    out.insert("sessionId".into(), Value::String(session_id));
    match entry.get("replay") {
        None | Some(Value::Null) => {
            out.insert("replay".into(), Value::Null);
        }
        Some(Value::Object(fields)) => {
            let mut replay = Map::new();
            replay.insert("afterSeconds".into(), num(min(count(fields.get("afterSeconds")), MAX_GAP_SECONDS)));
            replay.insert("fromResults".into(), Value::Bool(matches!(fields.get("fromResults"), Some(Value::Bool(true)))));
            replay.insert("sameSession".into(), Value::Bool(matches!(fields.get("sameSession"), Some(Value::Bool(true)))));
            out.insert("replay".into(), Value::Object(replay));
        }
        Some(_) => return None,
    }
    Some(Value::Object(out))
}

/// `normalizeReplayRecord` (`replay-record.ts`).
fn normalize_replay_record(input: Option<&Value>) -> Value {
    let Some(source) = record(input) else {
        return json!({"runsEnded": 0, "replays": 0, "replaysSameSession": 0, "replaysWithinTenMinutes": 0, "replaysFromResults": 0, "recent": []});
    };
    let all: Vec<Value> = array(source.get("recent")).iter().filter_map(normalize_replay_entry).collect();
    let recent: Vec<Value> = all[all.len().saturating_sub(REPLAY_RECORD_HISTORY_LIMIT)..].to_vec();
    let replayed: Vec<&Map<String, Value>> = recent.iter().filter_map(|e| e["replay"].as_object()).collect();
    let tally = |pred: &dyn Fn(&Map<String, Value>) -> bool| replayed.iter().filter(|r| pred(r)).count() as f64;
    let replays = max(count(source.get("replays")), replayed.len() as f64);
    let mut out = Map::new();
    out.insert("runsEnded".into(), num(max(max(count(source.get("runsEnded")), recent.len() as f64), replays)));
    out.insert("replays".into(), num(replays));
    out.insert(
        "replaysSameSession".into(),
        num(max(count(source.get("replaysSameSession")), tally(&|r| r["sameSession"] == Value::Bool(true)))),
    );
    out.insert(
        "replaysWithinTenMinutes".into(),
        num(max(
            count(source.get("replaysWithinTenMinutes")),
            tally(&|r| r["afterSeconds"].as_f64().unwrap_or(f64::INFINITY) <= REPLAY_QUICK_WINDOW_SECONDS),
        )),
    );
    out.insert(
        "replaysFromResults".into(),
        num(max(count(source.get("replaysFromResults")), tally(&|r| r["fromResults"] == Value::Bool(true)))),
    );
    out.insert("recent".into(), Value::Array(recent));
    Value::Object(out)
}

/// `Date.UTC(y, m0, d)` for the whole numbers a day key holds: years 0 to 99 read as 1900 to 1999, as JS does.
fn date_utc(year: f64, month0: f64, day: f64) -> f64 {
    let year = if (0.0..=99.0).contains(&year) { 1900.0 + year } else { year };
    let y = year + (month0 / 12.0).floor();
    let m = month0.rem_euclid(12.0);
    let (yy, mm) = if m < 2.0 { (y - 1.0, m + 13.0) } else { (y, m + 1.0) };
    let era = (yy / 400.0).floor();
    let yoe = yy - era * 400.0;
    let doy = ((153.0 * (mm - 3.0) + 2.0) / 5.0).floor();
    let doe = yoe * 365.0 + (yoe / 4.0).floor() - (yoe / 100.0).floor() + doy;
    let days = era * 146_097.0 + doe - 719_468.0 + day - 1.0;
    days * 86_400_000.0
}

/// `(getUTCFullYear, getUTCMonth, getUTCDate, getUTCDay)` of an instant.
fn utc_parts(ms: f64) -> (f64, f64, f64, f64) {
    let days = (ms / 86_400_000.0).floor();
    let weekday = (days + 4.0).rem_euclid(7.0);
    let z = days + 719_468.0;
    let era = (z / 146_097.0).floor();
    let doe = z - era * 146_097.0;
    let yoe = ((doe - (doe / 1460.0).floor() + (doe / 36_524.0).floor() - (doe / 146_096.0).floor()) / 365.0).floor();
    let doy = doe - (365.0 * yoe + (yoe / 4.0).floor() - (yoe / 100.0).floor());
    let mp = ((5.0 * doy + 2.0) / 153.0).floor();
    let d = doy - ((153.0 * mp + 2.0) / 5.0).floor() + 1.0;
    let m = if mp < 10.0 { mp + 3.0 } else { mp - 9.0 };
    let y = yoe + era * 400.0 + if m <= 2.0 { 1.0 } else { 0.0 };
    (y, m - 1.0, d, weekday)
}

/// `pad(value, width)`: `String(value).padStart(width, '0')` for the whole numbers dates hold.
fn pad(value: f64, width: usize) -> String {
    format!("{:0>width$}", js::number_to_string(value))
}

fn all_digits(s: &str) -> bool {
    s.bytes().all(|b| b.is_ascii_digit())
}

/// `dailyDateKeyToUtcMs(key) !== null` (`daily-seed.ts`).
pub(crate) fn is_daily_date_key(key: &str) -> bool {
    if key.len() != 8 || !all_digits(key) {
        return false;
    }
    let n = |r: std::ops::Range<usize>| key[r].parse::<f64>().unwrap_or(f64::NAN);
    let ms = date_utc(n(0..4), n(4..6) - 1.0, n(6..8));
    daily_date_key_utc(ms) == key
}

/// `dailyDateKeyUtc`.
pub fn daily_date_key_utc(ms: f64) -> String {
    let (y, m, d, _) = utc_parts(ms);
    format!("{}{}{}", pad(y, 4), pad(m + 1.0, 2), pad(d, 2))
}

const DAY_MS: f64 = 86_400_000.0;

/// `weeklyWeekKeyUtc`.
pub fn weekly_week_key_utc(now_ms: f64) -> String {
    let (y, m, d, weekday_sun0) = utc_parts(now_ms);
    let midnight = date_utc_exact(y, m, d);
    let weekday = (weekday_sun0 + 6.0) % 7.0;
    let thursday = midnight + (3.0 - weekday) * DAY_MS;
    let year = utc_parts(thursday).0;
    let week = 1.0 + ((thursday - date_utc(year, 0.0, 1.0)) / DAY_MS / 7.0).floor();
    format!("{}W{}", pad(year, 4), pad(week, 2))
}

/// `Date.UTC` on a year an instant already holds (so no 0-99 remapping is wanted... but JS applies it anyway).
fn date_utc_exact(year: f64, month0: f64, day: f64) -> f64 {
    date_utc(year, month0, day)
}

/// `weeklyWeekKeyToUtcMs(key) !== null` (`daily-seed.ts`).
pub(crate) fn is_weekly_week_key(key: &str) -> bool {
    let bytes = key.as_bytes();
    // Checked on bytes: a 7-byte key with a multi-byte character must not be sliced through it.
    if bytes.len() != 7 || !bytes[..4].iter().all(u8::is_ascii_digit) || bytes[4] != b'W' || !bytes[5..].iter().all(u8::is_ascii_digit) {
        return false;
    }
    let year: f64 = key[0..4].parse().unwrap_or(f64::NAN);
    let week: f64 = key[5..7].parse().unwrap_or(f64::NAN);
    let jan4 = date_utc(year, 0.0, 4.0);
    let monday = jan4 - ((utc_parts(jan4).3 + 6.0) % 7.0) * DAY_MS + (week - 1.0) * 7.0 * DAY_MS;
    week >= 1.0 && weekly_week_key_utc(monday) == key
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum TrialPeriod {
    Day,
    Week,
}

/// `trialPeriodOf`.
pub(crate) fn trial_period_of(value: Option<&Value>) -> Option<TrialPeriod> {
    let Some(Value::String(key)) = value else { return None };
    if is_daily_date_key(key) {
        Some(TrialPeriod::Day)
    } else if is_weekly_week_key(key) {
        Some(TrialPeriod::Week)
    } else {
        None
    }
}

const DAILY_HISTORY_LIMIT: usize = 60;
const WEEKLY_HISTORY_LIMIT: usize = 60;

/// `normalizeDay` (`daily-seed.ts`).
fn normalize_day(input: &Value, period: TrialPeriod) -> Option<(String, Value)> {
    let source = input.as_object()?;
    if trial_period_of(source.get("dateKey")) != Some(period) {
        return None;
    }
    let rules_version = nni(source.get("rulesVersion"));
    if rules_version <= 0.0 {
        return None;
    }
    let key = source["dateKey"].as_str().unwrap_or_default().to_string();
    let mut out = Map::new();
    out.insert("dateKey".into(), Value::String(key.clone()));
    out.insert("rulesVersion".into(), num(rules_version));
    out.insert("score".into(), num(nni(source.get("score"))));
    out.insert("floor".into(), num(nni(source.get("floor"))));
    out.insert("ended".into(), Value::Bool(matches!(source.get("ended"), Some(Value::Bool(true)))));
    if matches!(source.get("assisted"), Some(Value::Bool(true))) {
        out.insert("assisted".into(), Value::Bool(true));
    }
    let rank = nni(source.get("rank"));
    if rank > 0.0 {
        out.insert("rank".into(), num(rank));
    }
    if matches!(source.get("wardenFelled"), Some(Value::Bool(true))) {
        out.insert("wardenFelled".into(), Value::Bool(true));
    }
    Some((key, Value::Object(out)))
}

/// `normalizeTrialRecord` (`daily-seed.ts`).
pub(crate) fn normalize_trial_record(input: Option<&Value>, period: TrialPeriod) -> Value {
    let Some(source) = record(input) else { return json!({"daysPlayed": 0, "days": []}) };
    let limit = if period == TrialPeriod::Week { WEEKLY_HISTORY_LIMIT } else { DAILY_HISTORY_LIMIT };
    let raw = array(source.get("days"));
    let mut by_key: indexmap::IndexMap<String, Value> = indexmap::IndexMap::new();
    for entry in &raw[raw.len().saturating_sub(limit * 2)..] {
        if let Some((key, day)) = normalize_day(entry, period) {
            by_key.entry(key).or_insert(day);
        }
    }
    // Keys are ASCII, so JS's UTF-16 `<` is byte order; the sort is stable as JS's is.
    let mut days: Vec<(String, Value)> = by_key.into_iter().collect();
    days.sort_by(|a, b| a.0.cmp(&b.0));
    let days: Vec<Value> = days.into_iter().map(|(_, v)| v).collect();
    let days = days[days.len().saturating_sub(limit)..].to_vec();
    let mut out = Map::new();
    out.insert("daysPlayed".into(), num(max(nni(source.get("daysPlayed")), days.len() as f64)));
    out.insert("days".into(), Value::Array(days));
    Value::Object(out)
}

/// `normalizeChallengesCompleted` (`authored-challenges.ts`).
fn normalize_challenges_completed(input: Option<&Value>) -> Vec<Value> {
    let held: Vec<&str> = array(input).iter().filter_map(Value::as_str).filter(|s| AUTHORED_CHALLENGE_IDS.contains(s)).collect();
    AUTHORED_CHALLENGE_IDS.iter().filter(|id| held.contains(id)).map(|id| Value::String(id.to_string())).collect()
}

/// `normalizeStartingKitsCleared` (`starting-kit-rules.ts`).
fn normalize_starting_kits_cleared(input: Option<&Value>) -> Vec<Value> {
    let kept: Vec<&str> = array(input).iter().filter_map(Value::as_str).filter(|s| STARTING_KIT_IDS.contains(s)).collect();
    STARTING_KIT_ORDER.iter().filter(|id| kept.contains(id)).map(|id| Value::String(id.to_string())).collect()
}

/// `normalizeKitMarks` (`kit-marks-rules.ts`).
fn normalize_kit_marks(input: Option<&Value>) -> Map<String, Value> {
    let mut marks = Map::new();
    let Some(source) = record(input) else { return marks };
    for start in KIT_MARK_STARTS {
        if let Some(n) = number(source.get(*start)) {
            if js::is_integer(n) && n >= 0.0 && n <= MAX_DEPTH {
                marks.insert(start.to_string(), num(n));
            }
        }
    }
    marks
}

/// `storedId` (`playtest-run-log.ts`): `/^[a-z0-9_]+$/u`, 1 to `max` UTF-16 units.
fn stored_id(value: Option<&Value>, max_len: usize) -> Option<String> {
    match value {
        Some(Value::String(s))
            if !s.is_empty() && utf16_len(s) <= max_len && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_') =>
        {
            Some(s.clone())
        }
        _ => None,
    }
}

const PLAYTEST_TEXT_MAX: usize = 280;
const PLAYTEST_PREDICTION_LIMIT: usize = 48;
const PLAYTEST_FLOOR_ANSWER_LIMIT: usize = 40;
const PLAYTEST_RUN_LIMIT: usize = 12;
const PLAYTEST_RUN_RELIC_LIMIT: usize = 24;
const PLAYTEST_RUN_TRIGGER_LIMIT: usize = 240;

/// `clipPlaytestText` (`playtest-answers.ts`).
fn clip_playtest_text(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(s)) => utf16_slice(js::trim(&js::collapse_whitespace(s)), 0, PLAYTEST_TEXT_MAX),
        _ => String::new(),
    }
}

/// `rating` (`playtest-answers.ts`).
fn rating(value: Option<&Value>) -> Value {
    match finite(value) {
        Some(n) if (1.0..=5.0).contains(&n) => num(js::round(n)),
        _ => Value::Null,
    }
}

/// A relic check, as the TS passes one in: `isRelicId` for the profile, the stored-id shape for a playtest record.
type RelicCheck = fn(Option<&Value>) -> bool;

fn is_relic_id(value: Option<&Value>) -> bool {
    is_str_in(value, RELIC_IDS)
}

fn is_stored_relic_id(value: Option<&Value>) -> bool {
    stored_id(value, 40).is_some()
}

/// `normalizePlaytestMode`.
fn normalize_playtest_mode(input: Option<&Value>) -> Option<Value> {
    let since = finite(get(record(input), "sinceMs")).filter(|n| *n >= 0.0)?;
    Some(json!({ "sinceMs": num(since) }))
}

/// `normalizePlaytestPredictions`.
fn normalize_playtest_predictions(input: Option<&Value>, is_relic: RelicCheck) -> Value {
    let mut seen: Vec<String> = Vec::new();
    let mut out: Vec<Value> = Vec::new();
    for entry in array(input) {
        let Some(entry) = entry.as_object() else { continue };
        let id = entry.get("id");
        if !is_relic(id) {
            continue;
        }
        let id = id.and_then(Value::as_str).unwrap_or_default().to_string();
        if seen.contains(&id) {
            continue;
        }
        let at_ms = finite(entry.get("atMs")).filter(|n| *n >= 0.0).unwrap_or(0.0);
        let floor = finite(entry.get("floor")).filter(|n| *n > 0.0).map(f64::floor).unwrap_or(0.0);
        seen.push(id.clone());
        let mut p = Map::new();
        p.insert("id".into(), Value::String(id));
        p.insert("said".into(), Value::String(clip_playtest_text(entry.get("said"))));
        p.insert("floor".into(), num(floor));
        p.insert("atMs".into(), num(at_ms));
        if matches!(entry.get("skipped"), Some(Value::Bool(true))) {
            p.insert("skipped".into(), Value::Bool(true));
        }
        out.push(Value::Object(p));
    }
    let start = out.len().saturating_sub(PLAYTEST_PREDICTION_LIMIT);
    Value::Array(out[start..].to_vec())
}

/// `normalizePlaytestFloorAnswers`.
fn normalize_playtest_floor_answers(input: Option<&Value>, is_relic: RelicCheck) -> Value {
    let mut out: Vec<Value> = Vec::new();
    for entry in array(input) {
        let Some(entry) = entry.as_object() else { continue };
        let Some(floor) = finite(entry.get("floor")).filter(|n| *n > 0.0) else { continue };
        let named: IndexSet<String> =
            array(entry.get("named")).iter().filter(|v| is_relic(Some(v))).filter_map(|v| v.as_str().map(String::from)).collect();
        let said = clip_playtest_text(entry.get("said"));
        let mut a = Map::new();
        a.insert("floor".into(), num(floor.floor()));
        let none = named.is_empty() && matches!(entry.get("none"), Some(Value::Bool(true)));
        a.insert("named".into(), Value::Array(named.into_iter().map(Value::String).collect()));
        a.insert("none".into(), Value::Bool(none));
        if !said.is_empty() {
            a.insert("said".into(), Value::String(said));
        }
        out.push(Value::Object(a));
    }
    let start = out.len().saturating_sub(PLAYTEST_FLOOR_ANSWER_LIMIT);
    Value::Array(out[start..].to_vec())
}

/// `normalizePlaytestRunAnswers`.
fn normalize_playtest_run_answers(input: Option<&Value>, is_relic: RelicCheck) -> Option<Value> {
    let source = record(input)?;
    let mut ratings = Vec::new();
    for entry in array(source.get("ratings")) {
        let Some(entry) = entry.as_object() else { continue };
        if !is_relic(entry.get("id")) {
            continue;
        }
        let fun = rating(entry.get("fun"));
        let power = rating(entry.get("power"));
        if fun.is_null() && power.is_null() {
            continue;
        }
        let mut r = Map::new();
        r.insert("id".into(), entry["id"].clone());
        r.insert("fun".into(), fun);
        r.insert("power".into(), power);
        ratings.push(Value::Object(r));
    }
    let mut out = Map::new();
    out.insert("floors".into(), normalize_playtest_floor_answers(source.get("floors"), is_relic));
    out.insert("ratings".into(), Value::Array(ratings));
    if let Some(built) = record(source.get("builtAround")) {
        let id = if is_relic(built.get("id")) { built["id"].clone() } else { Value::Null };
        let mut b = Map::new();
        b.insert("id".into(), id);
        b.insert("why".into(), Value::String(clip_playtest_text(built.get("why"))));
        out.insert("builtAround".into(), Value::Object(b));
    }
    if matches!(source.get("runEndSkipped"), Some(Value::Bool(true))) {
        out.insert("runEndSkipped".into(), Value::Bool(true));
    }
    Some(Value::Object(out))
}

/// `normalizePlaytestRunRecord` (`playtest-run-log.ts`).
fn normalize_playtest_run_record(input: &Value) -> Option<Value> {
    let source = input.as_object()?;
    let ended_at_ms = finite(source.get("endedAtMs")).filter(|n| *n >= 0.0)?;
    let relics: Vec<Value> = array(source.get("relics"))
        .iter()
        .filter_map(|entry| {
            let entry = entry.as_object()?;
            let id = stored_id(entry.get("id"), 40)?;
            let rarity = match entry.get("rarity") {
                Some(Value::String(s)) if ["common", "uncommon", "rare"].contains(&s.as_str()) => s.clone(),
                _ => "common".into(),
            };
            Some(json!({ "id": id, "rarity": rarity }))
        })
        .take(PLAYTEST_RUN_RELIC_LIMIT)
        .collect();
    let triggers: Vec<Value> = array(source.get("triggers"))
        .iter()
        .filter_map(|entry| {
            let entry = entry.as_object()?;
            let id = stored_id(entry.get("id"), 40);
            let times = count(entry.get("times"));
            let id = id.filter(|_| times != 0.0)?;
            let mut t = Map::new();
            t.insert("floor".into(), num(count(entry.get("floor"))));
            t.insert("id".into(), Value::String(id));
            t.insert("times".into(), num(times));
            t.insert("amount".into(), num(count(entry.get("amount"))));
            Some(Value::Object(t))
        })
        .take(PLAYTEST_RUN_TRIGGER_LIMIT)
        .collect();
    let answers = match source.get("answers") {
        Some(answers) => normalize_playtest_run_answers(Some(answers), is_stored_relic_id),
        None => None,
    };
    let mut out = Map::new();
    out.insert("endedAtMs".into(), num(ended_at_ms));
    out.insert("rulesVersion".into(), num(count(source.get("rulesVersion"))));
    out.insert("floorsReached".into(), num(count(source.get("floorsReached"))));
    out.insert("endReason".into(), Value::String(stored_id(source.get("endReason"), 40).unwrap_or_else(|| "unknown".into())));
    out.insert("relics".into(), Value::Array(relics));
    out.insert("triggers".into(), Value::Array(triggers));
    if let Some(answers) = answers {
        out.insert("answers".into(), answers);
    }
    if matches!(source.get("answersPending"), Some(Value::Bool(true))) {
        out.insert("answersPending".into(), Value::Bool(true));
    }
    Some(Value::Object(out))
}

/// `normalizePlaytestRuns`.
fn normalize_playtest_runs(input: Option<&Value>) -> Value {
    let runs: Vec<Value> = array(input).iter().filter_map(normalize_playtest_run_record).collect();
    Value::Array(runs[runs.len().saturating_sub(PLAYTEST_RUN_LIMIT)..].to_vec())
}

/// `normalizeEquippedCosmetics` (`save-data.ts`).
fn normalize_equipped_cosmetics(input: Option<&Value>) -> Map<String, Value> {
    let mut picks = Map::new();
    let Some(source) = record(input) else { return picks };
    for slot in COSMETIC_SLOTS {
        if let Some(Value::String(id)) = source.get(*slot) {
            if cosmetic_slot_of_id(id) == Some(slot) {
                picks.insert(slot.to_string(), Value::String(id.clone()));
            }
        }
    }
    picks
}

/// `cosmeticSlotOfId` (`cosmetic-ids.ts`).
fn cosmetic_slot_of_id(id: &str) -> Option<&'static str> {
    if !COSMETIC_IDS.contains(&id) {
        return None;
    }
    if id.starts_with("card_back_") {
        Some("card_back")
    } else if id.starts_with("crest_") {
        Some("crest")
    } else if id.starts_with("title_") {
        Some("title")
    } else {
        None
    }
}

/// `normalizeRelicBans` (`save-data.ts`).
fn normalize_relic_bans(input: Option<&Value>) -> Vec<Value> {
    let set: IndexSet<&str> =
        array(input).iter().take(INSPECTED_ENTRIES).filter_map(Value::as_str).filter(|s| RELIC_IDS.contains(s)).collect();
    set.into_iter().take(RELIC_IDS.len()).map(|s| Value::String(s.into())).collect()
}

/// `isRecognizedSaveSchemaVersion` (`version-gate.ts`).
fn is_recognized_save_schema_version(value: Option<&Value>) -> Option<f64> {
    number(value).filter(|n| js::is_integer(*n) && *n >= 0.0)
}

/// `normalizeSaveData` (`save-data.ts`) on an object (what the boundary schema lets through).
pub fn normalize_save_data(input: &Obj) -> Value {
    let g = |key: &str| input.get(key);
    // `evaluateSaveMigrationGate`: a save from a newer schema keeps neither its summary nor its history.
    let keep_last_run_summary = is_recognized_save_schema_version(g("schemaVersion")).is_none_or(|v| v <= SAVE_SCHEMA_VERSION);
    let ps_in = record(g("playerStats"));
    let ps = |key: &str| get(ps_in, key);
    let playtest_mode = normalize_playtest_mode(ps("playtestMode"));
    // The boundary schema hands `normalizeSettings` the settings object, or nothing for any other value.
    let settings = normalize_settings(record(g("settings")));

    let mut player_stats = Map::new();
    player_stats.insert("bestFloorNoPowers".into(), num(js::run_non_negative_integer_or(ps("bestFloorNoPowers"), 0.0)));
    player_stats.insert(
        "encorePairKeysLastRun".into(),
        match ps("encorePairKeysLastRun") {
            Some(Value::Array(_)) => normalize_string_ledger(ps("encorePairKeysLastRun"), ENCORE_PAIR_KEYS_LIMIT),
            _ => Value::Array(vec![]),
        },
    );
    player_stats.insert("sharpFloors".into(), num(js::run_non_negative_integer_or(ps("sharpFloors"), 0.0)));
    player_stats.insert("feverFloors".into(), num(js::run_non_negative_integer_or(ps("feverFloors"), 0.0)));
    let history_seed = match g("runHistory") {
        Some(Value::Array(items)) => min(items.len() as f64, RUN_HISTORY_SEED_CAP),
        _ => 0.0,
    };
    player_stats.insert("runsFinished".into(), num(js::run_non_negative_integer_or(ps("runsFinished"), history_seed)));
    if let Some(descent) = ps("descent") {
        player_stats.insert("descent".into(), normalize_descent_record(Some(descent)));
    }
    if let Some(replay) = ps("replayRecord") {
        player_stats.insert("replayRecord".into(), normalize_replay_record(Some(replay)));
    }
    if let Some(daily) = ps("dailySeed") {
        player_stats.insert("dailySeed".into(), normalize_trial_record(Some(daily), TrialPeriod::Day));
    }
    if let Some(weekly) = ps("weeklyTrial") {
        player_stats.insert("weeklyTrial".into(), normalize_trial_record(Some(weekly), TrialPeriod::Week));
    }
    let challenges = normalize_challenges_completed(ps("challengesCompleted"));
    if !challenges.is_empty() {
        player_stats.insert("challengesCompleted".into(), Value::Array(challenges));
    }
    let kits = normalize_starting_kits_cleared(ps("startingKitsCleared"));
    if !kits.is_empty() {
        player_stats.insert("startingKitsCleared".into(), Value::Array(kits));
    }
    let marks = normalize_kit_marks(ps("kitMarks"));
    if !marks.is_empty() {
        player_stats.insert("kitMarks".into(), Value::Object(marks));
    }
    if let Some(runs) = ps("playtestRuns") {
        player_stats.insert("playtestRuns".into(), normalize_playtest_runs(Some(runs)));
    }
    if let Some(mode) = playtest_mode {
        player_stats.insert("playtestMode".into(), mode);
    }
    if let Some(predictions) = ps("playtestPredictions") {
        player_stats.insert("playtestPredictions".into(), normalize_playtest_predictions(Some(predictions), is_relic_id));
    }

    let mut out = Map::new();
    out.insert("schemaVersion".into(), num(SAVE_SCHEMA_VERSION));
    out.insert("bestScore".into(), num(js::run_non_negative_integer_or(g("bestScore"), 0.0)));
    out.insert("achievements".into(), normalize_achievements(g("achievements")));
    out.insert("settings".into(), settings);
    out.insert("onboardingDismissed".into(), bool_or(g("onboardingDismissed"), false));
    out.insert("firstRunHelpDismissed".into(), bool_or(g("firstRunHelpDismissed"), false));
    out.insert("lastRunSummary".into(), if keep_last_run_summary { normalize_run_summary(g("lastRunSummary")) } else { Value::Null });
    out.insert("runHistory".into(), if keep_last_run_summary { normalize_run_history(g("runHistory")) } else { json!([]) });
    out.insert("playerStats".into(), Value::Object(player_stats));
    out.insert("unlocks".into(), normalize_unlocks(g("unlocks")));
    out.insert("powersFtueSeen".into(), bool_or(g("powersFtueSeen"), false));
    if matches!(g("memoryHelpNoteSeen"), Some(Value::Bool(true))) {
        out.insert("memoryHelpNoteSeen".into(), Value::Bool(true));
    }
    let bans = normalize_relic_bans(g("relicBans"));
    if !bans.is_empty() {
        out.insert("relicBans".into(), Value::Array(bans));
    }
    let picks = normalize_equipped_cosmetics(g("equippedCosmetics"));
    if !picks.is_empty() {
        out.insert("equippedCosmetics".into(), Value::Object(picks));
    }
    Value::Object(out)
}

/// `createDefaultSaveData` (`save-data.ts`): what `normalizeSaveData` makes of an empty save, with the settings in
/// `DEFAULT_SETTINGS`' order (it spreads that literal rather than normalizing).
pub fn create_default_save_data() -> Value {
    let mut save = normalize_save_data(&Map::new());
    let settings = save["settings"].take();
    save["settings"] = in_default_settings_order(settings);
    save
}

/// `normalizeUnknownSaveData`: any JSON value in, a whole save out. Only an object passes the boundary schema.
pub fn normalize_unknown_save_data(input: &Value) -> Value {
    match input {
        Value::Object(map) => normalize_save_data(map),
        _ => create_default_save_data(),
    }
}

/// Why `normalizeUnknownSaveDataOrThrow` refused a value; the messages are the TS `TypeError`s'.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SaveRefusal {
    NotASave,
    NewerSchema,
}

impl std::fmt::Display for SaveRefusal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            SaveRefusal::NotASave => "Save data must be an object with at least one recognized field.",
            SaveRefusal::NewerSchema => "Save data uses a newer unsupported schema version.",
        })
    }
}

impl std::error::Error for SaveRefusal {}

/// `SAVE_DATA_BOUNDARY_KEYS`: the boundary schema's own keys.
pub const SAVE_DATA_BOUNDARY_KEYS: &[&str] = &[
    "achievements", "bestScore", "firstRunHelpDismissed", "lastRunSummary", "memoryHelpNoteSeen", "runHistory",
    "onboardingDismissed", "playerStats", "powersFtueSeen", "relicBans", "equippedCosmetics", "schemaVersion", "settings",
    "unlocks",
];

/// `hasRecognizedOwnField(input, SAVE_DATA_BOUNDARY_KEYS)`.
pub fn has_recognized_save_field(input: &Value) -> bool {
    input.as_object().is_some_and(|map| SAVE_DATA_BOUNDARY_KEYS.iter().any(|key| map.contains_key(*key)))
}

/// `normalizeUnknownSaveDataOrThrow`: what both TS loaders (the file, `localStorage`) read a stored save with.
pub fn normalize_unknown_save_data_or_throw(input: &Value) -> Result<Value, SaveRefusal> {
    let Value::Object(map) = input else { return Err(SaveRefusal::NotASave) };
    if !has_recognized_save_field(input) {
        return Err(SaveRefusal::NotASave);
    }
    if is_recognized_save_schema_version(map.get("schemaVersion")).is_some_and(|v| v > SAVE_SCHEMA_VERSION) {
        return Err(SaveRefusal::NewerSchema);
    }
    Ok(normalize_save_data(map))
}

/// `SETTINGS_BOUNDARY_KEYS`: the settings boundary schema's own keys.
pub const SETTINGS_BOUNDARY_KEYS: &[&str] = &[
    "boardBloomEnabled", "boardPresentation", "boardScreenSpaceAA", "cameraViewportModePreference", "debugFlags",
    "displayMode", "distractionChannelEnabled", "echoFeedbackEnabled", "graphicsQuality", "masterVolume", "musicVolume",
    "dailyMusicEnabled", "pairProximityHintsEnabled", "seenCardMarksEnabled", "reduceMotion", "resolveDelayMultiplier",
    "sfxVolume", "shuffleScoreTaxEnabled", "tileFocusAssist", "uiScale", "screenShakeIntensity", "weakerShuffleMode",
    "highContrast", "vibration", "largerText", "waitOnMiss", "keyBindings",
];

/// `normalizeUnknownSettings`: the settings boundary passes any plain object (every key is `unknown`), and
/// `normalizeSettings` reads only its own keys.
pub fn normalize_unknown_settings(input: &Value) -> Value {
    normalize_settings(input.as_object())
}

/// Why `normalizeUnknownSettingsOrThrow` refuses a value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SettingsRefusal;

impl std::fmt::Display for SettingsRefusal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Settings must be an object with at least one recognized field.")
    }
}

impl std::error::Error for SettingsRefusal {}

/// `normalizeUnknownSettingsOrThrow`.
pub fn normalize_unknown_settings_or_throw(input: &Value) -> Result<Value, SettingsRefusal> {
    let Some(map) = input.as_object() else { return Err(SettingsRefusal) };
    if !SETTINGS_BOUNDARY_KEYS.iter().any(|key| map.contains_key(*key)) {
        return Err(SettingsRefusal);
    }
    Ok(normalize_settings(Some(map)))
}
