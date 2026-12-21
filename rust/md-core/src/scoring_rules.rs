//! `scoring-rules.ts`: the study window (`getMemorizeDurationForRun`) and the rating.

use crate::jsmath;
use crate::pair_curve::pairs_for_floor;
use crate::state::{nni, RunState};

pub const MEMORIZE_MIN_MS: f64 = 600.0;
pub const MEMORIZE_MAX_MS: f64 = 6000.0;
pub const MEMORIZE_PER_TILE_BASE_MS: f64 = 325.0;
pub const MEMORIZE_PER_TILE_STEP_MS: f64 = 12.0;
pub const MEMORIZE_PER_TILE_MIN_MS: f64 = 110.0;
const SMOKE_STUDY_CUT_PER_BURNOUT: f64 = 0.12;
const SMOKE_MAX: f64 = 3.0;

pub fn get_memorize_per_tile_budget(level: f64) -> f64 {
    let safe = nni(level).max(1.0);
    MEMORIZE_PER_TILE_MIN_MS.max(MEMORIZE_PER_TILE_BASE_MS - MEMORIZE_PER_TILE_STEP_MS * (safe - 1.0))
}

pub fn get_memorize_duration(level: f64, tile_count: Option<f64>) -> f64 {
    let tiles = match tile_count {
        Some(n) if nni(n) > 0.0 => nni(n),
        _ => pairs_for_floor(nni(level).max(1.0), 60.0) * 2.0,
    };
    let raw = get_memorize_per_tile_budget(level) * tiles;
    MEMORIZE_MAX_MS.min(MEMORIZE_MIN_MS.max(jsmath::round(raw)))
}

/// `getMemorizeDurationForRun` for a run without Depth or a held Long Look before rules 110 (the caller refuses those).
pub fn get_memorize_duration_for_run(run: &RunState, level: f64) -> f64 {
    let mut ms = get_memorize_duration(level, run.board.as_ref().map(|b| b.tiles.len() as f64));
    if run.has_mutator("short_memorize") {
        ms = MEMORIZE_MIN_MS.max(ms - 350.0);
    }
    // Depth 1 (`depth-rules.ts`): the study window a quarter shorter.
    if crate::common::depth_has(run, "short_study") {
        ms = MEMORIZE_MIN_MS.max(jsmath::round(ms * 0.75));
    }
    if run.resolve_delay_multiplier.is_finite() && run.resolve_delay_multiplier > 1.0 {
        ms = (ms * 1.55).floor();
    }
    // Long Look: a second more per rank on every floor, through rules 109; from rules 110 it lights a miss's partners.
    let long_look = crate::run_relic_rules::relic_rank(run, "long_look");
    if long_look > 0.0 && run.run_rules_version < 110.0 {
        ms += 1000.0 * long_look;
    }
    let smoke = SMOKE_MAX.min(nni(run.get("realmSmoke").and_then(serde_json::Value::as_f64).unwrap_or(0.0)));
    if smoke == 0.0 {
        return ms;
    }
    MEMORIZE_MIN_MS.max((ms * (1.0 - SMOKE_STUDY_CUT_PER_BURNOUT * smoke)).floor())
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
