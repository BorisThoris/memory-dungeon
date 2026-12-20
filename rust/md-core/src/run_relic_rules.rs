//! `run-relic-rules.ts`: a relic's rank.

use serde_json::Value;

use crate::state::RunState;

const CAMP_RULES_VERSION: f64 = 58.0;
const CAMP_UPGRADE_MAX_RANK: f64 = 3.0;

/// `relicRank` (`run-relic-rules.ts`).
pub fn relic_rank(run: &RunState, id: &str) -> f64 {
    if !run.has_relic(id) {
        return 0.0;
    }
    let bought = match run.get("storePurchases").and_then(|p| p.get(id)) {
        None | Some(Value::Null) => Some(1.0),
        Some(v) => v.as_f64(),
    };
    // `isCampUpgrade` tests the list with the Candle whatever the rules (`CAMP_UPGRADE_IDS_WITH_CANDLE`).
    let is_camp_upgrade = matches!(id, "long_look" | "deep_pockets" | "gilded_chain" | "tallow_candle");
    if run.run_rules_version >= CAMP_RULES_VERSION && is_camp_upgrade {
        let b = match bought {
            Some(b) if b.is_finite() => b.floor(),
            _ => 1.0,
        };
        CAMP_UPGRADE_MAX_RANK.min(b.max(1.0))
    } else {
        1.0
    }
}

