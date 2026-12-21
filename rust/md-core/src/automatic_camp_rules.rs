//! `automatic-camp-rules.ts` (rules 61 to 99): on a stop floor the camp buys one thing for the player as the next floor
//! opens. An evolution on offer first (bought, or lost for the run), then the player's preference, a nearly empty bank's
//! life, the least developed upgrade, a life, a bomb, a peek.

use serde_json::json;

use crate::run_store_rules::{buy_store_item, is_store_stop_floor};
use crate::state::{string_array, RunState};

const AUTOMATIC_CAMP_RULES_VERSION: f64 = 61.0;
const SNOWBALL_RELICS_FROM: f64 = 100.0;

fn is_pass_and_play(run: &RunState) -> bool {
    run.get("passAndPlay").and_then(|p| p.get("seats")).and_then(|s| s.as_array()).is_some_and(|s| s.len() >= 2)
}

/// `automaticCampReward(run).run`.
pub fn automatic_camp_reward(start: &RunState) -> Result<RunState, String> {
    let rules = start.run_rules_version;
    let Some(level) = start.board.as_ref().map(|b| b.level) else { return Ok(start.clone()) };
    if rules < AUTOMATIC_CAMP_RULES_VERSION || rules >= SNOWBALL_RELICS_FROM || start.status != "levelComplete" || !is_store_stop_floor(level) || is_pass_and_play(start) {
        return Ok(start.clone());
    }
    let mut run = start.clone();
    if let Some(recipe) = crate::relic_evolution_rules::available_evolutions(&run).first().copied() {
        if let Some(evolved) = crate::relic_evolution_rules::apply_evolution(&run, recipe) {
            return Ok(evolved);
        }
        let mut declined = string_array(run.get("declinedEvolutions"));
        declined.push(recipe.to_string());
        run.set("declinedEvolutions", json!(declined));
    }
    let find = |id: &str| -> Result<Option<RunState>, String> { buy_store_item(&run, id) };
    let mut upgrades: Vec<&str> = if rules >= 77.0 { vec!["long_look", "deep_pockets", "gilded_chain", "tallow_candle"] } else { vec!["long_look", "deep_pockets", "gilded_chain"] };
    upgrades.sort_by(|a, b| crate::run_relic_rules::relic_rank(&run, a).partial_cmp(&crate::run_relic_rules::relic_rank(&run, b)).unwrap());
    let preference = if rules >= 64.0 { run.get("campPreference").and_then(|v| v.as_str()) } else { None };
    let preferred: Vec<String> = match preference {
        Some("study") => vec!["long_look".into(), "peek".into()],
        Some("score") => vec!["gilded_chain".into()],
        Some("survive") => vec!["miss".into(), "deep_pockets".into(), "bomb".into()],
        Some("evolve") => {
            let blueprints = string_array(run.get("blueprints"));
            let mut from: Vec<String> = Vec::new();
            for (id, pair) in crate::relic_evolution_rules::EVOLUTIONS {
                if blueprints.iter().any(|b| b == id) {
                    for relic in pair {
                        if !from.iter().any(|f| f == relic) {
                            from.push(relic.to_string());
                        }
                    }
                }
            }
            from
        }
        _ => Vec::new(),
    };
    for id in &preferred {
        if let Some(bought) = find(id)? {
            return Ok(bought);
        }
    }
    let left = crate::miss_bank::read_miss_bank(&run).map(|bank| crate::miss_bank::sum_misses(&crate::miss_bank::normalize_miss_bank(&bank)));
    if left.map_or(f64::INFINITY, |l| l) <= 1.0 {
        if let Some(bought) = find("miss")? {
            return Ok(bought);
        }
    }
    for id in &upgrades {
        if let Some(bought) = find(id)? {
            return Ok(bought);
        }
    }
    if let Some(bought) = find("miss")? {
        return Ok(bought);
    }
    if run.nni("bombCharges") < 1.0 {
        if let Some(bought) = find("bomb")? {
            return Ok(bought);
        }
    }
    if run.nni("peekCharges") < 1.0 {
        if let Some(bought) = find("peek")? {
            return Ok(bought);
        }
    }
    Ok(run)
}
