//! `run-store-rules.ts`: buying a supply at the store stop (`buyStoreItem`, with the price and the row
//! `storeOffer` gives it). The supplies only: a relic on the shelf is refused (`store.buy_relic`), since its row
//! reads the rarity ranks, the slots and the relic catalog, none of them ported yet.

use serde_json::{json, Map, Value};

use crate::common::check_no_depth;
use crate::descent_length_rules::descent_length_for;
use crate::floor_mutator_schedule::descent_act_for_level;
use crate::miss_bank::{grant_misses, miss_bank_cap_plain, miss_bank_value, normalize_miss_bank, read_miss_bank, sum_misses};
use crate::state::{nni, nni_value, RunState};

pub const STORE_STOP_EVERY_FLOORS: f64 = 3.0;
const CAMP_RULES_VERSION: f64 = 58.0;
const TRAIT_CHARGES_FROM: f64 = 115.0;
const RELICS_DECIDE_FROM: f64 = 109.0;
const SCARCE_GOLD_FROM: f64 = 111.0;
const SUPPLY_PRICE_SCALE: f64 = 5.0;

/// A supply on the camp shelf (`campItemsFor` from rules 77 and `TRAIT_CHARGE_STORE_ITEMS`): (id, base, step).
const CAMP_SUPPLIES: [(&str, f64, f64); 3] = [("miss", 4.0, 2.0), ("peek", 3.0, 1.0), ("bomb", 4.0, 2.0)];
const TRAIT_CHARGE_SUPPLIES: [(&str, f64, f64); 2] = [("sweep", 5.0, 2.0), ("inscribe", 4.0, 2.0)];

/// `isStoreStopFloor`.
pub fn is_store_stop_floor(cleared_level: f64) -> bool {
    let level = nni(cleared_level);
    level > 0.0 && level % STORE_STOP_EVERY_FLOORS == 0.0
}

fn run_gold(run: &RunState) -> f64 {
    nni_value(run.get("gold"))
}

fn purchase_count(run: &RunState, id: &str) -> f64 {
    nni_value(run.get("storePurchases").and_then(|p| p.get(id)))
}

fn board_level(run: &RunState) -> Option<f64> {
    run.board.as_ref().map(|b| b.level)
}

/// `PRICE_FACTOR_BY_ACT[stopActOf(run)]`.
fn act_price_factor(run: &RunState) -> f64 {
    let rules = run.run_rules_version;
    let level = nni(board_level(run).unwrap_or(1.0)).max(1.0);
    let act = if level > descent_length_for(rules) { "endless" } else { descent_act_for_level(level, rules).id };
    match act {
        "gate" => 1.0,
        "living_dungeon" => 2.0,
        "deep" => 3.5,
        "abyss" => 4.0,
        _ => 5.0,
    }
}

/// `missesLeft`.
fn misses_left(run: &RunState) -> Option<f64> {
    read_miss_bank(run).map(|bank| sum_misses(&normalize_miss_bank(&bank)))
}

/// The supply's place on the shelf at this rules version, or None when the shelf does not carry it.
fn supply(run: &RunState, id: &str) -> Option<(f64, f64)> {
    let rules = run.run_rules_version;
    if rules < CAMP_RULES_VERSION {
        return None;
    }
    CAMP_SUPPLIES
        .iter()
        .chain(if rules >= TRAIT_CHARGES_FROM { TRAIT_CHARGE_SUPPLIES.iter() } else { [].iter() })
        .find(|(item, _, _)| *item == id)
        .map(|(_, base, step)| (*base, *step))
}

/// `buyStoreItem(run, id)` for a supply. `Ok(None)` is the TS `null`: the store refuses and the run is unchanged.
pub fn buy_store_item(run: &RunState, id: &str) -> Result<Option<RunState>, String> {
    check_no_depth(run)?;
    if run.run_rules_version < CAMP_RULES_VERSION {
        return Err("store.old_shelf".into());
    }
    let Some((base, step)) = supply(run, id) else {
        // A relic (or anything else) on the camp shelf: not ported. A supply the shelf does not carry has no row.
        return if matches!(id, "shuffle") { Ok(None) } else { Err("store.buy_relic".into()) };
    };
    // `isStocked`: no stock list means everything on the shelf is stocked.
    let stocked = match run.get("storeStock") {
        None | Some(Value::Null) => true,
        Some(Value::Array(stock)) => stock.iter().any(|s| s.as_str() == Some(id)),
        Some(_) => true,
    };
    if !stocked {
        return Ok(None);
    }
    let listed = base + step * purchase_count(run, id);
    let price_listed = if nni(run.run_rules_version) >= SCARCE_GOLD_FROM {
        (listed * SUPPLY_PRICE_SCALE * act_price_factor(run)).ceil()
    } else {
        listed
    };
    let gold = run_gold(run);
    let left = misses_left(run);
    let cap = miss_bank_cap_plain(run);
    // `missMercyOffered`: a life for whatever gold is left, once a floor, when the bank is under half.
    let mercy = id == "miss"
        && run.run_rules_version >= RELICS_DECIDE_FROM
        && run.get("storeMercyFloor").and_then(Value::as_f64) != Some(board_level(run).unwrap_or(0.0))
        && left.is_some_and(|l| l * 2.0 < cap)
        && gold < price_listed;
    let price = if mercy { gold } else { price_listed };
    if id == "miss" && left.is_none_or(|l| l >= cap) {
        return Ok(None);
    }
    if gold < price {
        return Ok(None);
    }
    let mut next = run.clone();
    next.set("gold", json!(gold - price));
    let mut purchases = run.get("storePurchases").and_then(Value::as_object).cloned().unwrap_or_else(Map::new);
    purchases.insert(id.into(), json!(purchase_count(run, id) + 1.0));
    next.set("storePurchases", Value::Object(purchases));
    match id {
        "miss" => {
            let bank = read_miss_bank(run).unwrap_or_default();
            next.set("missBank", miss_bank_value(&grant_misses(&bank, board_level(run).unwrap_or(1.0), 1.0, cap)));
            if mercy {
                next.set("storeMercyFloor", json!(board_level(run).unwrap_or(0.0)));
            }
        }
        "peek" => next.set("peekCharges", json!(nni_value(run.get("peekCharges")) + 1.0)),
        "bomb" => next.set("bombCharges", json!(nni_value(run.get("bombCharges")) + 1.0)),
        "sweep" => next.set("sweepCharges", json!(nni_value(run.get("sweepCharges")) + 1.0)),
        "inscribe" => next.set("inscribeCharges", json!(nni_value(run.get("inscribeCharges")) + 1.0)),
        _ => unreachable!(),
    }
    Ok(Some(next))
}
