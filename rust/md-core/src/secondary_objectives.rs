//! `secondary-objectives.ts`: the tags a floor clear earns on its own (`getFloorClearLevelResultTags`).

use crate::state::{js_truthy, RunState};

/// `getFloorClearLevelResultTags`: a perfect clear with no peek and no shuffle is a perfect scout.
pub fn get_floor_clear_level_result_tags(run: &RunState, perfect: bool) -> Vec<String> {
    let shuffled = run.get("shuffleUsedThisFloor").is_some_and(js_truthy);
    if perfect && run.peek_revealed_tile_ids.is_empty() && !shuffled {
        vec!["perfect_scout".into()]
    } else {
        Vec::new()
    }
}

