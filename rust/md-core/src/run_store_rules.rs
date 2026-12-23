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
    if rules < ELEMENTAL_LOOT_FROM {
        return OLD_SUPPLIES.iter().find(|(item, _, _)| *item == id).map(|(_, base, step)| (*base, *step));
    }
    if rules < CAMP_RULES_VERSION {
        return None;
    }
    CAMP_SUPPLIES
        .iter()
        .chain(if rules >= TRAIT_CHARGES_FROM { TRAIT_CHARGE_SUPPLIES.iter() } else { [].iter() })
        .find(|(item, _, _)| *item == id)
        .map(|(_, base, step)| (*base, *step))
}

/// What a supply's row says: its price now, and for a life what the bank holds.
pub struct SupplyRow {
    pub price: f64,
    pub mercy: bool,
    pub misses_left: Option<f64>,
    pub miss_cap: f64,
}

/// A supply's row on the run's shelf; None when the shelf does not carry it.
pub fn supply_row(run: &RunState, id: &str) -> Option<SupplyRow> {
    supply(run, id).map(|(base, step)| priced_supply(run, id, base, step))
}

fn priced_supply(run: &RunState, id: &str, base: f64, step: f64) -> SupplyRow {
    let listed = base + step * purchase_count(run, id);
    let price_scarce = if nni(run.run_rules_version) >= SCARCE_GOLD_FROM {
        (listed * SUPPLY_PRICE_SCALE * act_price_factor(run)).ceil()
    } else {
        listed
    };
    // Depth 6 (`depth-rules.ts`): a quarter more, rounded up.
    let price_listed = dearer(run, price_scarce);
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
    SupplyRow { price, mercy, misses_left: left, miss_cap: cap }
}

/// `storePrice` of a relic at the rules the camp shelf ranks its offers (116 on); None for a relic it does not sell.
pub fn listed_price(run: &RunState, id: &str) -> Option<f64> {
    let &(_, base, step) = crate::stop_choice_rules::relic_prices(run.run_rules_version)?.iter().find(|(r, _, _)| *r == id)?;
    let ranked = crate::stop_shelf_catalog::RANKED_RELIC_IDS.contains(&id) && !run.has_relic(id);
    let steps = if ranked { nni_value(run.get("stopOfferRanks").and_then(|r| r.get(id))).clamp(1.0, 3.0) - 1.0 } else { purchase_count(run, id) };
    Some(dearer(run, ((base + step * steps) * RELIC_PRICE_SCALE * act_price_factor(run)).ceil()))
}

/// `rerollPrice`: what drawing the stop's relics again costs now.
pub fn reroll_price(run: &RunState) -> f64 {
    dearer(run, ((STOP_REROLL_BASE + STOP_REROLL_STEP * run.nni("stopRerolls")) * RELIC_PRICE_SCALE * act_price_factor(run)).ceil())
}

