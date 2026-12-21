//! Small helpers the turn rules share: session stats (`session-stats-rules.ts`), the resolve clock
//! (`run-timer-rules.ts`), the rating (`scoring-rules.ts`), tile identity (`tile-identity.ts`), neighbours.

use serde_json::{json, Map, Value};

use crate::state::{nni, nni_value, Board, RunState, Tile};

pub use crate::scoring_rules::calculate_rating;
pub use crate::session_stats_rules::normalize_session_stats;
pub use crate::tile_identity::{is_singleton_utility_pair_key, is_wild_pair_key, WILD_PAIR_KEY};

const TRAIT_KINDS: [&str; 4] = ["echo", "heavy", "conduit", "stasis"];

/// `normalizeTileTraitCountStats`.
pub fn normalize_trait_counts(counts: Option<&Value>) -> Map<String, Value> {
    let mut next = Map::new();
    for kind in TRAIT_KINDS {
        let v = counts.and_then(|c| c.get(kind));
        next.insert(kind.into(), json!(nni_value(v)));
    }
    next
}

/// `addTileTraitCountStats`.
pub fn add_trait_counts(counts: Option<&Value>, tiles: &[&Tile]) -> Value {
    let mut next = normalize_trait_counts(counts);
    let mut counted: Vec<String> = Vec::new();
    for tile in tiles {
        let Some(kind) = tile.rest.get("tileTraitKind").and_then(Value::as_str) else { continue };
        if kind.is_empty() {
            continue;
        }
        let key = format!("{}:{}", tile.pair_key, kind);
        if counted.contains(&key) {
            continue;
        }
        counted.push(key);
        let n = next.get(kind).and_then(Value::as_f64).unwrap_or(0.0);
        next.insert(kind.into(), json!(n + 1.0));
    }
    Value::Object(next)
}

/// A number field of the stats as `runNonNegativeInteger` reads it.
pub fn stat(run: &RunState, key: &str) -> f64 {
    nni_value(run.stats.get(key))
}

/// `clearResolveState`.
pub fn clear_resolve_state(run: &RunState) -> crate::state::TimerState {
    let mut t = run.timer_state.clone();
    t.resolve_remaining_ms = None;
    t.paused_from_status = None;
    t
}

/// `orthogonalNeighbourIndices` (`skittish-cards-rules.ts`): a Fold's wall cuts the edges it stands between.
pub fn orthogonal_neighbour_indices(index: usize, columns: f64, tile_count: usize, fold: Option<&crate::board_fold_rules::BoardFold>) -> Vec<usize> {
    let cols = (columns.floor() as i64).max(1) as usize;
    let row = index / cols;
    let col = index % cols;
    let mut out = Vec::new();
    if row > 0 {
        out.push(index - cols);
    }
    if index + cols < tile_count {
        out.push(index + cols);
    }
    if col > 0 {
        out.push(index - 1);
    }
    if col < cols - 1 && index + 1 < tile_count {
        out.push(index + 1);
    }
    if fold.is_some() {
        out.retain(|&cell| !crate::board_fold_rules::fold_cuts_edge(index, cell, cols as f64, fold, true));
    }
    out
}

/// The board's Fold (`board.fold`).
pub fn fold_of(board: &Board) -> Option<crate::board_fold_rules::BoardFold> {
    crate::board_fold_rules::board_fold(board)
}

pub fn board_columns(board: &Board) -> f64 {
    board.rest.get("columns").and_then(Value::as_f64).unwrap_or(0.0)
}

pub fn has_fold(board: &Board) -> bool {
    board.rest.get("fold").is_some_and(|v| !v.is_null())
}

/// `run.gold ?? 0` through `runNonNegativeInteger`.
pub fn run_gold(run: &RunState) -> f64 {
    run.nni("gold")
}

/// `Math.max(1, nni(level))` of the run's board.
pub fn board_level(run: &RunState) -> f64 {
    run.board.as_ref().map(|b| nni(b.level)).unwrap_or(0.0)
}

/// Unique, in first-seen order (`[...new Set(xs)]`).
pub fn uniq(items: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for item in items {
        if !out.contains(&item) {
            out.push(item);
        }
    }
    out
}

/// `depthHas(run, ...)`: any Depth rung. md-core plays Depth 0 only.
/// The Depths' rungs in order (`DEPTH_RUNGS`, `depth-rules.ts`): rung n is played from Depth n.
pub const DEPTH_RUNGS: [&str; 20] = [
    "short_study", "no_misses_sold", "two_to_open", "no_calm_door", "bank_cap_down", "dearer_store", "wanderers_early",
    "keeper_fast", "cartographer_fast", "warden_fast", "masks_early", "sleepers_early", "hold_seven", "carve_three",
    "no_shuffle_start", "sleepers_three", "masks_three", "learned_early", "wanderers_three", "warden_always",
];

/// `runDepth`.
pub fn run_depth(run: &RunState) -> f64 {
    (DEPTH_RUNGS.len() as f64).min(run.nni("depth"))
}

/// `depthHas`: whether the run's Depth reaches this rung.
pub fn depth_has(run: &RunState, id: &str) -> bool {
    depth_has_at(run_depth(run), id)
}

/// `depthHas({ depth }, id)`.
pub fn depth_has_at(depth: f64, id: &str) -> bool {
    DEPTH_RUNGS.iter().position(|r| *r == id).is_some_and(|i| (DEPTH_RUNGS.len() as f64).min(crate::state::nni(depth)) >= (i + 1) as f64)
}

/// Every rung of the Depths is played now; the run's creation (two to open, no shuffle) is the TS side's.
pub fn check_no_depth(_run: &RunState) -> Result<(), String> {
    Ok(())
}

/// `hasEvolution` (`relic-evolution-rules.ts`).
pub fn has_evolution(run: &RunState, id: &str) -> bool {
    crate::state::string_array(run.get("evolutions")).iter().any(|e| e == id)
}
