//! `key-bindings.ts`: which key does what. A binding is a `KeyboardEvent.code`, so it names a key's place on the board.
//! Compared with the TypeScript by `rust/parity/menus.sh`.

use crate::data::settings_text::{KEY_ACTIONS, RESERVED_KEYS};
use indexmap::IndexMap;

pub type KeyBindings = IndexMap<String, String>;

pub fn default_key_bindings() -> KeyBindings {
    KEY_ACTIONS.iter().map(|(id, _, code)| (id.to_string(), code.to_string())).collect()
}

/// Why a key was not taken.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RebindRefusal {
    Reserved,
    /// Another action has it.
    Taken(&'static str),
}

pub fn is_bindable_key_code(code: &str) -> bool {
    let shaped = code.len() <= 24 && code.starts_with(|c: char| c.is_ascii_alphabetic()) && code.chars().all(|c| c.is_ascii_alphanumeric());
    shaped && !RESERVED_KEYS.contains(&code)
}

fn bound<'a>(bindings: &'a KeyBindings, action: &str) -> &'a str {
    bindings.get(action).map_or("", String::as_str)
}

pub fn key_action_for_code(bindings: &KeyBindings, code: &str) -> Option<&'static str> {
    KEY_ACTIONS.iter().map(|(id, ..)| *id).find(|id| !code.is_empty() && bound(bindings, id) == code)
}

pub fn rebind_key(bindings: &KeyBindings, action: &str, code: &str) -> Result<KeyBindings, RebindRefusal> {
    if !is_bindable_key_code(code) {
        return Err(RebindRefusal::Reserved);
    }
    if let Some(holder) = key_action_for_code(bindings, code).filter(|holder| *holder != action) {
        return Err(RebindRefusal::Taken(holder));
    }
    let mut next = bindings.clone();
    next.insert(action.into(), code.into());
    Ok(next)
}

/// Whether a key press is this action. A digit also answers on the numeric keypad, unless that key has its own action.
pub fn key_matches_action(bindings: &KeyBindings, action: &str, code: &str) -> bool {
    let bound = bound(bindings, action);
    if bound.is_empty() || code == bound {
        return !bound.is_empty();
    }
    let digit = bound.strip_prefix("Digit").filter(|d| matches!(d.as_bytes(), [b'1'..=b'9']));
    digit.is_some() && digit == code.strip_prefix("Numpad") && key_action_for_code(bindings, code).is_none()
}

/// The dock slot (0 for the first tool) a key press uses.
pub fn tool_slot_for_code(bindings: &KeyBindings, code: &str) -> Option<usize> {
    KEY_ACTIONS.iter().filter(|(id, ..)| id.starts_with("tool")).position(|(id, ..)| key_matches_action(bindings, id, code))
}

/// How a code reads to a player: "P", "1", "F1", "Numpad 4", "Backquote".
pub fn key_code_label(code: &str) -> String {
    let one = |prefix: &str, fits: fn(&u8) -> bool| code.strip_prefix(prefix).filter(|rest| rest.len() == 1 && rest.as_bytes().iter().all(fits));
    if code.is_empty() {
        return "None".into();
    }
    if let Some(key) = one("Key", u8::is_ascii_uppercase).or_else(|| one("Digit", u8::is_ascii_digit)) {
        return key.into();
    }
    match code.strip_prefix("Numpad") {
        Some(pad) if !pad.is_empty() => format!("Numpad {pad}"),
        _ => code.into(),
    }
}
