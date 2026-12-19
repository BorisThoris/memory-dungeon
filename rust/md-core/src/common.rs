//! Small helpers the turn rules share: session stats (`session-stats-rules.ts`), the resolve clock
//! (`run-timer-rules.ts`), the rating (`scoring-rules.ts`), tile identity (`tile-identity.ts`), neighbours.

use serde_json::{json, Map, Value};

use crate::state::{nni, nni_value, Board, RunState, Tile};

pub const WILD_PAIR_KEY: &str = "__wild__";

/// `isSingletonUtilityPairKey`: the wild joker is the last card with no partner.
pub fn is_singleton_utility_pair_key(pair_key: &str) -> bool {
    pair_key == WILD_PAIR_KEY
}

pub fn is_wild_pair_key(pair_key: &str) -> bool {
    pair_key == WILD_PAIR_KEY
}

/// `calculateRating`.
pub fn calculate_rating(tries: f64) -> &'static str {
    if tries == 0.0 {
        "S++"
    } else if tries == 1.0 {
        "S"
    } else if tries == 2.0 {
        "A"
    } else if tries <= 4.0 {
        "B"
    } else if tries <= 6.0 {
        "C"
    } else if tries <= 8.0 {
        "D"
    } else {
        "F"
    }
}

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

fn is_rating(v: Option<&Value>) -> bool {
    matches!(v.and_then(Value::as_str), Some("S++" | "S" | "A" | "B" | "C" | "D"))
}

/// `normalizeSessionStats` (bestScore fallback 0).
pub fn normalize_session_stats(stats: &Value) -> Map<String, Value> {
    let g = |k: &str| stats.get(k);
    let tries = nni_value(g("tries"));
    let mut m = Map::new();
    m.insert("totalScore".into(), json!(nni_value(g("totalScore"))));
    m.insert("currentLevelScore".into(), json!(nni_value(g("currentLevelScore"))));
    m.insert("bestScore".into(), json!(nni_value(g("bestScore"))));
    m.insert("tries".into(), json!(tries));
    m.insert(
        "rating".into(),
        if is_rating(g("rating")) { g("rating").cloned().unwrap() } else { json!(calculate_rating(tries)) },
    );
    m.insert("levelsCleared".into(), json!(nni_value(g("levelsCleared"))));
    m.insert("matchesFound".into(), json!(nni_value(g("matchesFound"))));
    m.insert("mismatches".into(), json!(nni_value(g("mismatches"))));
    m.insert("highestLevel".into(), json!(nni_value(g("highestLevel")).max(1.0)));
    m.insert("currentStreak".into(), json!(nni_value(g("currentStreak"))));
    m.insert("bestStreak".into(), json!(nni_value(g("bestStreak"))));
    m.insert("perfectClears".into(), json!(nni_value(g("perfectClears"))));
    m.insert("tileTraitMatches".into(), Value::Object(normalize_trait_counts(g("tileTraitMatches"))));
    m.insert("tileTraitMismatches".into(), Value::Object(normalize_trait_counts(g("tileTraitMismatches"))));
    m.insert("shufflesUsed".into(), json!(nni_value(g("shufflesUsed"))));
    m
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

/// `orthogonalNeighbourIndices` (no Fold: a Fold board is refused before this is reached).
pub fn orthogonal_neighbour_indices(index: usize, columns: f64, tile_count: usize) -> Vec<usize> {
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
    out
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
pub fn check_no_depth(run: &RunState) -> Result<(), String> {
    if run.nni("depth") > 0.0 {
        return Err("depth".into());
    }
    Ok(())
}
