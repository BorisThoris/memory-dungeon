//! `stop-choice-rules.ts` and `run-store-rules.ts`'s `setAsideRelic`: keeping one shelf relic through a reroll.

use serde_json::{json, Value};

use crate::state::RunState;

const STOP_CHOICE_FROM: f64 = 113.0;

/// What the store sells that is not a relic (`isRelicId` is false for these and true for every relic on a shelf).
fn is_supply(id: &str) -> bool {
    matches!(id, "miss" | "peek" | "shuffle" | "bomb" | "sweep" | "inscribe") || id.starts_with("focus_") || id.starts_with("prime_")
}

/// `setAsideRelic(run, id)`. `None` is the TS `null`: nothing changes.
pub fn set_aside_relic(run: &RunState, id: &str) -> Option<RunState> {
    let on_shelf = run
        .get("storeStock")
        .and_then(Value::as_array)
        .is_some_and(|stock| stock.iter().any(|s| s.as_str() == Some(id)) && !is_supply(id));
    if run.run_rules_version < STOP_CHOICE_FROM || !on_shelf || run.has_relic(id) || id == "gamblers_purse" {
        return None;
    }
    let mut next = run.clone();
    if run.get("stopSetAside").and_then(Value::as_str) == Some(id) {
        next.rest.shift_remove("stopSetAside");
    } else {
        next.set("stopSetAside", json!(id));
    }
    Some(next)
}

/// The stop shelf's tables at a rules version (113 to 127), from the generated catalog: the candidates off and on a
/// streak and every shelf relic's listed price and step. None for rules the catalog does not hold.
pub struct ShelfCatalog {
    pub off: &'static [&'static str],
    pub on: &'static [&'static str],
    pub prices: &'static [(&'static str, f64, f64)],
}

pub fn shelf_catalog(rules: f64) -> Option<ShelfCatalog> {
    use crate::stop_shelf_catalog as cat;
    if rules == cat::CATALOG_RULES {
        return Some(ShelfCatalog { off: cat::SHELF_CANDIDATES_OFF_STREAK, on: cat::SHELF_CANDIDATES_ON_STREAK, prices: cat::RELIC_PRICES });
    }
    cat::OLDER_CATALOGS.iter().find(|(r, ..)| *r == rules).map(|(_, off, on, _, prices)| ShelfCatalog { off, on, prices })
}

/// Every shelf relic's (id, listed price, step) at a rules version from 100 to 127, or before 55; None between.
pub fn relic_prices(rules: f64) -> Option<&'static [(&'static str, f64, f64)]> {
    if let Some(catalog) = shelf_catalog(rules) {
        return Some(catalog.prices);
    }
    crate::stop_shelf_catalog::SEEDED_SHELVES.iter().find(|(r, ..)| *r == rules).map(|(.., prices)| *prices).or_else(|| crate::run_store_rules::old_relic_prices(rules))
}

/// `relicRarity` on the run's rules, from the generated catalog. None for a relic or rules it does not list.
pub fn relic_rarity(id: &str, rules: f64) -> Option<&'static str> {
    use crate::stop_shelf_catalog as cat;
    if rules == cat::CATALOG_RULES {
        return cat::RELICS.iter().find(|(r, _, _)| *r == id).map(|(_, rarity, _)| *rarity);
    }
    cat::OLDER_CATALOGS.iter().find(|(r, ..)| *r == rules).and_then(|(_, _, _, rarities, _)| rarities.iter().find(|(r, _)| *r == id).map(|(_, rarity)| *rarity))
}

fn works_with_tags(id: &str) -> &'static [&'static str] {
    crate::stop_shelf_catalog::RELICS.iter().find(|(r, _, _)| *r == id).map(|(_, _, tags)| *tags).unwrap_or(&[])
}

/// `worksWithHeld`: the first held relic that shares a tag with this one; None for a relic already held.
pub fn works_with_which(id: &str, held: &[String]) -> Option<String> {
    if held.iter().any(|h| h == id) {
        return None;
    }
    let tags = works_with_tags(id);
    held.iter().find(|other| works_with_tags(other).iter().any(|tag| tags.contains(tag))).cloned()
}

pub fn works_with_held(id: &str, held: &[String]) -> bool {
    works_with_which(id, held).is_some()
}

/// `stopActForLevel`.
pub fn stop_act_for_level(level: f64, rules_version: f64) -> &'static str {
    let floor = 1f64.max(crate::state::nni(level));
    if floor > crate::descent_length_rules::descent_length_for(rules_version) {
        "endless"
    } else {
        crate::floor_mutator_schedule::descent_act_for_level(floor, rules_version).id
    }
}

const RELIC_RARITIES: [&str; 3] = ["common", "uncommon", "rare"];

/// `rollRarity`.
fn roll_rarity(rng: &mut impl FnMut() -> f64, act: &str) -> Result<&'static str, String> {
    let (_, c, u, r) = *crate::stop_shelf_catalog::RARITY_WEIGHTS_BY_ACT.iter().find(|(a, ..)| *a == act).ok_or("store.shelf_act")?;
    let weights = [c, u, r];
    let total: f64 = weights.iter().sum();
    let mut roll = crate::rng::pick_rng_index(rng, total as usize) as f64;
    for (i, rarity) in RELIC_RARITIES.iter().enumerate() {
        if roll < weights[i] {
            return Ok(rarity);
        }
        roll -= weights[i];
    }
    Ok("common")
}

