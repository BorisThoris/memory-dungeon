//! `zone-rules.ts`: igniting the Zone (`igniteZone`). Its flips and its resolve run matches and are not ported.

use serde_json::{json, Value};

use crate::session_stats_rules::normalize_session_stats;
use crate::state::{nni, string_array, RunState};
use crate::tile_identity::is_singleton_utility_pair_key;

const ZONE_PAIRS_AT_INFERNO: f64 = 3.0;
const ZONE_PAIRS_AT_LEGENDARY: f64 = 4.0;
const ZONE_PAIRS_CAP: f64 = 6.0;
const HEAT_INFERNO_FROM: f64 = 16.0;
const HEAT_LEGENDARY_FROM: f64 = 25.0;
const COMBO_ASCENSION_SPAN: f64 = 25.0;

/// `zonePairsForCombo`: none below Inferno, three at it, four at Legendary and one more each ascension, to six.
fn zone_pairs_for_combo(combo: f64) -> f64 {
    let links = nni(combo);
    if links < HEAT_INFERNO_FROM {
        return 0.0;
    }
    if links < HEAT_LEGENDARY_FROM {
        return ZONE_PAIRS_AT_INFERNO;
    }
    let ascension = ((links - HEAT_LEGENDARY_FROM) / COMBO_ASCENSION_SPAN).floor() + 1.0;
    ZONE_PAIRS_CAP.min(ZONE_PAIRS_AT_LEGENDARY + (ascension - 1.0).max(0.0))
}

fn is_zone_active(run: &RunState) -> bool {
    run.get("zone").is_some_and(|z| !z.is_null() && crate::state::nni_value(z.get("pairs")) > 0.0)
}

/// `hiddenPairCount`: whole face-down pairs, a Triples three not counted.
fn hidden_pair_count(run: &RunState) -> f64 {
    let Some(board) = run.board.as_ref() else { return 0.0 };
    let triples = string_array(board.rest.get("tripleKeys"));
    let mut halves: Vec<(&str, u32)> = Vec::new();
    for tile in board.tiles.iter().filter(|t| t.state == "hidden" && !is_singleton_utility_pair_key(&t.pair_key)) {
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1 += 1,
            None => halves.push((&tile.pair_key, 1)),
        }
    }
    halves.iter().filter(|(k, n)| *n == 2 && !triples.iter().any(|t| t == k)).count() as f64
}

/// `zonePairsAvailable`.
fn zone_pairs_available(run: &RunState) -> f64 {
    let Some(board) = run.board.as_ref() else { return 0.0 };
    if run.status != "playing" || is_zone_active(run) || !board.flipped_tile_ids.is_empty() {
        return 0.0;
    }
    let combo = crate::state::nni_value(run.stats.get("currentStreak"));
    let pairs = zone_pairs_for_combo(combo).min(hidden_pair_count(run));
    if pairs >= 2.0 { pairs } else { 0.0 }
}

/// `igniteZone`.
pub fn ignite_zone(before: &RunState) -> Result<RunState, String> {
    let pairs = zone_pairs_available(before);
    if pairs == 0.0 {
        return Ok(before.clone());
    }
    if before.get("comboCashIn") == Some(&Value::Bool(true)) {
        return Err("combo.cash_in".into());
    }
    let mut run = before.clone();
    let mut stats = normalize_session_stats(&before.stats);
    stats.insert("currentStreak".into(), json!(0.0));
    run.stats = Value::Object(stats);
    run.set("zone", json!({ "pairs": pairs }));
    run.set("zonesThisRun", json!(before.nni("zonesThisRun") + 1.0));
    run.set("lastZone", Value::Null);
    run.set("powersUsedThisRun", json!(true));
    run.set("chunkPairsThisChain", json!(0.0));
    run.set("skipMomentumThisChain", json!(0.0));
    run.set("comboLinksCarried", json!(0.0));
    Ok(run)
}
