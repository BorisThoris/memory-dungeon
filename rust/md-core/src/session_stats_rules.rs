//! `session-stats-rules.ts`: `normalizeSessionStats`.

use serde_json::{json, Map, Value};

use crate::scoring_rules::calculate_rating;
use crate::state::nni_value;

const TRAIT_KINDS: [&str; 4] = ["echo", "heavy", "conduit", "stasis"];

fn trait_counts(value: Option<&Value>) -> Value {
    let mut out = Map::new();
    for kind in TRAIT_KINDS {
        out.insert(kind.into(), json!(nni_value(value.and_then(|v| v.get(kind)))));
    }
    Value::Object(out)
}

/// `normalizeSessionStats(stats)` (bestScoreFallback 0). `runRecord`: anything but a plain object reads as `{}`.
pub fn normalize_session_stats(stats: &Value) -> Map<String, Value> {
    let empty = Map::new();
    let source = stats.as_object().unwrap_or(&empty);
    let n = |key: &str| nni_value(source.get(key));
    let tries = n("tries");
    let rating = match source.get("rating").and_then(Value::as_str) {
        Some(r @ ("S++" | "S" | "A" | "B" | "C" | "D")) => r.to_string(),
        _ => calculate_rating(tries).to_string(),
    };
    let best_score = match source.get("bestScore") {
        None | Some(Value::Null) => 0.0,
        Some(v) => nni_value(Some(v)),
    };
    let mut out = Map::new();
    out.insert("totalScore".into(), json!(n("totalScore")));
    out.insert("currentLevelScore".into(), json!(n("currentLevelScore")));
    out.insert("bestScore".into(), json!(best_score));
    out.insert("tries".into(), json!(tries));
    out.insert("rating".into(), json!(rating));
    out.insert("levelsCleared".into(), json!(n("levelsCleared")));
    out.insert("matchesFound".into(), json!(n("matchesFound")));
    out.insert("mismatches".into(), json!(n("mismatches")));
    out.insert("highestLevel".into(), json!(n("highestLevel").max(1.0)));
    out.insert("currentStreak".into(), json!(n("currentStreak")));
    out.insert("bestStreak".into(), json!(n("bestStreak")));
    out.insert("perfectClears".into(), json!(n("perfectClears")));
    out.insert("tileTraitMatches".into(), trait_counts(source.get("tileTraitMatches")));
    out.insert("tileTraitMismatches".into(), trait_counts(source.get("tileTraitMismatches")));
    out.insert("shufflesUsed".into(), json!(n("shufflesUsed")));
    out
}
