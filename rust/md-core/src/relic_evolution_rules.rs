//! `relic-evolution-rules.ts` (rules 77 to 115): a blueprint and both its camp upgrades at full rank buy an evolution
//! for 30 gold. Evolutions retire at rules 116. What each one does lives where it acts (`common::has_evolution`).

use serde_json::json;

use crate::run_relic_rules::relic_rank;
use crate::state::{string_array, RunState};

const EVOLUTION_RULES_FROM: f64 = 77.0;
const EVOLUTIONS_RETIRED_FROM: f64 = 116.0;
const EVOLUTION_PRICE: f64 = 30.0;

/// `EVOLUTIONS`: each recipe and the two camp upgrades it grows from.
pub const EVOLUTIONS: [(&str, [&str; 2]); 6] = [
    ("lantern_of_recall", ["long_look", "tallow_candle"]),
    ("misers_vault", ["deep_pockets", "gilded_chain"]),
    ("cartographers_thread", ["long_look", "gilded_chain"]),
    ("keystone_heart", ["deep_pockets", "tallow_candle"]),
    ("unmasking_glass", ["tallow_candle", "gilded_chain"]),
    ("echo_chamber", ["long_look", "deep_pockets"]),
];

fn evolution_rank(run: &RunState) -> f64 {
    if run.run_rules_version >= 111.0 { 2.0 } else { 3.0 }
}

fn maxed(run: &RunState, id: &str) -> bool {
    run.has_relic(id) && relic_rank(run, id) >= evolution_rank(run)
}

/// `availableEvolutions`, by id.
pub fn available_evolutions(run: &RunState) -> Vec<&'static str> {
    if run.run_rules_version < EVOLUTION_RULES_FROM || run.run_rules_version >= EVOLUTIONS_RETIRED_FROM {
        return Vec::new();
    }
    let blueprints = string_array(run.get("blueprints"));
    let evolved = string_array(run.get("evolutions"));
    let declined = string_array(run.get("declinedEvolutions"));
    let firsts_spent: Vec<&str> = EVOLUTIONS.iter().filter(|(id, _)| evolved.iter().any(|e| e == id)).map(|(_, from)| from[0]).collect();
    EVOLUTIONS
        .iter()
        .filter(|(id, from)| {
            blueprints.iter().any(|b| b == id)
                && !evolved.iter().any(|e| e == id)
                && !declined.iter().any(|d| d == id)
                && !firsts_spent.contains(&from[0])
                && maxed(run, from[0])
                && maxed(run, from[1])
        })
        .map(|(id, _)| *id)
        .collect()
}

/// `applyEvolution`: None when the recipe is not on offer or the gold is short.
pub fn apply_evolution(run: &RunState, id: &str) -> Option<RunState> {
    let gold = run.nni("gold");
    if !available_evolutions(run).contains(&id) || gold < EVOLUTION_PRICE {
        return None;
    }
    let mut next = run.clone();
    next.set("gold", json!(gold - EVOLUTION_PRICE));
    let mut evolutions = string_array(run.get("evolutions"));
    evolutions.push(id.to_string());
    next.set("evolutions", json!(evolutions));
    Some(next)
}
