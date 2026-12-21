//! `SaveData` (`src/shared/contracts.ts`) typed with serde, in the same JSON format the TS build writes.
//!
//! - Field order is the order `normalizeSaveData` writes, so a TS-written save serializes back to the same text
//!   ([`SaveData::to_json_text`]).
//! - Every number is a [`JsNum`] (`f64`, printed as JS prints it).
//! - Absent, `null` and `false` stay apart: an optional field is `Option` (absent when `None`), a field that may be
//!   `null` *or* absent is a [`Field`], a field that is always written but may be `null` is a plain `Option`
//!   without `skip_serializing_if`.
//! - Fields this build does not know ride in each struct's `rest` and are written back after the known ones.
//!
//! Read a stored value through [`SaveData::from_unknown`], which normalizes first, as the TS boundary does.

use indexmap::IndexMap;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Map, Value};

use crate::js;
use crate::normalize::{has_default_settings_order, in_default_settings_order, normalize_unknown_save_data, normalize_unknown_save_data_or_throw, SaveRefusal};

/// A JS number: one `f64`, written as an integer when it is one (as `JSON.stringify` prints it).
#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct JsNum(pub f64);

impl Serialize for JsNum {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        if js::is_integer(self.0) && self.0.abs() <= js::MAX_SAFE_INTEGER + 1.0 {
            s.serialize_i64(self.0 as i64)
        } else {
            s.serialize_f64(self.0)
        }
    }
}

impl<'de> Deserialize<'de> for JsNum {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        f64::deserialize(d).map(JsNum)
    }
}

/// A field that may be absent, `null`, or a value (`{...(x === null ? { x: null } : x ? { x } : {})}`).
#[derive(Clone, Debug, Default, PartialEq)]
pub enum Field<T> {
    #[default]
    Absent,
    Null,
    Value(T),
}

impl<T> Field<T> {
    pub fn is_absent(&self) -> bool {
        matches!(self, Field::Absent)
    }
}

impl<T: Serialize> Serialize for Field<T> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        match self {
            Field::Value(v) => v.serialize(s),
            _ => s.serialize_none(),
        }
    }
}