/// `buyStoreItem(run, id)` for a supply. `Ok(None)` is the TS `null`: the store refuses and the run is unchanged.
pub fn buy_store_item(run: &RunState, id: &str) -> Result<Option<RunState>, String> {
    check_no_depth(run)?;
    // The elemental loot of rules 55 to 57 is not ported; the old shelf before it is.
    if run.run_rules_version < CAMP_RULES_VERSION && run.run_rules_version >= ELEMENTAL_LOOT_FROM {
        return Err("store.old_shelf".into());
    }
    // No trace buys a shuffle (the old shelf's) yet: refused until one does.
    if id == "shuffle" && run.run_rules_version < ELEMENTAL_LOOT_FROM {
        return Err("store.old_shelf.shuffle".into());
    }
    let Some((base, step)) = supply(run, id) else {
        // A relic (or anything else) on the camp shelf: not ported. A supply the shelf does not carry has no row.
        return if matches!(id, "shuffle") {
            Ok(None)
        } else if let Some(row) = camp_upgrade_row(run, id) {
            Ok(buy_camp_upgrade(run, id, row))
        } else {
            buy_relic(run, id)
        };
    };
    // `isStocked`: no stock list means everything on the shelf is stocked.
    let stocked = match run.get("storeStock") {
        None | Some(Value::Null) => true,
        Some(Value::Array(stock)) => stock.iter().any(|s| s.as_str() == Some(id)),
        Some(_) => true,
    };
    // Depth 2: the store sells no misses.
    if !stocked || (id == "miss" && crate::common::depth_has(run, "no_misses_sold")) {
        return Ok(None);
    }
    let gold = run_gold(run);
    let SupplyRow { price, mercy, misses_left: left, miss_cap: cap } = priced_supply(run, id, base, step);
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
        "shuffle" => next.set("shuffleCharges", json!(nni_value(run.get("shuffleCharges")) + 1.0)),
        "sweep" => next.set("sweepCharges", json!(nni_value(run.get("sweepCharges")) + 1.0)),
        "inscribe" => next.set("inscribeCharges", json!(nni_value(run.get("inscribeCharges")) + 1.0)),
        _ => unreachable!(),
    }
    Ok(Some(next))
}

const RELIC_SLOTS: usize = 4;
const RELIC_SLOTS_FROM: f64 = 76.0;

/// A camp upgrade on the shelf before rules 100 (`campItemsFor`): (base, step); the Candle from rules 77.
fn camp_upgrade_row(run: &RunState, id: &str) -> Option<(f64, f64)> {
    let rules = run.run_rules_version;
    if rules < CAMP_RULES_VERSION || rules >= SNOWBALL_RELICS_FROM {
        return None;
    }
    match id {
        "long_look" | "deep_pockets" => Some((8.0, 6.0)),
        "gilded_chain" => Some((6.0, 5.0)),
        "tallow_candle" if rules >= CANDLE_RANKS_FROM => Some((8.0, 6.0)),
        _ => None,
    }
}

/// `buyStoreItem` for a camp upgrade's rank before rules 100: None when its row is blocked (max rank, no bank for Deep
/// Pockets, no free slot for a new relic, short of gold) or not stocked.
fn buy_camp_upgrade(run: &RunState, id: &str, (base, step): (f64, f64)) -> Option<RunState> {
    let stocked = match run.get("storeStock") {
        None | Some(Value::Null) => true,
        Some(Value::Array(stock)) => stock.iter().any(|s| s.as_str() == Some(id)),
        Some(_) => true,
    };
    if !stocked {
        return None;
    }
    let price = dearer(run, base + step * purchase_count(run, id));
    let rank = crate::run_relic_rules::relic_rank(run, id);
    if rank >= 3.0 || (id == "deep_pockets" && misses_left(run).is_none()) {
        return None;
    }
    let mut held: Vec<&String> = Vec::new();
    for relic in &run.relics {
        if !held.contains(&relic) {
            held.push(relic);
        }
    }
    if !run.has_relic(id) && run.run_rules_version >= RELIC_SLOTS_FROM && held.len() >= RELIC_SLOTS {
        return None;
    }
    let gold = run_gold(run);
    if gold < price {
        return None;
    }
    let mut next = run.clone();
    next.set("gold", json!(gold - price));
    let mut purchases = run.get("storePurchases").and_then(Value::as_object).cloned().unwrap_or_else(Map::new);
    purchases.insert(id.into(), json!(purchase_count(run, id) + 1.0));
    next.set("storePurchases", Value::Object(purchases));
    if !next.has_relic(id) {
        next.relics.push(id.to_string());
    }
    if id == "deep_pockets" {
        let bank = read_miss_bank(run).unwrap_or_default();
        next.set("missBank", miss_bank_value(&grant_misses(&bank, board_level(run).unwrap_or(1.0), 1.0, 4.0 + rank + 1.0)));
    }
    Some(next)
}

