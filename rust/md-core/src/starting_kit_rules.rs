//! `starting-kit-rules.ts`: the starting kits (rules 123), and what one does to the opening run.

use serde_json::{json, Value};

use crate::state::RunState;

pub const STARTING_KITS_FROM: f64 = 123.0;

/// (id, peeks, bombs, misses, gold, relic): `STARTING_KITS` (the Lamplighter is not shipped).
const STARTING_KITS: [(&str, f64, f64, f64, f64, Option<&str>); 5] = [
    ("seer", 1.0, -1.0, 0.0, 0.0, None),
    ("sapper", -1.0, 1.0, 0.0, 0.0, None),
    ("purse", -1.0, -1.0, 0.0, 30.0, None),
    ("gilded", 0.0, -1.0, 0.0, 0.0, Some("gilded_chain")),
    ("spare", -1.0, -1.0, 1.0, 0.0, None),
];

/// `isStartingKitId`: a kit this build ships.
pub fn is_starting_kit(id: &str) -> bool {
    STARTING_KITS.iter().any(|(kit, ..)| *kit == id)
}

/// `applyStartingKit`: the kit's tools, misses, gold and relic added to the run, when the start can pay what it gives up
/// (`startingKitPayable`); otherwise the run is left as it is.
pub fn apply_starting_kit(run: &mut RunState, id: &str) {
    let Some(&(_, peeks, bombs, misses, gold, relic)) = STARTING_KITS.iter().find(|(k, ..)| *k == id) else { return };
    let bank = run.get("missBank").and_then(Value::as_array).cloned().unwrap_or_default();
    let opening: f64 = bank.iter().map(|g| crate::state::nni_value(g.get("misses"))).sum();
    let payable = (peeks >= 0.0 || run.nni("peekCharges") >= -peeks)
        && (bombs >= 0.0 || run.nni("bombCharges") >= -bombs)
        && (misses >= 0.0 || opening - 1.0 >= -misses)
        && (misses <= 0.0 || opening + misses <= crate::miss_bank::miss_bank_cap_plain(run));
    if !payable {
        return;
    }
    run.set("startingKit", json!(id));
    run.set("peekCharges", json!(run.nni("peekCharges") + peeks));
    run.set("bombCharges", json!(run.nni("bombCharges") + bombs));
    if let Some(first) = bank.first() {
        let mut first = first.clone();
        if let Some(obj) = first.as_object_mut() {
            obj.insert("misses".into(), json!(crate::state::nni_value(obj.get("misses")) + misses));
        }
        let mut grants = vec![first];
        grants.extend(bank.iter().skip(1).cloned());
        run.set("missBank", Value::Array(grants));
    }
    run.set("gold", json!(run.nni("gold") + gold));
    if let Some(relic) = relic {
        if !run.has_relic(relic) {
            run.relics.push(relic.to_string());
        }
    }
}
