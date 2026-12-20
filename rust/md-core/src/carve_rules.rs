//! `carve-rules.ts`, the side the pop reads and the spend: aim which way the cascade walks.
//!
//! Entry points: `live_carve(run: &RunState) -> Option<&'static str>` [`liveCarve`],
//! `carve_offset(index, origin, columns, direction) -> i64` [`carveOffset`],
//! `on_carved_side(index: usize, origins: &[usize], columns: usize, direction: &str) -> bool` [`onCarvedSide`],
//! `carve_step(index: usize, columns: usize, total: usize, direction: &str) -> Option<usize>` [`carveStep`],
//! `spend_carve(run: RunState) -> RunState` [`spendCarve`], `spend_carve_on_pop(before: &RunState, after: RunState)
//! -> RunState` [`spendCarveOnPop`]. Not ported: setting a carve (`canCarve`, `carve`), which reads the verb staircase.

use serde_json::{json, Value};

use crate::state::RunState;

pub const CARVE_FROM: f64 = 79.0;
pub const CARVE_LINKS: f64 = 2.0;
pub const CARVE_BURST_EXTRA_PAIRS: f64 = 1.0;
pub const CARVE_DIRECTIONS: [&str; 4] = ["up", "right", "down", "left"];

/// `liveCarve`: the carve a pop reads, or None.
pub fn live_carve(run: &RunState) -> Option<&'static str> {
    let dir = run.get("carveDirection").and_then(Value::as_str)?;
    CARVE_DIRECTIONS.iter().copied().find(|d| *d == dir)
}

/// `carveOffset`: how far a cell lies along the carved axis from an origin; positive is the carved side.
pub fn carve_offset(index: usize, origin: usize, columns: usize, direction: &str) -> i64 {
    let dc = (index % columns) as i64 - (origin % columns) as i64;
    let dr = (index / columns) as i64 - (origin / columns) as i64;
    match direction {
        "right" => dc,
        "left" => -dc,
        "down" => dr,
        _ => -dr,
    }
}

/// `onCarvedSide`.
pub fn on_carved_side(index: usize, origins: &[usize], columns: usize, direction: &str) -> bool {
    origins.iter().any(|&origin| carve_offset(index, origin, columns, direction) > 0)
}

/// `carveStep`: the cell one step along the carved axis, or None off the board.
pub fn carve_step(index: usize, columns: usize, total: usize, direction: &str) -> Option<usize> {
    let col = index % columns;
    match direction {
        "right" => (col < columns - 1 && index + 1 < total).then_some(index + 1),
        "left" => (col > 0).then(|| index - 1),
        "down" => (index + columns < total).then_some(index + columns),
        _ => (index >= columns).then(|| index - columns),
    }
}

/// `spendCarve`.
pub fn spend_carve(mut run: RunState) -> RunState {
    if live_carve(&run).is_some() {
        let spent = run.nni("carvesSpentThisFloor") + 1.0;
        run.set("carveDirection", Value::Null);
        run.set("carvesSpentThisFloor", json!(spent));
    }
    run
}

/// `spendCarveOnPop`: a turn whose pop took pairs spends the carve.
pub fn spend_carve_on_pop(before: &RunState, after: RunState) -> RunState {
    if live_carve(before).is_some()
        && live_carve(&after).is_some()
        && after.nni("chunkPairsBrokenThisFloor") > before.nni("chunkPairsBrokenThisFloor")
    {
        spend_carve(after)
    } else {
        after
    }
}
