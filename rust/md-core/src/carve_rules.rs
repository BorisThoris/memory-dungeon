//! `carve-rules.ts`, the side the pop reads and the spend: aim which way the cascade walks.
//!
//! Entry points: `live_carve(run: &RunState) -> Option<&'static str>` [`liveCarve`],
//! `carve_offset(index, origin, columns, direction) -> i64` [`carveOffset`],
//! `on_carved_side(index: usize, origins: &[usize], columns: usize, direction: &str) -> bool` [`onCarvedSide`],
//! `carve_step(index: usize, columns: usize, total: usize, direction: &str) -> Option<usize>` [`carveStep`],
//! `spend_carve(run: RunState) -> RunState` [`spendCarve`], `spend_carve_on_pop(before: &RunState, after: RunState)
//! -> RunState` [`spendCarveOnPop`]. `can_carve`, `carve` [`canCarve`, `carve`].

use serde_json::{json, Value};

use crate::state::RunState;

pub const CARVE_FROM: f64 = 79.0;
pub const CARVE_LINKS: f64 = 2.0;

/// `carveLinksFor`: Depth 14 (`depth-rules.ts`) prices a carve at three.
pub fn carve_links_for(run: &RunState) -> f64 {
    if crate::common::depth_has(run, "carve_three") { 3.0 } else { CARVE_LINKS }
}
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

/// `isCarveUnlocked`: rules 79, and the floor the verb staircase names (7 from rules 89, 25 before).
fn carve_unlocked(run: &RunState) -> bool {
    let first = if run.run_rules_version >= 89.0 { 7.0 } else { 25.0 };
    run.run_rules_version >= CARVE_FROM && run.board.as_ref().map_or(0.0, crate::descent_length_rules::content_floor) >= first
}

/// `canCarve`: between turns, unlocked, two links in the meter, none already set.
pub fn can_carve(run: &RunState) -> bool {
    run.status == "playing"
        && run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.is_empty())
        && carve_unlocked(run)
        && live_carve(run).is_none()
        && crate::state::nni(run.nni("holdLinks")) >= carve_links_for(run)
}

/// `carve`: two links spent, the direction on the board until a pop uses it. Depth (three links) is refused.
pub fn carve(run: &RunState, direction: &str) -> Result<RunState, String> {
    if !can_carve(run) || !CARVE_DIRECTIONS.contains(&direction) {
        return Ok(run.clone());
    }
    let mut next = run.clone();
    let links = crate::state::nni(run.nni("holdLinks"));
    let carves = run.nni("carvesThisFloor");
    next.set("carveDirection", json!(direction));
    next.set("holdLinks", json!(links - carve_links_for(run)));
    next.set("carvesThisFloor", json!(carves + 1.0));
    Ok(next)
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
