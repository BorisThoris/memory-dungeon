//! `misers-purse-rules.ts`: a Curio offers the Miser's Purse; taking it fills a relic slot (giving one up when every slot
//! is held) and the bank keeps no more than its new cap. `sellRelic` (rules 113) lives beside it: both give up a relic.

use serde_json::{json, Map, Value};

use crate::miss_bank::{grant_misses, miss_bank_cap_plain, miss_bank_value, read_miss_bank};
use crate::state::RunState;

const RELIC_SLOTS: usize = 4;
const RELIC_SLOTS_FROM: f64 = 76.0;

fn held_relic_ids(run: &RunState) -> Vec<String> {
    let mut held: Vec<String> = Vec::new();
    for id in &run.relics {
        if !held.contains(id) {
            held.push(id.clone());
        }
    }
    held
}

fn relic_slots_full(run: &RunState) -> bool {
    run.run_rules_version >= RELIC_SLOTS_FROM && held_relic_ids(run).len() >= RELIC_SLOTS
}

/// `giveUpRelic`: the relic and its ranks.
fn give_up_relic(run: &mut RunState, id: &str) {
    run.relics.retain(|held| held != id);
    let mut purchases = run.get("storePurchases").and_then(Value::as_object).cloned().unwrap_or_else(Map::new);
    purchases.shift_remove(id);
    run.set("storePurchases", Value::Object(purchases));
}

fn trim_bank(run: &mut RunState, level: f64) {
    if let Some(bank) = read_miss_bank(run) {
        let cap = miss_bank_cap_plain(run);
        run.set("missBank", miss_bank_value(&grant_misses(&bank, level, 0.0, cap)));
    }
}

/// `takeMisersPurse(run, replace)`.
pub fn take_misers_purse(run: &RunState, replace: Option<&str>) -> Option<RunState> {
    if run.status != "playing" || run.nni("misersPurseOffers") <= 0.0 || run.has_relic("misers_purse") {
        return None;
    }
    let full = relic_slots_full(run);
    if full && !replace.is_some_and(|id| run.has_relic(id)) {
        return None;
    }
    let mut taken = run.clone();
    if full {
        give_up_relic(&mut taken, replace.unwrap());
    }
    taken.set("misersPurseOffers", json!(0));
    taken.relics.push("misers_purse".into());
    taken.set("powersUsedThisRun", json!(true));
    let level = run.board.as_ref().map_or(1.0, |b| b.level);
    trim_bank(&mut taken, level);
    Some(taken)
}

/// The soak's purse: with every slot held it gives up its lowest-ranked relic (the first of the lowest, in held order).
pub fn soak_take_misers_purse(run: &RunState) -> Option<RunState> {
    let lowest = if relic_slots_full(run) {
        let mut held: Vec<String> = held_relic_ids(run).into_iter().filter(|id| id != "misers_purse").collect();
        held.sort_by(|a, b| crate::run_relic_rules::relic_rank(run, a).partial_cmp(&crate::run_relic_rules::relic_rank(run, b)).unwrap());
        held.into_iter().next()
    } else {
        None
    };
    take_misers_purse(run, lowest.as_deref())
}

/// `sellRelic` (rules 113): half what was paid, its slot, ranks and awakening gone, the bank trimmed to its cap.
pub fn sell_relic(run: &RunState, id: &str) -> Option<RunState> {
    if run.run_rules_version < 113.0 || !run.has_relic(id) {
        return None;
    }
    let paid = crate::state::nni_value(run.get("relicPaid").and_then(|p| p.get(id)));
    let mut sold = run.clone();
    give_up_relic(&mut sold, id);
    sold.set("gold", json!(run.nni("gold") + (paid / 2.0).floor()));
    let mut relic_paid = run.get("relicPaid").and_then(Value::as_object).cloned().unwrap_or_else(Map::new);
    relic_paid.shift_remove(id);
    sold.set("relicPaid", Value::Object(relic_paid));
    let awakened = crate::state::string_array(run.get("awakened"));
    if awakened.iter().any(|a| a == id) {
        sold.set("awakened", json!(awakened.into_iter().filter(|a| a != id).collect::<Vec<_>>()));
    }
    let level = run.board.as_ref().map_or(1.0, |b| b.level);
    trim_bank(&mut sold, level);
    Some(sold)
}
