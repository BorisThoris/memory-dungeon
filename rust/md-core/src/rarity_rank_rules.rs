//! `rarity-rank-rules.ts` (rules 116): the four camp relics offered at a rank, drawn with their rarity.

use serde_json::Value;

use crate::state::{nni, nni_value, RunState};
use crate::stop_shelf_catalog::RANKED_RELIC_IDS;

const RARITY_RANKS_FROM: f64 = 116.0;

/// `rarityRanks`.
pub fn rarity_ranks(rules_version: f64) -> bool {
    nni(rules_version) >= RARITY_RANKS_FROM
}

/// `RANK_OF_RARITY`.
pub fn rank_of_rarity(rarity: &str) -> f64 {
    match rarity {
        "rare" => 3.0,
        "uncommon" => 2.0,
        _ => 1.0,
    }
}

/// `stopSetAsideRank`: the rank the relic set aside was offered at, when it is a ranked one.
pub fn stop_set_aside_rank(run: &RunState) -> Option<f64> {
    let id = run.get("stopSetAside").and_then(Value::as_str).filter(|s| !s.is_empty())?;
    if !(rarity_ranks(run.run_rules_version) && RANKED_RELIC_IDS.contains(&id)) {
        return None;
    }
    // `offerRank`: `stopOfferRanks?.[id] ?? 1`, held to 1..3.
    let raw = run.get("stopOfferRanks").and_then(|r| r.get(id)).filter(|v| !v.is_null());
    let rank = match raw {
        None => 1.0,
        Some(v) => nni_value(Some(v)),
    };
    Some(3f64.min(1f64.max(rank)))
}