/// `FALLBACK`.
fn fallback(wanted: &str) -> [&'static str; 3] {
    match wanted {
        "uncommon" => ["uncommon", "common", "rare"],
        "rare" => ["rare", "uncommon", "common"],
        _ => ["common", "uncommon", "rare"],
    }
}

pub struct StopShelfRanked {
    pub shelf: Vec<String>,
    /// The ranks, in the order the TS object gains them (a delete then re-add moves a key to the end).
    pub ranks: Vec<(String, f64)>,
}

/// `drawStopShelfRanked` with the default experiment (3 places, no unseen-first). `avoid`: the shelf just shown (a reroll),
/// drawn from only when the rest of the pool runs out.
pub fn draw_stop_shelf_ranked(
    rng: &mut impl FnMut() -> f64,
    candidates: &[String],
    held: &[String],
    act: &str,
    kept: &[String],
    avoid: &[String],
    ranked: &[&str],
    kept_ranks: &[(String, f64)],
    rules: f64,
) -> Result<StopShelfRanked, String> {
    const PLACES: usize = 3;
    let rarity = |id: &str| relic_rarity(id, rules).ok_or_else(|| format!("store.shelf_relic.{id}"));
    let is_ranked = |id: &str| ranked.contains(&id);
    let mut ranks: Vec<(String, f64)> = Vec::new();
    let set_rank = |ranks: &mut Vec<(String, f64)>, id: &str, rank: f64| match ranks.iter_mut().find(|(k, _)| k == id) {
        Some(slot) => slot.1 = rank,
        None => ranks.push((id.to_string(), rank)),
    };
    let shelf: Vec<String> = kept.iter().filter(|id| !held.contains(id)).take(PLACES).cloned().collect();
    for id in &shelf {
        if is_ranked(id) {
            let rank = kept_ranks.iter().find(|(k, _)| k == id).map(|(_, r)| *r).unwrap_or(1.0);
            set_rank(&mut ranks, id, rank);
        }
    }
    let fresh: Vec<String> = candidates.iter().filter(|id| !held.contains(id) && !shelf.contains(id) && !avoid.contains(id)).cloned().collect();
    let stale: Vec<String> = candidates.iter().filter(|id| !held.contains(id) && !shelf.contains(id) && avoid.contains(id)).cloned().collect();
    let mut drawn: Vec<String> = Vec::new();
    while shelf.len() + drawn.len() < PLACES {
        let left: Vec<String> = fresh.iter().filter(|id| !drawn.contains(id)).cloned().collect();
        let pool: Vec<String> = if left.is_empty() { stale.iter().filter(|id| !drawn.contains(id)).cloned().collect() } else { left };
        if pool.is_empty() {
            break;
        }
        let wanted = roll_rarity(rng, act)?;
        let mut chosen = None;
        for candidate in fallback(wanted) {
            let mut any = false;
            for id in &pool {
                if is_ranked(id) || rarity(id)? == candidate {
                    any = true;
                    break;
                }
            }
            if any {
                chosen = Some(candidate);
                break;
            }
        }
        let bucket = chosen.ok_or("store.shelf_bucket")?;
        let mut home = Vec::new();
        let mut away = Vec::new();
        for id in &pool {
            let r = rarity(id)?;
            if r == bucket {
                home.push(id.clone());
            } else if is_ranked(id) {
                away.push(id.clone());
            }
        }
        let pick = crate::rng::pick_rng_index(rng, home.len() + if away.is_empty() { 0 } else { 1 });
        let id = if pick < home.len() { home[pick].clone() } else { away[crate::rng::pick_rng_index(rng, away.len())].clone() };
        if is_ranked(&id) {
            set_rank(&mut ranks, &id, rank_of(bucket));
        }
        drawn.push(id);
    }
    if !held.is_empty() && !drawn.is_empty() && !shelf.iter().chain(drawn.iter()).any(|id| works_with_held(id, held)) {
        let pairs: Vec<String> = fresh.iter().chain(stale.iter()).filter(|id| !drawn.contains(id) && works_with_held(id, held)).cloned().collect();
        if !pairs.is_empty() {
            let last = drawn.len() - 1;
            let replaced = drawn[last].clone();
            let swapped = pairs[crate::rng::pick_rng_index(rng, pairs.len())].clone();
            drawn[last] = swapped.clone();
            let place_rank = match ranks.iter().find(|(k, _)| *k == replaced) {
                Some((_, r)) => *r,
                None => rank_of(rarity(&replaced)?),
            };
            ranks.retain(|(k, _)| *k != replaced);
            if is_ranked(&swapped) {
                set_rank(&mut ranks, &swapped, place_rank);
            }
        }
    }
    let mut full = shelf;
    full.extend(drawn);
    Ok(StopShelfRanked { shelf: full, ranks })
}

fn rank_of(rarity: &str) -> f64 {
    crate::rarity_rank_rules::rank_of_rarity(rarity)
}

/// The hall's `set-aside` step: the first relic on the shelf (`stopShelfRelics`) that can be set aside and is not held.
pub fn hall_set_aside(run: &RunState) -> Option<RunState> {
    let stock = run.get("storeStock").and_then(Value::as_array)?;
    let id = stock.iter().filter_map(Value::as_str).find(|id| !is_supply(id) && *id != "gamblers_purse" && !run.has_relic(id))?;
    set_aside_relic(run, id)
}
