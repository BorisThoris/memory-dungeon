//! `next-floor-transition-rules.ts`: `advanceToNextLevel`, the descend from a cleared floor.
//!
//! The dealers that run after the board is built (fold, chill, Colossus, Wanderers, masks, Sleepers, layers, the match
//! rules other than Element pairs) are refused at the exact condition under which the TS would act; the odd cards'
//! Hourglass, the learned rule and Element pairs are ported.

use serde_json::{json, Value};

use crate::board_build_rules::{build_board, BuildBoardOptions};
use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::descent_length_rules::{content_floor, descent_floor_for, descent_length_for, last_level_for_descent_floor, level_for_descent_floor};
use crate::floor_mutator_schedule::{
    descent_act_for_floor, descent_act_for_level, pick_floor_schedule_entry, run_follows_floor_schedule, scheduled_floor_mutators,
};
use crate::jsmath::num_to_string;
use crate::next_floor_run_state_rules::create_next_floor_run_state;
use crate::realm_rules::{enter_realm_floor, next_floor_realm_door};
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::run_signature_rules::gate_omens_for;
use crate::run_signature_rules::gate_omen_count;
use crate::scoring_rules::get_memorize_duration_for_run;
use crate::state::{nni, nni_value, string_array, Board, RunState};
use crate::tile_suit_rules::TILE_SUITS;
use crate::unsupported;
use crate::dread_composition_rules::{dread_at, dread_purchase, DREAD_COMPOSITION_FROM};

const ODD_CARD_RULES_FROM: f64 = 62.0;
const ODD_CARD_MIN_PAIRS: f64 = 6.0;
const TURNCOAT_RETIRED_FROM: f64 = 108.0;
const HOURGLASS_FROM_FLOOR: f64 = 3.0;
const WANDERER_RULES_FROM: f64 = 70.0;
const WANDERER_MIN_PAIRS: f64 = 8.0;
const MASK_RULES_FROM: f64 = 80.0;
const MASK_MIN_PAIRS: f64 = 8.0;
const SLEEPER_RULES_FROM: f64 = 84.0;
const SLEEPER_FROM_FLOOR: f64 = 41.0;
const SLEEPER_MIN_PAIRS: f64 = 8.0;
const LAYERS_RULES_FROM: f64 = 72.0;
const LAYERS_APART_FROM: f64 = 74.0;
const LEARNED_RULES_FROM: f64 = 86.0;
const LEARNED_RULES_FIRST_FLOOR: f64 = 41.0;
const LEARNED_RULE_TABLE: [&str; 3] = ["masked_suit", "wandering_suit", "sleeping_suit"];
const MATCH_RULES_FROM: f64 = 94.0;
const RULE_FLOORS_GROW_FROM: f64 = 98.0;
const MATCH_RULE_GATE_FLOORS: [f64; 2] = [4.0, 5.0];
const SNOWBALL_RELICS_FROM: f64 = 100.0;

fn pair_count(board: &Board) -> f64 {
    board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(0.0)
}

/// `plainPairKeys` (`odd-card-rules.ts`).
fn plain_pair_keys(board: &Board) -> Vec<String> {
    let marked: Vec<&str> = ["cursedPairKey", "wardPairKey", "bountyPairKey"].iter().filter_map(|k| board.str(k)).collect();
    let mut halves: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(index),
            None => halves.push((tile.pair_key.clone(), vec![index])),
        }
    }
    halves
        .into_iter()
        .filter(|(key, pair)| {
            pair.len() == 2
                && !marked.contains(&key.as_str())
                && pair.iter().all(|&i| {
                    let t = &board.tiles[i];
                    t.state == "hidden"
                        && t.has("suit")
                        && !t.truthy("findableKind")
                        && !t.truthy("tileTraitKind")
                        && !t.truthy("frost")
                        && !t.truthy("fuse")
                        && !t.truthy("vined")
                        && !t.truthy("snowed")
                        && !t.has("turncoat")
                        && !t.has("hourglass")
                })
        })
        .map(|(key, _)| key)
        .collect()
}

