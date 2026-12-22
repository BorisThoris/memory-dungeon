//! The realm's two charges: the Storm Glass (`storm-glass-rules.ts`) calls the realm's weather now, at its peak; the
//! Still Bell (`still-bell-rules.ts`) lets go every held card, and the realm answers with its weather.

use serde_json::{json, Value};

use crate::common::uniq;
use crate::realm_weather_rules::call_realm_weather;
use crate::state::{js_truthy, string_array, RunState, Tile};

fn decrement(value: f64) -> f64 {
    (value - 1.0).max(0.0)
}

fn between_turns(run: &RunState) -> bool {
    run.status == "playing" && run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.is_empty()) && crate::realm_rules::run_realm_id(run).is_some()
}

fn lit_union(run: &RunState, lit: &[String]) -> Value {
    json!(uniq(string_array(run.get("realmLitTileIds")).into_iter().chain(lit.iter().cloned())))
}

/// `StormGlassResult`.
pub struct StormGlass {
    pub run: RunState,
    pub event: Value,
    pub lit_tile_ids: Vec<String>,
}

pub fn apply_storm_glass(run: &RunState) -> Option<RunState> {
    break_storm_glass(run).map(|result| result.run)
}

/// `applyStormGlass`, or None when the glass cannot break (`canBreakStormGlass`).
pub fn break_storm_glass(run: &RunState) -> Option<StormGlass> {
    if !between_turns(run) || run.nni("stormGlassCharges") <= 0.0 || !run.board.as_ref()?.tiles.iter().any(|t| t.state == "hidden") {
        return None;
    }
    let uses = run.nni("stormGlassUsesThisRun");
    let called = call_realm_weather(run, &crate::jsmath::num_to_string(uses), true, true)?;
    let mut next = run.clone();
    next.board = Some(called.board);
    next.set("stormGlassCharges", json!(decrement(run.nni("stormGlassCharges"))));
    next.set("stormGlassUsesThisRun", json!(uses + 1.0));
    next.set("powersUsedThisRun", json!(true));
    next.set("realmLitTileIds", lit_union(run, &called.lit_tile_ids));
    next.set("lastRealmEvent", called.event.clone());
    Some(StormGlass { run: next, event: called.event, lit_tile_ids: called.lit_tile_ids })
}

/// `isRealmHeld`, face down.
fn is_held(tile: &Tile) -> bool {
    tile.state == "hidden" && ["frost", "fuse", "vined", "snowed"].iter().any(|k| tile.rest.get(*k).is_some_and(js_truthy))
}

/// `StillBellResult`: the cards let go, and the realm's answer if its weather found anything to touch.
pub struct StillBell {
    pub run: RunState,
    pub freed_tile_ids: Vec<String>,
    pub answer: Option<Value>,
}

pub fn apply_still_bell(run: &RunState) -> Option<RunState> {
    ring_still_bell(run).map(|result| result.run)
}

/// `applyStillBell`, or None when the bell cannot ring (`canRingStillBell`).
pub fn ring_still_bell(run: &RunState) -> Option<StillBell> {
    if !between_turns(run) || run.nni("stillBellCharges") <= 0.0 || !run.board.as_ref()?.tiles.iter().any(is_held) {
        return None;
    }
    let mut stilled = run.clone();
    let board = stilled.board.as_mut().unwrap();
    let mut freed: Vec<String> = Vec::new();
    for tile in board.tiles.iter_mut() {
        if !is_held(tile) {
            continue;
        }
        freed.push(tile.id.clone());
        for key in ["frost", "snowed", "vined", "bloom", "fuse"] {
            tile.rest.shift_remove(key);
        }
    }
    let uses = run.nni("stillBellUsesThisRun");
    let level = board.level;
    // The answer is the realm's, not the player's: nothing it moves is lit for them.
    let called = call_realm_weather(&stilled, &format!("bell:{}", crate::jsmath::num_to_string(uses)), false, false);
    let lit = called.as_ref().map(|c| c.lit_tile_ids.clone()).unwrap_or_default();
    let answer = called.as_ref().map(|c| c.event.clone());
    let event = match &called {
        Some(c) => c.event.clone(),
        None => json!({
            "key": format!("{}:{}:bell:{}", crate::jsmath::num_to_string(run.run_seed), crate::jsmath::num_to_string(level), crate::jsmath::num_to_string(uses)),
            "kind": "thaw",
            "tileIds": freed,
        }),
    };
    let mut next = stilled.clone();
    if let Some(c) = called {
        next.board = Some(c.board);
    }
    next.set("stillBellCharges", json!(decrement(run.nni("stillBellCharges"))));
    next.set("stillBellUsesThisRun", json!(uses + 1.0));
    next.set("powersUsedThisRun", json!(true));
    next.set("realmLitTileIds", lit_union(run, &lit));
    next.set("lastRealmEvent", event);
    Some(StillBell { run: next, freed_tile_ids: freed, answer })
}
