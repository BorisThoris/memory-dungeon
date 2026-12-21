//! The settings that belong to one machine (SR-A7, `save-data.ts`): display mode, UI scale and graphics tier. The
//! desktop build keeps them out of the synced save file (Steam Auto-Cloud would otherwise trade them between a Deck
//! and a desktop on every launch) in a sibling file that never syncs. Ported from `save-data.ts`.

use serde_json::{Map, Value};

use crate::js::{finite, min, max, num, record};
use crate::normalize::{has_recognized_save_field, UI_SCALE_RANGE};

/// `MACHINE_LOCAL_SETTING_KEYS`.
pub const MACHINE_LOCAL_SETTING_KEYS: [&str; 3] = ["displayMode", "uiScale", "graphicsQuality"];

/// `normalizeMachineLocalSettings`: each key only when its value is valid.
pub fn normalize_machine_local_settings(input: Option<&Value>) -> Map<String, Value> {
    let mut out = Map::new();
    let Some(source) = record(input) else { return out };
    if let Some(Value::String(mode)) = source.get("displayMode") {
        if ["windowed", "fullscreen"].contains(&mode.as_str()) {
            out.insert("displayMode".into(), Value::String(mode.clone()));
        }
    }
    if let Some(scale) = finite(source.get("uiScale")) {
        out.insert("uiScale".into(), num(min(UI_SCALE_RANGE.1, max(UI_SCALE_RANGE.0, scale))));
    }
    if let Some(Value::String(quality)) = source.get("graphicsQuality") {
        if ["low", "medium", "high"].contains(&quality.as_str()) {
            out.insert("graphicsQuality".into(), Value::String(quality.clone()));
        }
    }
    out
}

/// `splitMachineLocalSettings`: a normalized save as `(synced, local)`.
pub fn split_machine_local_settings(save: &Value) -> (Value, Value) {
    let mut synced = save.clone();
    let mut local = Map::new();
    if let Some(Value::Object(settings)) = synced.get_mut("settings") {
        for key in MACHINE_LOCAL_SETTING_KEYS {
            // `{ displayMode, uiScale, graphicsQuality }`: always the three keys, in this order.
            local.insert(key.into(), settings.shift_remove(key).unwrap_or(Value::Null));
        }
    }
    (synced, Value::Object(local))
}

/// `overlayMachineLocalSettings`: a stored save with this machine's settings laid over its own, before normalizing.
pub fn overlay_machine_local_settings(raw_save: &Value, local: Option<&Value>) -> Value {
    if !has_recognized_save_field(raw_save) {
        return raw_save.clone();
    }
    let machine = normalize_machine_local_settings(local);
    if machine.is_empty() {
        return raw_save.clone();
    }
    let mut out = raw_save.as_object().cloned().unwrap_or_default();
    let mut settings = record(out.get("settings")).cloned().unwrap_or_default();
    for (key, value) in machine {
        settings.insert(key, value);
    }
    out.insert("settings".into(), Value::Object(settings));
    Value::Object(out)
}

/// `withoutMachineLocalSettings`: the stored save without the machine-local keys, or None when it holds none.
pub fn without_machine_local_settings(raw_save: &Value) -> Option<Value> {
    let save = raw_save.as_object()?;
    let settings = record(save.get("settings"))?;
    if !MACHINE_LOCAL_SETTING_KEYS.iter().any(|key| settings.contains_key(*key)) {
        return None;
    }
    let mut rest = settings.clone();
    for key in MACHINE_LOCAL_SETTING_KEYS {
        rest.shift_remove(key);
    }
    let mut out = save.clone();
    out.insert("settings".into(), Value::Object(rest));
    Some(Value::Object(out))
}