/// `dealOddCards` from rules 108 (the Turncoat retired): the Hourglass only.
fn deal_odd_cards(mut board: Board, run_seed: f64, rules: f64) -> Result<Board, String> {
    if rules < ODD_CARD_RULES_FROM || pair_count(&board) < ODD_CARD_MIN_PAIRS {
        return Ok(board);
    }
    if rules < TURNCOAT_RETIRED_FROM {
        return unsupported("dealer.turncoat");
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "odd-cards:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let _turncoat_roll = rng();
    let hourglass_roll = rng();
    if content_floor(&board) >= HOURGLASS_FROM_FLOOR && hourglass_roll < 0.5 {
        let candidates = plain_pair_keys(&board);
        if !candidates.is_empty() {
            let key = candidates[pick_rng_index(&mut rng, candidates.len())].clone();
            let sand = 9.0_f64.min(4.0_f64.max((pair_count(&board) / 2.0).ceil() + 1.0));
            for tile in board.tiles.iter_mut().filter(|t| t.pair_key == key) {
                tile.rest.insert("hourglass".into(), json!(sand));
            }
        }
    }
    Ok(board)
}

/// `pickLearnedRule(run, level)` at Depth 0.
fn pick_learned_rule(run: &RunState, level: f64) -> Value {
    if run.run_rules_version < LEARNED_RULES_FROM || descent_floor_for(level, run.run_rules_version) < LEARNED_RULES_FIRST_FLOOR {
        return Value::Null;
    }
    let stacks = run.get("elementResonance").cloned().unwrap_or(Value::Null);
    let stack = |suit: &str| nni_value(stacks.get(suit));
    let mut best: Option<&str> = None;
    for suit in TILE_SUITS {
        if stack(suit) > best.map_or(0.0, stack) {
            best = Some(suit);
        }
    }
    let Some(suit) = best else { return Value::Null };
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "learned:{}:{}:{}",
        num_to_string(run.run_seed),
        num_to_string(run.run_rules_version),
        num_to_string(level)
    )));
    json!({ "id": LEARNED_RULE_TABLE[pick_rng_index(&mut rng, LEARNED_RULE_TABLE.len())], "suit": suit })
}

/// `matchRuleFloorsFor`.
fn match_rule_floors_for(run_seed: f64, rules: f64, level: f64) -> Vec<f64> {
    if rules < MATCH_RULES_FROM {
        return vec![];
    }
    let act = descent_act_for_level(level, rules);
    let first = level_for_descent_floor(act.first_floor, rules);
    let last = last_level_for_descent_floor(act.last_floor, rules);
    let span: Vec<f64> = if act.id == "gate" {
        MATCH_RULE_GATE_FLOORS.to_vec()
    } else {
        (0..((last - first - 1.0).max(0.0) as usize)).map(|i| first + 1.0 + i as f64).collect()
    };
    let candidates: Vec<f64> = span
        .into_iter()
        .filter(|&floor| {
            let entry = pick_floor_schedule_entry(run_seed, rules, floor, "endless");
            entry.floor_tag == "normal" && entry.floor_archetype_id.as_deref() != Some("spiral_hall")
        })
        .collect();
    if candidates.is_empty() {
        return vec![];
    }
    if rules < RULE_FLOORS_GROW_FROM {
        let mut rng = mulberry(hash_string_to_seed(&format!("matchRuleFloor:{}:{}", num_to_string(run_seed), act.id)));
        return vec![candidates[pick_rng_index(&mut rng, candidates.len())]];
    }
    let mut rng = mulberry(hash_string_to_seed(&format!("matchRuleFloors:{}:{}", num_to_string(run_seed), act.id)));
    let mut order = candidates.clone();
    let mut i = order.len();
    while i > 1 {
        i -= 1;
        let j = pick_rng_index(&mut rng, i + 1);
        order.swap(i, j);
    }
    let per_act = match act.id {
        "gate" => 1,
        "living_dungeon" => 2,
        "deep" => 3,
        _ => candidates.len(),
    };
    let mut picked: Vec<f64> = order.into_iter().take(per_act.min(candidates.len())).collect();
    picked.sort_by(|a, b| a.partial_cmp(b).expect("finite"));
    picked
}

/// `matchRuleFor(runSeed, rulesVersion, level, floorTag, descentLength)` (rules 97+ pools).
fn match_rule_for(run_seed: f64, rules: f64, level: f64, floor_tag: Option<&str>, descent_length: f64) -> Result<Option<&'static str>, String> {
    if rules < MATCH_RULES_FROM || level > descent_length || floor_tag == Some("boss") || floor_tag == Some("breather") {
        return Ok(None);
    }
    if !match_rule_floors_for(run_seed, rules, level).contains(&level) {
        return Ok(None);
    }
    if rules < 97.0 {
        return unsupported("match_rule.old_pool");
    }
    let act = descent_act_for_level(level, rules);
    let pool: &[&'static str] =
        if act.id != "gate" { &["opposites", "element_pairs", "triples", "sequences"] } else { &["opposites", "element_pairs", "triples"] };
    let mut rng = mulberry(hash_string_to_seed(&format!("matchRule:{}:{}", num_to_string(run_seed), num_to_string(level))));
    Ok(Some(pool[pick_rng_index(&mut rng, pool.len())]))
}