impl<'de, T: Deserialize<'de>> Deserialize<'de> for Field<T> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Ok(match Option::<T>::deserialize(d)? {
            Some(v) => Field::Value(v),
            None => Field::Null,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveData {
    pub schema_version: JsNum,
    pub best_score: JsNum,
    /// Every `ACHIEVEMENT_IDS` entry, in that order.
    pub achievements: IndexMap<String, bool>,
    pub settings: Settings,
    pub onboarding_dismissed: bool,
    pub first_run_help_dismissed: bool,
    pub last_run_summary: Option<RunSummary>,
    pub run_history: Vec<RunHistoryRecord>,
    pub player_stats: PlayerStats,
    pub unlocks: Vec<String>,
    pub powers_ftue_seen: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub memory_help_note_seen: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub relic_bans: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub equipped_cosmetics: Option<IndexMap<String, String>>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
    /// The settings were written in `DEFAULT_SETTINGS`' key order (a default save that never went through the
    /// normalizer); kept so such a save writes back as the same text.
    #[serde(skip)]
    pub settings_in_default_order: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub master_volume: JsNum,
    pub music_volume: JsNum,
    pub daily_music_enabled: bool,
    pub sfx_volume: JsNum,
    pub display_mode: String,
    pub ui_scale: JsNum,
    pub screen_shake_intensity: JsNum,
    pub reduce_motion: bool,
    pub graphics_quality: String,
    #[serde(rename = "boardScreenSpaceAA")]
    pub board_screen_space_aa: String,
    pub board_bloom_enabled: bool,
    pub debug_flags: DebugFlags,
    pub board_presentation: String,
    pub camera_viewport_mode_preference: String,
    pub tile_focus_assist: bool,
    pub resolve_delay_multiplier: JsNum,
    pub weaker_shuffle_mode: String,
    pub echo_feedback_enabled: bool,
    pub distraction_channel_enabled: bool,
    pub shuffle_score_tax_enabled: bool,
    pub pair_proximity_hints_enabled: bool,
    pub seen_card_marks_enabled: bool,
    pub high_contrast: bool,
    pub vibration: bool,
    pub larger_text: bool,
    pub wait_on_miss: bool,
    /// `KEY_ACTION_IDS` to `KeyboardEvent.code` ('' for no key).
    pub key_bindings: IndexMap<String, String>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugFlags {
    pub show_debug_tools: bool,
    pub allow_board_reveal: bool,
    pub disable_achievements_on_debug: bool,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContractFlags {
    pub no_shuffle: bool,
    /// Always written; `null` is "no limit".
    pub max_mismatches: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Field::is_absent")]
    pub max_pins_total_run: Field<JsNum>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunSummary {
    pub total_score: JsNum,
    pub best_score: JsNum,
    pub levels_cleared: JsNum,
    pub highest_level: JsNum,
    pub achievements_enabled: bool,
    pub unlocked_achievements: Vec<String>,
    pub best_streak: JsNum,
    pub perfect_clears: JsNum,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub biggest_chunk: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub best_chain: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub best_ripple: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sharp_floors: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fever_floors: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub peak_chain_tier: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub run_seed: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub run_rules_version: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub game_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_mutators: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub payoff_pickup_claimed: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub payoff_pickup_total: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub payoff_pressure_extra: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub practice_mode: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wild_menu_run: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assisted: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub run_end_reason: Option<String>,
    #[serde(default, skip_serializing_if = "Field::is_absent")]
    pub active_contract: Field<ContractFlags>,
    /// Parsed against `gameplayCommandSchema` on the way in (`journal_schema`); kept as JSON.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gameplay_command_journal: Option<Vec<Value>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gameplay_event_journal: Option<Vec<Value>>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunHistoryRecord {
    pub ended_at_iso: String,
    pub highest_level: JsNum,
    pub mode: String,
    /// Always written; `null` when the run had none.
    pub share_key: Option<String>,
    pub total_score: JsNum,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub misses_spent: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turns_relative_to_par: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cleared_turns_relative_to_par: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub strongest_reaction: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub best_chain: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub biggest_chunk: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assisted: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub matches_found: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mismatches: Option<JsNum>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerStats {
    pub best_floor_no_powers: JsNum,
    pub encore_pair_keys_last_run: Vec<String>,
    pub sharp_floors: JsNum,
    pub fever_floors: JsNum,
    pub runs_finished: JsNum,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub descent: Option<DescentRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replay_record: Option<ReplayRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub daily_seed: Option<TrialRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weekly_trial: Option<TrialRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub challenges_completed: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub starting_kits_cleared: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kit_marks: Option<IndexMap<String, JsNum>>,
    /// The playtest's per-run records (`playtest-run-log.ts`), kept as JSON.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playtest_runs: Option<Vec<Value>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playtest_mode: Option<PlaytestMode>,
    /// The playtest's R4 predictions (`playtest-answers.ts`), kept as JSON.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playtest_predictions: Option<Vec<Value>>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DescentRecord {
    pub warden_clears: JsNum,
    pub deepest_floor: JsNum,
    pub deepest_act_id: Option<String>,
    pub deepest_dread_tier_id: Option<String>,
    pub best_depth: JsNum,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayRecord {
    pub runs_ended: JsNum,
    pub replays: JsNum,
    pub replays_same_session: JsNum,
    pub replays_within_ten_minutes: JsNum,
    pub replays_from_results: JsNum,
    pub recent: Vec<ReplayEnd>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayEnd {
    pub ended_at_ms: JsNum,
    pub session_id: String,
    /// Always written; `null` until another run followed this one.
    pub replay: Option<ReplayFollow>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayFollow {
    pub after_seconds: JsNum,
    pub from_results: bool,
    pub same_session: bool,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

/// The daily's record, and the weekly trial's (its `dateKey`s are `YYYYWww`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrialRecord {
    pub days_played: JsNum,
    pub days: Vec<TrialDay>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrialDay {
    pub date_key: String,
    pub rules_version: JsNum,
    pub score: JsNum,
    pub floor: JsNum,
    pub ended: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assisted: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rank: Option<JsNum>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub warden_felled: Option<bool>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaytestMode {
    pub since_ms: JsNum,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

impl SaveData {
    /// Any stored value, read as the TS `normalizeUnknownSaveData` reads it (never fails).
    pub fn from_unknown(input: &Value) -> SaveData {
        Self::from_normalized(normalize_unknown_save_data(input))
    }

    /// A stored value, read as both TS loaders read it (`normalizeUnknownSaveDataOrThrow`).
    pub fn from_stored(input: &Value) -> Result<SaveData, SaveRefusal> {
        normalize_unknown_save_data_or_throw(input).map(Self::from_normalized)
    }

    /// `createDefaultSaveData`.
    pub fn default_save() -> SaveData {
        Self::from_normalized(crate::normalize::create_default_save_data())
    }

    fn from_normalized(value: Value) -> SaveData {
        Self::from_value(value).expect("a normalized save has every field the type needs")
    }

    /// A save value as it stands, without normalizing.
    pub fn from_value(value: Value) -> serde_json::Result<SaveData> {
        let default_order = has_default_settings_order(&value["settings"]);
        let mut save: SaveData = serde_json::from_value(value)?;
        save.settings_in_default_order = default_order;
        Ok(save)
    }

    /// Parses JSON text written by the TS build (or by [`Self::to_json_text`]) as it stands, without normalizing.
    pub fn from_json_text(text: &str) -> serde_json::Result<SaveData> {
        Self::from_value(crate::js::parse_json_text(text)?)
    }

    pub fn to_value(&self) -> Value {
        let mut value = serde_json::to_value(self).expect("a save serializes");
        if self.settings_in_default_order {
            let settings = value["settings"].take();
            value["settings"] = in_default_settings_order(settings);
        }
        value
    }

    /// `JSON.stringify(save)`: the web build's stored text.
    pub fn to_json_text(&self) -> String {
        js::stringify(&self.to_value())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_fields_survive_a_round_trip() {
        let mut save = SaveData::default_save().to_value();
        save["fromANewerBuild"] = serde_json::json!({"kept": [1, 2.5, null]});
        save["settings"]["aSettingNotYetKnown"] = serde_json::json!(true);
        let text = crate::js::stringify(&save);
        let typed = SaveData::from_json_text(&text).expect("loads");
        assert_eq!(typed.rest.get("fromANewerBuild"), Some(&serde_json::json!({"kept": [1, 2.5, null]})));
        assert_eq!(typed.to_json_text(), text);
    }
}
