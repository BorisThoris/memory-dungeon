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

const GOLD_FLOOR_CLEAR_BASE: f64 = 2.0;
const GOLD_PER_TURN_UNDER_PAR: f64 = 1.0;
const GOLD_UNDER_PAR_CAP: f64 = 3.0;

/// `floorClearGold` (the clear's gold before rules 111; the floor clear asks only then, and refuses those rules).
pub fn floor_clear_gold(tier: &str, turns_under_par: f64) -> f64 {
    let by_tier = match tier {
        "clean" => 1.0,
        "sharp" => 2.0,
        "fever" => 3.0,
        _ => 0.0,
    };
    GOLD_FLOOR_CLEAR_BASE + by_tier + GOLD_UNDER_PAR_CAP.min(nni(turns_under_par)) * GOLD_PER_TURN_UNDER_PAR
}

/// The opening shelf of a stop (`openingShelf`), at the catalog's rules version only.
#[allow(clippy::too_many_arguments)]
fn opening_shelf(
    run_seed: f64,
    floor: f64,
    owned: &[String],
    rules_version: f64,
    on_streak: bool,
    set_aside: Option<&str>,
    set_aside_rank: Option<f64>,
    bans: &[String],
) -> Result<crate::stop_choice_rules::StopShelfRanked, String> {
    use crate::stop_shelf_catalog::{CATALOG_RULES, RANKED_RELIC_IDS, SHELF_CANDIDATES_OFF_STREAK, SHELF_CANDIDATES_ON_STREAK};
    if rules_version != CATALOG_RULES {
        return Err(format!("store.stock_rules.{}", crate::jsmath::num_to_string(rules_version)));
    }
    // `stopShelfCandidates`: at rules 127 `relicShelvedAt` holds for every relic at every floor.
    let candidates: Vec<String> = (if on_streak { SHELF_CANDIDATES_ON_STREAK } else { SHELF_CANDIDATES_OFF_STREAK })
        .iter()
        .filter(|id| !owned.iter().any(|o| o == *id) && !bans.iter().any(|b| b == *id))
        .map(|id| id.to_string())
        .collect();
    // `held: owned.filter(isRelicId)`.
    let held: Vec<String> = owned.iter().filter(|id| !is_supply_id(id)).cloned().collect();
    let mut rng = mulberry_for_shelf(run_seed, floor, 0.0);
    let kept: Vec<String> = set_aside.map(|s| vec![s.to_string()]).unwrap_or_default();
    let ranked: &[&str] = if crate::rarity_rank_rules::rarity_ranks(rules_version) { RANKED_RELIC_IDS } else { &[] };
    let kept_ranks: Vec<(String, f64)> = match (set_aside, set_aside_rank) {
        (Some(id), Some(rank)) if rank != 0.0 => vec![(id.to_string(), rank)],
        _ => Vec::new(),
    };
    crate::stop_choice_rules::draw_stop_shelf_ranked(&mut rng, &candidates, &held, crate::stop_choice_rules::stop_act_for_level(floor, rules_version), &kept, ranked, &kept_ranks)
}

fn is_supply_id(id: &str) -> bool {
    matches!(id, "miss" | "peek" | "shuffle" | "bomb" | "sweep" | "inscribe") || id.starts_with("focus_") || id.starts_with("prime_")
}

/// `stopShelfRng`.
fn mulberry_for_shelf(run_seed: f64, floor: f64, reroll: f64) -> impl FnMut() -> f64 {
    use crate::jsmath::num_to_string;
    crate::rng::mulberry(crate::rng::hash_string_to_seed(&format!(
        "stop-shelf:{}:{}:{}",
        num_to_string(run_seed.floor()),
        num_to_string(floor.floor()),
        num_to_string(nni(reroll))
    )))
}

/// `STOP_CHOICE_FROM` (`stop-choice-rules.ts`): from rules 113 a stop draws its shelf by rarity.
const STOP_CHOICE_FROM: f64 = 113.0;
/// `SNOWBALL_RELICS_FROM`: from rules 100 a stop draws three relics from the seed.
const SNOWBALL_RELICS_FROM: f64 = 100.0;
/// `CANDLE_RANKS_FROM`: from rules 77 the camp sells the Tallow Candle in ranks too.
const CANDLE_RANKS_FROM: f64 = 77.0;

/// `rollStoreStock`: from rules 113 (the stop choice) the supplies, then the opening shelf; from rules 58 to 99 the
/// camp's whole list (`campItemsFor`). The seeded shelves of rules 100 to 112 and the loot before rules 58 are refused.
#[allow(clippy::too_many_arguments)]
pub fn roll_store_stock(
    run_seed: f64,
    floor: f64,
    owned: &[String],
    rules_version: f64,
    on_streak: bool,
    set_aside: Option<&str>,
    set_aside_rank: Option<f64>,
    bans: &[String],
) -> Result<Vec<String>, String> {
    if rules_version < STOP_CHOICE_FROM {
        if rules_version >= SNOWBALL_RELICS_FROM || rules_version < CAMP_RULES_VERSION {
            return Err(format!("store.stock_rules.{}", crate::jsmath::num_to_string(rules_version)));
        }
        let mut camp: Vec<String> = vec!["long_look".into(), "deep_pockets".into(), "gilded_chain".into()];
        if rules_version >= CANDLE_RANKS_FROM {
            camp.push("tallow_candle".into());
        }
        camp.extend(["miss".to_string(), "peek".to_string(), "bomb".to_string()]);
        return Ok(camp);
    }
    let mut stock: Vec<String> = vec!["miss".into(), "peek".into(), "bomb".into()];
    if rules_version >= TRAIT_CHARGES_FROM {
        stock.push("sweep".into());
        stock.push("inscribe".into());
    }
    stock.extend(opening_shelf(run_seed, floor, owned, rules_version, on_streak, set_aside, set_aside_rank, bans)?.shelf);
    Ok(stock)
}

/// `rollStopOfferRanks`: the ranks the opening shelf offers its ranked relics at.
#[allow(clippy::too_many_arguments)]
pub fn roll_stop_offer_ranks(
    run_seed: f64,
    floor: f64,
    owned: &[String],
    rules_version: f64,
    on_streak: bool,
    set_aside: Option<&str>,
    set_aside_rank: Option<f64>,
    bans: &[String],
) -> Result<Map<String, Value>, String> {
    if !crate::rarity_rank_rules::rarity_ranks(rules_version) {
        return Ok(Map::new());
    }
    let ranks = opening_shelf(run_seed, floor, owned, rules_version, on_streak, set_aside, set_aside_rank, bans)?.ranks;
    Ok(ranks.into_iter().map(|(k, v)| (k, json!(v))).collect())
}