/// `buyStoreItem(run, id)` for a relic on a chosen stop's shelf (rules 113 to 127): a ranked relic (rules 116) at the
/// rank its offer was drawn at; before rules 116 a held camp upgrade's next rank, sold beside it; any other at its listed
/// price. Held already, no free slot or short of gold, no sale.
fn buy_relic(run: &RunState, id: &str) -> Result<Option<RunState>, String> {
    use crate::stop_shelf_catalog::RANKED_RELIC_IDS;
    let rules = run.run_rules_version;
    let Some(prices) = crate::stop_choice_rules::relic_prices(rules) else {
        return Err(format!("store.buy_relic.rules_{}", crate::jsmath::num_to_string(rules)));
    };
    // No trace buys a relic on the old shelf (before rules 55) yet: refused until one does.
    if rules < ELEMENTAL_LOOT_FROM {
        return Err("store.old_shelf.relic".into());
    }
    let Some(&(_, base, step)) = prices.iter().find(|(r, _, _)| *r == id) else { return Ok(None) };
    let stocked = match run.get("storeStock") {
        None | Some(Value::Null) => true,
        Some(Value::Array(stock)) => stock.iter().any(|s| s.as_str() == Some(id)),
        Some(_) => true,
    };
    let ranked = crate::rarity_rank_rules::rarity_ranks(rules) && RANKED_RELIC_IDS.contains(&id);
    // Before the camp (rules 58) a relic is bought once, whole: no ranks.
    let camp = rules >= CAMP_RULES_VERSION && matches!(id, "long_look" | "deep_pockets" | "gilded_chain" | "tallow_candle");
    let held = run.has_relic(id);
    // A camp upgrade's ranks (`relicRank`), bought beside it while it is held, until rules 116 retire the ranks bought.
    let rank_buy = camp && !ranked;
    if !(stocked || (rules >= STOP_CHOICE_FROM && rank_buy && held && !crate::rarity_rank_rules::rarity_ranks(rules))) {
        return Ok(None);
    }
    // No trace buys a held camp upgrade's rank beside a chosen shelf (rules 113 to 115) yet: refused until one does.
    if rank_buy && held && rules >= STOP_CHOICE_FROM {
        return Err("store.camp_rank_beside_shelf".into());
    }
    let rank_before = crate::run_relic_rules::relic_rank(run, id);
    if rank_buy {
        if rank_before >= 3.0 || (id == "deep_pockets" && misses_left(run).is_none()) {
            return Ok(None);
        }
    } else if held {
        return Ok(None);
    }
    let offer = nni_value(run.get("stopOfferRanks").and_then(|r| r.get(id))).max(1.0).min(3.0);
    let listed = if ranked && !held { base + step * (offer - 1.0) } else { base + step * purchase_count(run, id) };
    // `scarceStorePrice`: from rules 111 a relic's price is scaled by the act.
    let scaled = if nni(rules) >= SCARCE_GOLD_FROM { (listed * RELIC_PRICE_SCALE * act_price_factor(run)).ceil() } else { listed };
    let price = dearer(run, scaled);
    let gold = run_gold(run);
    // `relicSlotsFull`: four relics at most, from rules 76.
    if (!held && rules >= RELIC_SLOTS_FROM && run.relics.len() >= RELIC_SLOTS) || gold < price {
        return Ok(None);
    }
    let mut next = run.clone();
    next.set("gold", json!(gold - price));
    let mut purchases = run.get("storePurchases").and_then(Value::as_object).cloned().unwrap_or_else(Map::new);
    purchases.insert(id.into(), json!(if ranked { offer } else { purchase_count(run, id) + 1.0 }));
    next.set("storePurchases", Value::Object(purchases));
    if !held {
        next.relics.push(id.to_string());
    }
    // Rules 113 (`stop-choice-rules.ts`): what was paid, for the sale; a relic bought is no longer set aside.
    if rules >= STOP_CHOICE_FROM {
        let mut paid = run.get("relicPaid").and_then(Value::as_object).cloned().unwrap_or_else(Map::new);
        let before = nni_value(paid.get(id));
        paid.insert(id.into(), json!(before + price));
        next.set("relicPaid", Value::Object(paid));
        if run.get("stopSetAside").and_then(Value::as_str) == Some(id) {
            next.rest.shift_remove("stopSetAside");
        }
    }
    let level = board_level(run).unwrap_or(1.0);
    if ranked && id == "deep_pockets" {
        if let Some(bank) = read_miss_bank(&next) {
            next.set("missBank", miss_bank_value(&grant_misses(&bank, level, offer, 4.0 + offer)));
        }
    } else if rank_buy && id == "deep_pockets" {
        let bank = read_miss_bank(run).unwrap_or_default();
        next.set("missBank", miss_bank_value(&grant_misses(&bank, level, 1.0, 4.0 + rank_before + 1.0)));
    } else if id == "glass_crown" {
        if let Some(bank) = read_miss_bank(&next) {
            let cap = miss_bank_cap_plain(&next);
            next.set("missBank", miss_bank_value(&grant_misses(&bank, level, 0.0, cap)));
        }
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
    use crate::stop_shelf_catalog::RANKED_RELIC_IDS;
    let Some(catalog) = crate::stop_choice_rules::shelf_catalog(rules_version) else {
        return Err(format!("store.stock_rules.{}", crate::jsmath::num_to_string(rules_version)));
    };
    // `stopShelfCandidates`: at rules 127 `relicShelvedAt` holds for every relic at every floor.
    let candidates: Vec<String> = (if on_streak { catalog.on } else { catalog.off })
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
    crate::stop_choice_rules::draw_stop_shelf_ranked(&mut rng, &candidates, &held, crate::stop_choice_rules::stop_act_for_level(floor, rules_version), &kept, &[], ranked, &kept_ranks, rules_version)
}

const STOP_REROLL_BASE: f64 = 2.0;
const STOP_REROLL_STEP: f64 = 1.0;
const RELIC_PRICE_SCALE: f64 = 9.0;

/// `rerollStopShelf`: the stop's relics drawn again for gold, the one set aside keeping its place; None when the rules or
/// the purse say no.
pub fn reroll_stop_shelf(run: &RunState) -> Result<Option<RunState>, String> {
    use crate::stop_shelf_catalog::RANKED_RELIC_IDS;
    let Some(stock) = run.get("storeStock").filter(|v| !v.is_null()).and_then(Value::as_array).cloned() else { return Ok(None) };
    if run.run_rules_version < STOP_CHOICE_FROM {
        return Ok(None);
    }
    let rules = run.run_rules_version;
    let Some(catalog) = crate::stop_choice_rules::shelf_catalog(rules) else {
        return Err(format!("store.stock_rules.{}", crate::jsmath::num_to_string(rules)));
    };
    let rerolls_made = run.nni("stopRerolls");
    let price = reroll_price(run);
    let gold = run_gold(run);
    if gold < price {
        return Ok(None);
    }
    let floor = board_level(run).unwrap_or(0.0);
    let rerolls = rerolls_made + 1.0;
    let stock: Vec<String> = stock.iter().filter_map(|v| v.as_str().map(str::to_string)).collect();
    let shown: Vec<String> = stock.iter().filter(|id| !is_supply_id(id)).cloned().collect();
    let owned: Vec<String> = run.relics.clone();
    let set_aside = run.get("stopSetAside").and_then(Value::as_str).map(str::to_string);
    let kept: Vec<String> = set_aside.filter(|id| shown.contains(id)).into_iter().collect();
    let on_streak = run.last_level_result.as_ref().and_then(|r| r.get("perfect")) == Some(&Value::Bool(true));
    let bans = crate::state::string_array(run.get("relicBans"));
    let candidates: Vec<String> = (if on_streak { catalog.on } else { catalog.off })
        .iter()
        .filter(|id| !owned.iter().any(|o| o == *id) && !bans.iter().any(|b| b == *id))
        .map(|id| id.to_string())
        .collect();
    let held: Vec<String> = owned.iter().filter(|id| !is_supply_id(id)).cloned().collect();
    let ranks_on = crate::rarity_rank_rules::rarity_ranks(rules);
    let ranked: &[&str] = if ranks_on { RANKED_RELIC_IDS } else { &[] };
    let offer_rank = |id: &str| nni_value(run.get("stopOfferRanks").and_then(|r| r.get(id))).max(1.0).min(3.0);
    let kept_ranks: Vec<(String, f64)> = kept.iter().map(|id| (id.clone(), offer_rank(id))).collect();
    let mut rng = mulberry_for_shelf(run.run_seed, floor, rerolls);
    let drawn = crate::stop_choice_rules::draw_stop_shelf_ranked(&mut rng, &candidates, &held, crate::stop_choice_rules::stop_act_for_level(floor, rules), &kept, &shown, ranked, &kept_ranks, rules)?;
    let mut next = run.clone();
    next.set("gold", json!(gold - price));
    next.set("stopRerolls", json!(rerolls));
    let mut new_stock: Vec<String> = stock.into_iter().filter(|id| is_supply_id(id)).collect();
    new_stock.extend(drawn.shelf);
    next.set("storeStock", json!(new_stock));
    if ranks_on {
        let ranks: Map<String, Value> = drawn.ranks.into_iter().map(|(k, v)| (k, json!(v))).collect();
        next.set("stopOfferRanks", Value::Object(ranks));
    }
    Ok(Some(next))
}

/// Depth 6 (`depth-rules.ts`): the store's prices a quarter more, rounded up.
fn dearer(run: &RunState, price: f64) -> f64 {
    if crate::common::depth_has(run, "dearer_store") { (price * 1.25).ceil() } else { price }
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

/// `rollStoreStock`: from rules 113 (the stop choice) the supplies, then the opening shelf; rules 100 to 112 the seeded
/// shelf; rules 58 to 99 the camp's whole list (`campItemsFor`); before rules 55 the old shelf. The elemental loot of
/// rules 55 to 57 is refused.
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
        if rules_version >= SNOWBALL_RELICS_FROM {
            return seeded_shelf(run_seed, floor, owned, rules_version, on_streak);
        }
        if rules_version < ELEMENTAL_LOOT_FROM {
            return Ok(old_shelf(run_seed, floor, owned));
        }
        if rules_version < CAMP_RULES_VERSION {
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

/// `rollStoreStock` on rules 100 to 112: misses, peeks and a bomb, and three relics shuffled from the seed out of the camp's
/// relics and the relics that grow (decide, gamble) not yet held; from rules 110 to 111 the Frenzy Dial waits out the Gate.
fn seeded_shelf(run_seed: f64, floor: f64, owned: &[String], rules: f64, on_streak: bool) -> Result<Vec<String>, String> {
    let Some(&(_, camp, off, on, _)) = crate::stop_shelf_catalog::SEEDED_SHELVES.iter().find(|(r, ..)| *r == rules) else {
        return Err(format!("store.stock_rules.{}", crate::jsmath::num_to_string(rules)));
    };
    let num = crate::jsmath::num_to_string;
    let mut rng = crate::rng::mulberry(crate::rng::hash_string_to_seed(&format!("store-choice:{}:{}", num(run_seed.floor()), num(floor.floor()))));
    // `relicShelvedAt`: rules 110 and 111 keep the Dial off a stop whose next floor is still the Gate.
    let shelved = |id: &str| {
        id != "frenzy_dial" || !(110.0..112.0).contains(&rules) || descent_act_for_level(nni(floor) + 1.0, rules).id != "gate"
    };
    let relics: Vec<String> = camp
        .iter()
        .copied()
        .chain((if on_streak { on } else { off }).iter().copied().filter(|id| !owned.iter().any(|o| o == id)))
        .filter(|id| shelved(id))
        .map(String::from)
        .collect();
    let mut stock: Vec<String> = vec!["miss".into(), "peek".into(), "bomb".into()];
    stock.extend(crate::rng::shuffle_with_rng(&mut rng, &relics).into_iter().take(3));
    Ok(stock)
}

/// The hall's `buy-shelf-relic` step: of the relic rows `storeOffer` can sell (in its order, which the catalog's price
/// list keeps), the first that grows, else the first.
pub fn buy_shelf_relic(run: &RunState) -> Result<Option<RunState>, String> {
    const GROWS: [&str; 8] = ["cinder_heart", "tide_heart", "moss_heart", "bone_heart", "minted_halo", "frenzy_dial", "glass_crown", "interest_coin"];
    let Some(prices) = crate::stop_choice_rules::relic_prices(run.run_rules_version) else {
        return Err(format!("store.buy_relic.rules_{}", crate::jsmath::num_to_string(run.run_rules_version)));
    };
    let mut first: Option<RunState> = None;
    for &(id, _, _) in prices {
        if let Some(bought) = buy_store_item(run, id)? {
            if GROWS.contains(&id) {
                return Ok(Some(bought));
            }
            first.get_or_insert(bought);
        }
    }
    Ok(first)
}

/// `ELEMENTAL_LOOT_RULES_VERSION`: rules 55 to 57 sell elemental loot (not ported); before it, the old shelf.
const ELEMENTAL_LOOT_FROM: f64 = 55.0;
/// `STORE_ITEMS`' supplies: (id, base price, step).
const OLD_SUPPLIES: [(&str, f64, f64); 4] = [("miss", 4.0, 2.0), ("peek", 3.0, 1.0), ("shuffle", 3.0, 1.0), ("bomb", 4.0, 2.0)];
/// `STORE_ITEMS`' relics (`RELICS` but the curios), at their one price.
const OLD_RELICS: [(&str, f64, f64); 4] = [("deep_pockets", 9.0, 0.0), ("gilded_chain", 8.0, 0.0), ("long_look", 10.0, 0.0), ("tallow_candle", 8.0, 0.0)];

/// The relics a shelf sells before rules 100 that `buy_relic` prices: the old shelf's (before rules 55).
pub(crate) fn old_relic_prices(rules: f64) -> Option<&'static [(&'static str, f64, f64)]> {
    (rules < ELEMENTAL_LOOT_FROM).then_some(&OLD_RELICS[..])
}

/// `rollStoreStock` before rules 55: a miss always; a peek, a shuffle and a bomb each two times in three from the seed
/// (the bomb always by the first stop); and two relics not held, in the list's order.
fn old_shelf(run_seed: f64, floor: f64, owned: &[String]) -> Vec<String> {
    let num = crate::jsmath::num_to_string;
    let mut rng = crate::rng::mulberry(crate::rng::hash_string_to_seed(&format!("store-stock:{}:{}", num(run_seed.floor()), num(floor.floor()))));
    let mut stock: Vec<String> = vec!["miss".into()];
    for id in ["peek", "shuffle", "bomb"] {
        if (id == "bomb" && floor <= 3.0) || rng() < 0.67 {
            stock.push(id.into());
        }
    }
    let relics: Vec<&str> = OLD_RELICS.iter().map(|(id, _, _)| *id).filter(|id| !owned.iter().any(|o| o == id)).collect();
    let mut picked: Vec<&str> = crate::rng::shuffle_with_rng(&mut rng, &relics).into_iter().take(2).collect();
    picked.sort_by_key(|id| relics.iter().position(|r| r == id));
    stock.extend(picked.into_iter().map(String::from));
    stock
}
