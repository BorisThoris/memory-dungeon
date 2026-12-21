//! `boss-reward-rules.ts` (rules 75): an act boss's clear opens the boss doors and pays its reward.

use serde_json::json;

use crate::descent_length_rules::descent_floor_for;
use crate::floor_mutator_schedule::{descent_act_for_floor, endless_descent_floor};
use crate::state::{nni, nni_value, RunState};

const BOSS_REWARD_RULES_FROM: f64 = 75.0;
const BOSS_WILD_GOLD: f64 = 12.0;
const BLUEPRINTS_RETIRED_FROM: f64 = 116.0;
const BLUEPRINT_ORDER: [&str; 6] = ["lantern_of_recall", "misers_vault", "cartographers_thread", "keystone_heart", "unmasking_glass", "echo_chamber"];

/// `isActBossFloor`.
fn is_act_boss_floor(level: f64) -> bool {
    let level = if level.is_finite() { level } else { 1.0 };
    let clamped = level.floor().max(1.0);
    let floor = endless_descent_floor(clamped).unwrap_or(clamped);
    descent_act_for_floor(level).boss_floor == Some(floor)
}

/// `isActBossLevel`.
pub fn is_act_boss_level(level: f64, rules_version: f64) -> bool {
    is_act_boss_floor(descent_floor_for(level, rules_version))
}

/// `offersBossDoors` at the plain pace (`nextDescentLevel` is the next floor; the test pace is refused upstream).
pub fn offers_boss_doors(run: &RunState) -> bool {
    let Some(board) = run.board.as_ref() else { return false };
    let next = 1f64.max(nni(board.level)) + 1.0;
    run.run_rules_version >= BOSS_REWARD_RULES_FROM && is_act_boss_level(next, run.run_rules_version)
}

/// `applyBossReward`.
pub fn apply_boss_reward(mut run: RunState, level: f64, severity: Option<&str>) -> Result<RunState, String> {
    if run.run_rules_version < BOSS_REWARD_RULES_FROM || !is_act_boss_level(level, run.run_rules_version) {
        return Ok(run);
    }
    let Some(severity) = severity else { return Ok(run) };
    if severity == "calm" {
        run.set("lastBossReward", json!({ "kind": "clear" }));
        return Ok(run);
    }
    if severity == "raging" && nni(run.run_rules_version) < BLUEPRINTS_RETIRED_FROM {
        // The next blueprint not held (`BLUEPRINT_ORDER`); with every one held, raging pays the wild gold.
        let held: Vec<String> = crate::state::string_array(run.get("blueprints")).into_iter().filter(|id| BLUEPRINT_ORDER.contains(&id.as_str())).collect();
        if let Some(next) = BLUEPRINT_ORDER.iter().find(|id| !held.iter().any(|h| h == *id)) {
            let mut blueprints = held.clone();
            blueprints.push(next.to_string());
            run.set("blueprints", json!(blueprints));
            run.set("lastBossReward", json!({ "kind": "blueprint", "blueprint": next }));
            return Ok(run);
        }
    }
    let gold = nni_value(run.get("gold")) + BOSS_WILD_GOLD;
    run.set("gold", json!(gold));
    run.set("lastBossReward", json!({ "kind": "gold", "gold": BOSS_WILD_GOLD }));
    Ok(run)
}