/// `advanceToNextLevel(run)`.
/// `preferredSuitFor(rule, id)` (`learned-rule-rules.ts`).
fn learned_suit(rule: &Value, id: &str) -> Option<String> {
    if rule.get("id").and_then(Value::as_str) == Some(id) {
        rule.get("suit").and_then(Value::as_str).map(str::to_string)
    } else {
        None
    }
}

/// `preferredDrawIndex` (`learned-rule-rules.ts`).
fn preferred_draw_index(pool: &[String], rng: &mut impl FnMut() -> f64, is_preferred: Option<&dyn Fn(&str) -> bool>) -> usize {
    if let Some(prefer) = is_preferred {
        let preferred: Vec<usize> = pool.iter().enumerate().filter(|(_, k)| prefer(k)).map(|(i, _)| i).collect();
        if !preferred.is_empty() {
            return preferred[pick_rng_index(rng, preferred.len())];
        }
    }
    pick_rng_index(rng, pool.len())
}

/// `dealWanderers` (`wanderer-rules.ts`), with `wanted` the schedule's count, the omen's and the Dread's.
fn deal_wanderers(mut board: Board, run_seed: f64, rules: f64, wanted: f64, prefer_suit: Option<&str>) -> Board {
    let mut pool: Vec<String> = plain_pair_keys(&board)
        .into_iter()
        .filter(|key| board.tiles.iter().filter(|t| &t.pair_key == key).all(|t| !t.truthy("wanderer")))
        .collect();
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "wanderers:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let suit_of = |key: &str| board.tiles.iter().find(|t| t.pair_key == key).and_then(|t| t.suit().map(str::to_string));
    let mut chosen: Vec<String> = Vec::new();
    while (chosen.len() as f64) < wanted && !pool.is_empty() {
        let index = match prefer_suit {
            Some(suit) => {
                let test = |key: &str| suit_of(key).as_deref() == Some(suit);
                preferred_draw_index(&pool, &mut rng, Some(&test))
            }
            None => preferred_draw_index(&pool, &mut rng, None),
        };
        let key = pool.remove(index);
        if !chosen.contains(&key) {
            chosen.push(key);
        }
    }
    for tile in board.tiles.iter_mut() {
        if chosen.contains(&tile.pair_key) {
            tile.rest.insert("wanderer".into(), Value::Bool(true));
        }
    }
    board
}

/// `dealMasks` (`mask-rules.ts`), with `dealt` the schedule's count, the omen's and the Dread's.
fn deal_masks(mut board: Board, run_seed: f64, rules: f64, dealt: f64, prefer_suit: Option<&str>) -> Board {
    let mut halves: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(index),
            None => halves.push((tile.pair_key.clone(), vec![index])),
        }
    }
    let mut suits: Vec<String> = Vec::new();
    for tile in &board.tiles {
        if let Some(suit) = tile.rest.get("suit").filter(|v| crate::state::js_truthy(v)).and_then(Value::as_str) {
            if !suits.iter().any(|s| s == suit) {
                suits.push(suit.to_string());
            }
        }
    }
    suits.sort();
    if suits.len() < 2 {
        return board;
    }
    let plain = |pair: &[usize]| {
        pair.len() == 2
            && pair.iter().all(|&i| {
                let t = &board.tiles[i];
                t.state == "hidden"
                    && t.has("suit")
                    && !t.has("turncoat")
                    && !t.has("mask")
                    && !t.truthy("frost")
                    && !t.truthy("fuse")
                    && !t.truthy("vined")
                    && !t.truthy("snowed")
            })
    };
    let mut pool: Vec<String> = halves.iter().filter(|(_, pair)| plain(pair)).map(|(k, _)| k.clone()).collect();
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "masks:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let first_suit = |key: &str| -> Option<String> {
        halves.iter().find(|(k, _)| k == key).and_then(|(_, pair)| board.tiles[pair[0]].suit().map(str::to_string))
    };
    let mut masks: Vec<(String, String)> = Vec::new();
    while (masks.len() as f64) < dealt && !pool.is_empty() {
        let index = match prefer_suit {
            Some(suit) => {
                let test = |key: &str| first_suit(key).as_deref() == Some(suit);
                preferred_draw_index(&pool, &mut rng, Some(&test))
            }
            None => preferred_draw_index(&pool, &mut rng, None),
        };
        let key = pool.remove(index);
        let Some((_, pair)) = halves.iter().find(|(k, _)| *k == key) else { continue };
        let card = &board.tiles[pair[pick_rng_index(&mut rng, 2)]];
        let others: Vec<&String> = suits.iter().filter(|s| Some(s.as_str()) != card.suit()).collect();
        let mask = others[pick_rng_index(&mut rng, others.len())].clone();
        match masks.iter_mut().find(|(id, _)| *id == card.id) {
            Some(entry) => entry.1 = mask,
            None => masks.push((card.id.clone(), mask)),
        }
    }
    for tile in board.tiles.iter_mut() {
        if let Some((_, mask)) = masks.iter().find(|(id, _)| *id == tile.id) {
            tile.rest.insert("mask".into(), Value::String(mask.clone()));
        }
    }
    board
}

