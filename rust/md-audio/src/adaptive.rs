//! `resolveAdaptiveMusicState` (`gameplayMusic.ts`): which music the screen and the run call for, and how loud; and
//! [`game_music`], which puts it together with the settings and the ducks as `App.tsx` does for its music element.

use md_core::realm_rules::run_realm_id;
use md_core::state::RunState;
use serde_json::Value;

use crate::director::{MusicInput, Track};

/// `AdaptiveMusicLayer`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Layer {
    MenuCalm,
    RunFocus,
    RunPressure,
    RunRelease,
    Silent,
}

impl Layer {
    /// The TS literal.
    pub fn as_str(self) -> &'static str {
        match self {
            Layer::MenuCalm => "menu_calm",
            Layer::RunFocus => "run_focus",
            Layer::RunPressure => "run_pressure",
            Layer::RunRelease => "run_release",
            Layer::Silent => "silent",
        }
    }
}

/// `AdaptiveMusicState`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AdaptiveMusic {
    pub active: bool,
    pub layer: Layer,
    pub suppressed: bool,
    pub track: Track,
    pub volume_multiplier: f64,
}

/// This many mutators at once are pressure. The `break-layer` feature breaks it, for the red check.
#[cfg(not(feature = "break-layer"))]
const PRESSURE_MUTATORS: usize = 2;
#[cfg(feature = "break-layer")]
const PRESSURE_MUTATORS: usize = 3;

fn silent(track: Track) -> AdaptiveMusic {
    AdaptiveMusic { active: false, layer: Layer::Silent, suppressed: true, track, volume_multiplier: 0.0 }
}

fn playing(layer: Layer, track: Track, volume_multiplier: f64) -> AdaptiveMusic {
    AdaptiveMusic { active: true, layer, suppressed: false, track, volume_multiplier }
}

/// `lifecycleStateFromSurface`: the run's status, or `menu` on the menu and without a run.
fn lifecycle_state<'a>(view: &str, run: Option<&'a RunState>) -> &'a str {
    match run {
        Some(run) if view != "menu" && view != "boot" => &run.status,
        _ => "menu",
    }
}

/// `resolveAdaptiveMusicState`. `view` is the TS `ViewState` (`"menu"`, `"playing"`, `"settings"`, ...).
pub fn resolve_adaptive_music_state(hidden: bool, view: &str, run: Option<&RunState>) -> AdaptiveMusic {
    if hidden || matches!(view, "boot" | "settings" | "collection" | "profile" | "inventory" | "codex") {
        return silent(Track::Menu);
    }
    let state = lifecycle_state(view, run);
    if state == "menu" || view == "modeSelect" {
        return playing(Layer::MenuCalm, Track::Menu, 0.82);
    }
    if view == "gameOver" || state == "gameOver" {
        return silent(Track::Run);
    }
    let Some(run) = run else { return silent(Track::Menu) };
    match state {
        "paused" => silent(Track::Run),
        "levelComplete" => playing(Layer::RunRelease, Track::Run, 0.56),
        "memorize" | "playing" | "resolving" => {
            let boss = run.board.as_ref().is_some_and(|board| board.str("floorTag") == Some("boss"));
            if boss || run.active_mutators.len() >= PRESSURE_MUTATORS {
                playing(Layer::RunPressure, Track::Run, 0.96)
            } else {
                playing(Layer::RunFocus, Track::Run, 0.74)
            }
        }
        _ => silent(Track::Menu),
    }
}

/// `feverDuckEventId`: the id of the latest resolved turn if it broke a chunk at Fever, which the music steps aside for.
/// It reads the run's gameplay journal, as the TS does; a run without one never ducks.
pub fn fever_duck_event_id(run: &RunState) -> Option<String> {
    fever_break(run.get("gameplayEventJournal")?.as_array()?.iter().rev().find(|event| event["type"] == "board.turn_resolved")?)
}

/// The same for one `board.turn_resolved` event. The Rust game writes no journal; it keeps the last turn's event.
pub fn fever_break(turn: &Value) -> Option<String> {
    let said = &turn["announcement"];
    let pairs = |key: &str| said[key].as_f64().unwrap_or(f64::NAN);
    let broke = pairs("chunkPairsBrokenAfter") > pairs("chunkPairsBrokenBefore") && said["chainTierAfter"] == "fever";
    broke.then(|| turn["eventId"].as_str().map(str::to_string)).flatten()
}

/// The settings the music reads.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MusicSettings {
    pub master_volume: f64,
    pub music_volume: f64,
    /// `dailyMusicEnabled`.
    pub daily_music: bool,
}

impl MusicSettings {
    /// From the save's settings object (`masterVolume`, `musicVolume`, `dailyMusicEnabled`).
    pub fn from_settings(settings: &Value) -> Self {
        let volume = |key: &str| settings[key].as_f64().unwrap_or(0.0);
        Self { master_volume: volume("masterVolume"), music_volume: volume("musicVolume"), daily_music: settings["dailyMusicEnabled"] == true }
    }
}

/// The music `App.tsx` asks for: `hydrated` once the save is loaded, `visible` while the window is.
pub fn game_music(view: &str, run: Option<&RunState>, settings: &MusicSettings, hydrated: bool, visible: bool) -> MusicInput {
    let state = resolve_adaptive_music_state(false, view, run);
    MusicInput {
        active: hydrated && (view == "menu" || view == "playing") && state.active,
        track: state.track,
        realm: run.and_then(run_realm_id),
        master_volume: settings.master_volume,
        music_volume: settings.music_volume,
        layer_multiplier: state.volume_multiplier,
        daily_music: settings.daily_music,
        suppressed: state.suppressed,
        page_visible: visible,
        resolving: run.is_some_and(|run| run.status == "resolving"),
        fever_event: run.and_then(fever_duck_event_id),
    }
}
