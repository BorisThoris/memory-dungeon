//! `combo-cash-in-rules.ts`: Cash in (`?combo2=1` only): the multiplier's share of a match and the rung gold wait in a pot,
//! banked when the player cashes in (or ignites a Zone) and lost when the combo breaks on a miss.

use serde_json::{json, Map, Value};

use crate::session_stats_rules::normalize_session_stats;
use crate::state::{nni, nni_value, RunState};

const COMBO_BANK_KEEPS: f64 = 0.5;

/// `comboCashInActive`.
pub fn active(run: &RunState) -> bool {
    run.get("comboCashIn") == Some(&Value::Bool(true))
}

/// `runComboPot`: (score, gold).
fn pot(run: &RunState) -> (f64, f64) {
    let pot = run.get("comboPot");
    (nni_value(pot.and_then(|p| p.get("score"))), nni_value(pot.and_then(|p| p.get("gold"))))
}

fn stat(stats: &Map<String, Value>, key: &str) -> f64 {
    nni_value(stats.get(key))
}

/// `potMatch`: the match's share above the plain score and the rung gold go into the pot.
pub fn pot_match(before: &RunState, after: &mut RunState, match_score: f64, multiplier: f64, rung_gold: f64) {
    if !active(after) {
        return;
    }
    let score = nni(match_score);
    let m = if multiplier.is_finite() { multiplier.max(1.0) } else { 1.0 };
    let share_raw = if m <= 1.0 { 0.0 } else { score - (score / m).floor() };
    let share = share_raw.min(nni_value(after.stats.get("totalScore")));
    let gold = nni(rung_gold).min(after.nni("gold"));
    if share == 0.0 && gold == 0.0 {
        return;
    }
    let (pot_score, pot_gold) = pot(after);
    let mut stats = normalize_session_stats(&after.stats);
    let total = stat(&stats, "totalScore") - share;
    let level = (stat(&stats, "currentLevelScore") - share).max(0.0);
    let best = stat(&normalize_session_stats(&before.stats), "bestScore").max(total);
    stats.insert("totalScore".into(), json!(total));
    stats.insert("currentLevelScore".into(), json!(level));
    stats.insert("bestScore".into(), json!(best));
    let gold_left = after.nni("gold") - gold;
    after.set("gold", json!(gold_left));
    after.set("comboPot", json!({ "score": pot_score + share, "gold": pot_gold + gold }));
    after.stats = Value::Object(stats);
}

/// `bankComboPot`.
pub fn bank_combo_pot(run: &RunState) -> RunState {
    let mut next = run.clone();
    let (score, gold) = pot(run);
    next.set("comboPot", Value::Null);
    if !(score > 0.0 || gold > 0.0) {
        return next;
    }
    let mut stats = normalize_session_stats(&run.stats);
    let total = stat(&stats, "totalScore") + score;
    let cash_ins = run.nni("comboCashIns") + 1.0;
    next.set("gold", json!(run.nni("gold") + gold));
    next.set("comboCashIns", json!(cash_ins));
    next.set(
        "lastComboCashIn",
        json!({ "score": score, "gold": gold, "key": format!("cash-in:{}", crate::jsmath::num_to_string(cash_ins)), "combo": stat(&stats, "currentStreak") }),
    );
    let level = stat(&stats, "currentLevelScore") + score;
    let best = stat(&stats, "bestScore").max(total);
    stats.insert("totalScore".into(), json!(total));
    stats.insert("currentLevelScore".into(), json!(level));
    stats.insert("bestScore".into(), json!(best));
    next.stats = Value::Object(stats);
    next
}

/// `cashInCombo`: the pot banked, and the combo, its pop pairs and its carried links kept at half.
pub fn cash_in_combo(run: &RunState) -> RunState {
    let (score, gold) = pot(run);
    let can = active(run)
        && run.status == "playing"
        && !run.get("zone").is_some_and(crate::state::js_truthy)
        && run.board.as_ref().is_none_or(|b| b.flipped_tile_ids.is_empty())
        && (score > 0.0 || gold > 0.0);
    if !can {
        return run.clone();
    }
    let mut banked = bank_combo_pot(run);
    let keeps = |v: f64| (nni(v) * COMBO_BANK_KEEPS).floor();
    let combo = keeps(nni_value(banked.stats.get("currentStreak")));
    let chunk = keeps(banked.nni("chunkPairsThisChain"));
    let skip = keeps(banked.nni("skipMomentumThisChain"));
    let carried = combo.min(banked.nni("comboLinksCarried"));
    banked.set("chunkPairsThisChain", json!(chunk));
    banked.set("skipMomentumThisChain", json!(skip));
    banked.set("comboLinksCarried", json!(carried));
    if let Some(stats) = banked.stats.as_object_mut() {
        stats.insert("currentStreak".into(), json!(combo));
    }
    banked
}