pub fn advance_to_next_level(run: &RunState) -> Result<RunState, String> {
    let Some(cleared) = run.board.as_ref().filter(|_| run.status == "levelComplete") else {
        return Ok(run.clone());
    };
    let rules = run.run_rules_version;
    let seed = run.run_seed;
    if run.get("descentPace").and_then(Value::as_str) == Some("fast") {
        return unsupported("descent.fast_pace");
    }
    if nni_value(run.get("depth")) > 0.0 {
        return unsupported("depth.descend");
    }
    // The relics a descend reads: the bank's cap (Deep Pockets, the Miser's Purse; the Glass Crown only before
    // rules 110), the study (Long Look before rules 110), the Gambler's Purse's held lives and the pool's
    // floor-start hook, which only the Spyglass has (`relic-pool-board.ts`).
    if rules < 110.0 && !run.relics.is_empty() {
        return unsupported("relic.before_rework.descend");
    }
    if run.has_relic("spyglass") {
        return unsupported("relic_pool.on_floor_start.spyglass");
    }
    if string_array(run.get("evolutions")).iter().any(|e| e == "unmasking_glass") {
        return unsupported("relic_evolution.unmasking_glass");
    }
    if rules < SNOWBALL_RELICS_FROM {
        return unsupported("camp.automatic_reward");
    }
    let next_level = nni(cleared.level).max(1.0) + 1.0;
    let game_mode = run.get("gameMode").and_then(Value::as_str).unwrap_or("").to_string();
    let wild_menu_run = run.get("wildMenuRun") == Some(&Value::Bool(true));
    let mut active_mutators: Vec<String> = run.active_mutators.clone();
    let mut floor_tag = "normal".to_string();
    let mut archetype: Option<String> = None;
    let mut featured: Option<String> = None;
    let mut cycle_floor: Option<f64> = None;
    if run_follows_floor_schedule(&game_mode, rules, wild_menu_run) {
        let entry = pick_floor_schedule_entry(seed, rules, next_level, &game_mode);
        active_mutators = scheduled_floor_mutators(&entry.mutators, wild_menu_run);
        floor_tag = entry.floor_tag;
        archetype = entry.floor_archetype_id;
        featured = entry.featured_objective_id;
        cycle_floor = entry.cycle_floor;
    }
    let built = build_board(
        next_level,
        &BuildBoardOptions {
            run_seed: seed,
            run_rules_version: rules,
            active_mutators: &active_mutators,
            include_wild_tile: run.get("wildMatchesRemaining").and_then(Value::as_f64).is_some_and(|w| w > 0.0),
            floor_tag: &floor_tag,
            floor_archetype_id: archetype.as_deref(),
            featured_objective_id: featured.as_deref(),
            cycle_floor,
        },
    )?;
    let folded = crate::board_fold_rules::fold_board(built, seed, rules);
    let door = next_floor_realm_door(run);
    let (entered, realm_fields) = enter_realm_floor(run, folded, door.as_ref());
    let entered = crate::realm_carryover_rules::apply_realm_chill(entered, nni_value(run.get("realmChill")), seed, rules);
    let entered = crate::colossus_rules::raise_colossus(entered, seed, rules)?;
    let omens: Vec<String> = match run.get("gateOmens") {
        Some(Value::Array(_)) => string_array(run.get("gateOmens")),
        Some(v) if !v.is_null() => return unsupported("gate_omens.shape"),
        _ => gate_omens_for(seed, rules, 0.0),
    };
    let learned_rule = pick_learned_rule(run, entered.level);
    let cf = content_floor(&entered);
    let pairs = pair_count(&entered);
    let wanderers = if rules < WANDERER_RULES_FROM || pairs < WANDERER_MIN_PAIRS {
        0.0
    } else if cf >= 25.0 {
        3.0
    } else if cf >= 13.0 {
        2.0
    } else {
        0.0
    };
    let masks = if rules < MASK_RULES_FROM || pairs < MASK_MIN_PAIRS {
        0.0
    } else if cf >= 33.0 {
        3.0
    } else if cf >= 25.0 {
        2.0
    } else {
        0.0
    };
    if rules >= SLEEPER_RULES_FROM && pairs >= SLEEPER_MIN_PAIRS && cf >= SLEEPER_FROM_FLOOR {
        return unsupported("dealer.sleepers");
    }
    // The Dread's purchase (`dread-composition-rules.ts`): a floor that deals Sleepers is refused above, so their count
    // is 0 here.
    let dread_bought = if rules >= DREAD_COMPOSITION_FROM {
        let field = |key: &str| realm_fields.iter().find(|(k, _)| *k == key).map(|(_, v)| v.clone()).or_else(|| run.get(key).cloned());
        let dread = dread_at(entered.level, nni_value(field("dreadRagingFloors").as_ref()), nni_value(field("dreadWildFloors").as_ref()));
        dread_purchase(dread, (0.0, masks, wanderers))?
    } else {
        (0.0, 0.0, 0.0)
    };
    let odd = deal_odd_cards(entered, seed, rules)?;
    let wander_omen = gate_omen_count("wanderer", cf, pairs, &omens, wanderers, WANDERER_MIN_PAIRS);
    let odd = if wanderers > 0.0 || wander_omen > 0.0 {
        let prefer = learned_suit(&learned_rule, "wandering_suit");
        deal_wanderers(odd, seed, rules, wanderers + wander_omen + dread_bought.2, prefer.as_deref())
    } else {
        odd
    };
    let mask_omen = gate_omen_count("mask", cf, pairs, &omens, masks, MASK_MIN_PAIRS);
    let odd = if masks > 0.0 || mask_omen > 0.0 {
        let prefer = learned_suit(&learned_rule, "masked_suit");
        deal_masks(odd, seed, rules, masks + mask_omen + dread_bought.1, prefer.as_deref())
    } else {
        odd
    };
    if rules >= SLEEPER_RULES_FROM && gate_omen_count("sleeper", cf, pairs, &omens, 0.0, SLEEPER_MIN_PAIRS) > 0.0 {
        return unsupported("dealer.sleeper_omen");
    }
    let layered_gate = rules >= LAYERS_RULES_FROM
        && descent_act_for_floor(cf).id == "deep"
        && (odd.str("floorTag") != Some("boss") || (rules >= 82.0 && odd.str("floorArchetypeId") == Some("cartographer_hall")))
        && !odd.rest.get("fold").is_some_and(crate::state::js_truthy)
        && !(rules >= LAYERS_APART_FROM && odd.str("floorArchetypeId") == Some("restless_hall"))
        && odd.tiles.len() >= 8;
    if layered_gate {
        return unsupported("dealer.layers");
    }
    let rule = match_rule_for(seed, rules, odd.level, odd.str("floorTag"), descent_length_for(rules))?;
    let recipe_kept = if rules >= crate::match_rule_rules::THREES_KEEP_RECIPES_FROM {
        crate::realm_rules::featured_recipe_element_pair_keys(&odd)
    } else {
        Vec::new()
    };
    let next_board = crate::match_rule_rules::deal_match_rule(odd, rule, seed, &recipe_kept)?;
    let mut memorize_run = run.clone();
    memorize_run.active_mutators = active_mutators.clone();
    memorize_run.board = Some(next_board.clone());
    let memorize_ms = get_memorize_duration_for_run(&memorize_run, next_board.level);

    let fresh_recipe = rules >= 64.0 && matches!(featured.as_deref(), Some("amplified_reaction" | "calm_reaction"));
    let mut transition = run.clone();
    for (key, value) in realm_fields {
        transition.set(key, value);
    }
    transition.set("learnedRule", learned_rule);
    transition.set(
        "dreadBought",
        if dread_bought.0 + dread_bought.1 + dread_bought.2 > 0.0 {
            json!({ "sleeper": dread_bought.0, "mask": dread_bought.1, "wanderer": dread_bought.2 })
        } else {
            Value::Null
        },
    );
    if fresh_recipe {
        transition.set("elementStreak", Value::Null);
    }
    if run.get("realmChill").is_some_and(crate::state::js_truthy) {
        transition.set("realmChill", json!(0));
    }
    Ok(create_next_floor_run_state(&transition, active_mutators, next_board, memorize_ms))
}
