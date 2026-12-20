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

/// `relicRarity` at rules 127, from the generated catalog. None for a relic it does not list.
pub fn relic_rarity(id: &str) -> Option<&'static str> {
    crate::stop_shelf_catalog::RELICS.iter().find(|(r, _, _)| *r == id).map(|(_, rarity, _)| *rarity)
}

fn works_with_tags(id: &str) -> &'static [&'static str] {
    crate::stop_shelf_catalog::RELICS.iter().find(|(r, _, _)| *r == id).map(|(_, _, tags)| *tags).unwrap_or(&[])
}

/// `worksWithHeld`: whether a held relic shares a tag with this one.
pub fn works_with_held(id: &str, held: &[String]) -> bool {
    if held.iter().any(|h| h == id) {
        return false;
    }
    let tags = works_with_tags(id);
    held.iter().any(|other| works_with_tags(other).iter().any(|tag| tags.contains(tag)))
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

/// `drawStopShelfRanked` with no `avoid` (the opening shelf) and the default experiment (3 places, no unseen-first).
pub fn draw_stop_shelf_ranked(
    rng: &mut impl FnMut() -> f64,
    candidates: &[String],
    held: &[String],
    act: &str,
    kept: &[String],
    ranked: &[&str],
    kept_ranks: &[(String, f64)],
) -> Result<StopShelfRanked, String> {
    const PLACES: usize = 3;
    let rarity = |id: &str| relic_rarity(id).ok_or_else(|| format!("store.shelf_relic.{id}"));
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
    let fresh: Vec<String> = candidates.iter().filter(|id| !held.contains(id) && !shelf.contains(id)).cloned().collect();
    let mut drawn: Vec<String> = Vec::new();
    while shelf.len() + drawn.len() < PLACES {
        let pool: Vec<String> = fresh.iter().filter(|id| !drawn.contains(id)).cloned().collect();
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
        let pairs: Vec<String> = fresh.iter().filter(|id| !drawn.contains(id) && works_with_held(id, held)).cloned().collect();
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
