//! Memory Dungeon's platform layer (`docs/rust-rewrite/PLAN.md`, sections 2.6 and 2.7): the save and its settings.
//!
//! - [`normalize`]: `normalizeUnknownSaveData` and every sub-normalizer it calls, ported line for line over
//!   `serde_json::Value`, so a TS save (old, damaged or current) reads exactly as the TS build reads it.
//! - [`model`]: `SaveData` typed with serde, the same JSON format; unknown fields ride in `rest`, absent stays apart
//!   from `false` and from `null`.
//! - [`platform`]: the storage trait, the native file (where Electron keeps it, so Steam Auto-Cloud's rows still
//!   match) and the web stub (the same `localStorage` keys).
//! - [`progress`]: what a run writes into the profile as it plays and when it ends.
//! - [`save_guard`]: the native save noticed changing under the running game.
//! - [`steam`], [`steam_rules`]: Steam behind the `steam` feature, and what the game tells it.
//! - [`js`], [`js_date`]: the JS semantics the port needs (numbers, UTF-16 strings, `JSON.stringify`, V8's
//!   `Date.parse`).
//!
//! Proven against the TS by `save-parity` (`rust/parity/save-run.sh`).

pub mod catalog;
pub mod js;
pub mod js_date;
pub mod journal_schema;
pub mod machine_local;
pub mod model;
pub mod normalize;
pub mod platform;
pub mod progress;
pub mod save_guard;
#[cfg(all(feature = "steam", not(target_arch = "wasm32")))]
pub mod steam;
#[cfg(not(all(feature = "steam", not(target_arch = "wasm32"))))]
#[path = "steam_absent.rs"]
pub mod steam;
pub mod steam_rules;
pub mod run_start;
pub mod share_key;
pub mod trials;

pub use model::SaveData;
pub use normalize::{
    normalize_save_data, normalize_unknown_save_data, normalize_unknown_save_data_or_throw, normalize_unknown_settings,
    normalize_unknown_settings_or_throw, SaveRefusal, SettingsRefusal,
};
