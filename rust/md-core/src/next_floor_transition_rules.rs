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

const FOLD_RULES_FROM: f64 = 71.0;
const FOLD_FROM_FLOOR: f64 = 13.0;
const FOLD_CYCLE_FLOORS: [f64; 2] = [4.0, 11.0];
const COLOSSUS_RULES_FROM: f64 = 62.0;
const COLOSSUS_MIN_PAIRS: f64 = 6.0;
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

fn num(board: &Board, key: &str) -> Option<f64> {
    board.rest.get(key).and_then(Value::as_f64)
}

/// `isFoldFloor`.
fn is_fold_floor(board: &Board, rules: f64) -> bool {
    let columns = num(board, "columns").unwrap_or(0.0);
    let rows = num(board, "rows").unwrap_or(0.0);
    (rules >= 81.0 && board.str("floorArchetypeId") == Some("keeper_hall") && columns >= 4.0 && rows >= 2.0)
        || (rules >= FOLD_RULES_FROM
            && content_floor(board) >= FOLD_FROM_FLOOR
            && board.str("floorTag") != Some("boss")
            && num(board, "cycleFloor").is_some_and(|c| FOLD_CYCLE_FLOORS.contains(&c))
            && columns >= 4.0
            && rows >= 2.0)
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
    if let Some(relic) = run.relics.first() {
        return unsupported(&format!("relic.{relic}.descend"));
    }
    if !string_array(run.get("evolutions")).is_empty() {
        return unsupported("relic_evolution.descend");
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
    if is_fold_floor(&built, rules) {
        return unsupported("dealer.fold");
    }
    let door = next_floor_realm_door(run);
    let (entered, realm_fields) = enter_realm_floor(run, built, door.as_ref());
    if nni_value(run.get("realmChill")) > 0.0 {
        return unsupported("realm.chill");
    }
    if rules >= COLOSSUS_RULES_FROM && entered.str("floorTag") == Some("boss") && pair_count(&entered) >= COLOSSUS_MIN_PAIRS {
        return unsupported("dealer.colossus");
    }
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
    let odd = deal_odd_cards(entered, seed, rules)?;
    if wanderers > 0.0 {
        return unsupported("dealer.wanderers");
    }
    if gate_omen_count("wanderer", cf, pairs, &omens, wanderers, WANDERER_MIN_PAIRS) > 0.0 {
        return unsupported("dealer.wanderer_omen");
    }
    if masks > 0.0 {
        return unsupported("dealer.masks");
    }
    if gate_omen_count("mask", cf, pairs, &omens, masks, MASK_MIN_PAIRS) > 0.0 {
        return unsupported("dealer.mask_omen");
    }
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
    let mut next_board = odd;
    match match_rule_for(seed, rules, next_board.level, next_board.str("floorTag"), descent_length_for(rules))? {
        None => {}
        Some("element_pairs") => {
            next_board.rest.insert("matchRule".into(), json!("element_pairs"));
        }
        Some(other) => return unsupported(&format!("dealer.match_rule.{other}")),
    }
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
    transition.set("dreadBought", Value::Null);
    if fresh_recipe {
        transition.set("elementStreak", Value::Null);
    }
    if run.get("realmChill").is_some_and(crate::state::js_truthy) {
        transition.set("realmChill", json!(0));
    }
    Ok(create_next_floor_run_state(&transition, active_mutators, next_board, memorize_ms))
}
