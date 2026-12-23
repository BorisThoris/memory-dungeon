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
    descent_act_for_level, pick_floor_schedule_entry, run_follows_floor_schedule, scheduled_floor_mutators,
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
use crate::dread_composition_rules::{dread_purchase, DREAD_COMPOSITION_FROM};
use crate::dread_rules::dread_at;

const ODD_CARD_RULES_FROM: f64 = 62.0;
const ODD_CARD_MIN_PAIRS: f64 = 6.0;
const TURNCOAT_RETIRED_FROM: f64 = 108.0;
const TURNCOAT_FROM_FLOOR: f64 = 5.0;
const HOURGLASS_FROM_FLOOR: f64 = 3.0;
const WANDERER_RULES_FROM: f64 = 70.0;
const WANDERER_MIN_PAIRS: f64 = 8.0;
const MASK_RULES_FROM: f64 = 80.0;
const MASK_MIN_PAIRS: f64 = 8.0;
const SLEEPER_RULES_FROM: f64 = 84.0;
const SLEEPER_FROM_FLOOR: f64 = 41.0;
const SLEEPER_MIN_PAIRS: f64 = 8.0;
const LEARNED_RULES_FROM: f64 = 86.0;
const LEARNED_RULES_FIRST_FLOOR: f64 = 41.0;
const LEARNED_RULE_TABLE: [&str; 3] = ["masked_suit", "wandering_suit", "sleeping_suit"];
const MATCH_RULES_FROM: f64 = 94.0;
const RULE_FLOORS_GROW_FROM: f64 = 98.0;
const MATCH_RULE_GATE_FLOORS: [f64; 2] = [4.0, 5.0];

fn pair_count(board: &Board) -> f64 {
    board.rest.get("pairCount").and_then(Value::as_f64).unwrap_or(0.0)
}

/// `plainPairKeys` (`odd-card-rules.ts`).
pub(crate) fn plain_pair_keys(board: &Board) -> Vec<String> {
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

/// `turncoatNextSuit` (`odd-card-rules.ts`): the element after `own`, in the catalogue's order, of those some other
/// standing pair holds (and `own`).
pub(crate) fn turncoat_next_suit(tiles: &[crate::state::Tile], own: &str) -> String {
    let held = |suit: &str| {
        suit == own
            || tiles.iter().any(|t| {
                t.suit() == Some(suit)
                    && t.rest.get("turncoat").map_or(true, Value::is_null)
                    && t.state != "matched"
                    && t.state != "removed"
                    && !is_singleton_utility_pair_key(&t.pair_key)
            })
    };
    let suits: Vec<&str> = TILE_SUITS.iter().copied().filter(|s| held(s)).collect();
    let at = suits.iter().position(|s| *s == own).map_or(0, |i| i + 1);
    suits[at % suits.len()].to_string()
}

/// `dealOddCards`: before rules 108 a Turncoat (always under a standing Colossus, else on half the floors from floor 5),
/// then the Hourglass.
fn deal_odd_cards(mut board: Board, run_seed: f64, rules: f64) -> Result<Board, String> {
    if rules < ODD_CARD_RULES_FROM || pair_count(&board) < ODD_CARD_MIN_PAIRS {
        return Ok(board);
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "odd-cards:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let turncoat_roll = rng();
    let hourglass_roll = rng();
    let mut suits_held: Vec<&str> = Vec::new();
    for tile in &board.tiles {
        if let Some(suit) = tile.suit() {
            if !is_singleton_utility_pair_key(&tile.pair_key) && !suits_held.contains(&suit) {
                suits_held.push(suit);
            }
        }
    }
    let colossus_stands = board.rest.get("colossus").and_then(|c| c.get("status")).and_then(Value::as_str) == Some("standing");
    if rules < TURNCOAT_RETIRED_FROM
        && content_floor(&board) >= TURNCOAT_FROM_FLOOR
        && suits_held.len() >= 2
        && (colossus_stands || turncoat_roll < 0.5)
    {
        let protected: Vec<String> = if rules >= 64.0 { crate::realm_rules::featured_recipe_pair_keys(&board) } else { Vec::new() };
        let candidates: Vec<String> = plain_pair_keys(&board).into_iter().filter(|k| !protected.contains(k)).collect();
        if !candidates.is_empty() {
            let key = candidates[pick_rng_index(&mut rng, candidates.len())].clone();
            let own = board.tiles.iter().find(|t| t.pair_key == key).and_then(|t| t.suit()).unwrap_or("").to_string();
            // The next element is read off the board without this pair, so mark it first.
            for tile in board.tiles.iter_mut().filter(|t| t.pair_key == key) {
                tile.rest.insert("turncoat".into(), json!(own));
            }
            let next = turncoat_next_suit(&board.tiles, &own);
            for tile in board.tiles.iter_mut().filter(|t| t.pair_key == key) {
                tile.rest.insert("turncoat".into(), json!(next));
                tile.rest.insert("turncoatDealt".into(), json!(own));
            }
        }
    }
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
    if run.run_rules_version < LEARNED_RULES_FROM || descent_floor_for(level, run.run_rules_version) < if crate::common::depth_has(run, "learned_early") { 25.0 } else { LEARNED_RULES_FIRST_FLOOR } {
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
    // The relics a descend reads: the bank's cap (Deep Pockets, the Miser's Purse; the Glass Crown only before
    // rules 110), the study (Long Look before rules 110), the Gambler's Purse's held lives and the pool's
    // floor-start hook, which only the Spyglass has (`relic-pool-board.ts`).
    // Before rules 110 the Glass Crown takes a life off the bank's cap (`snowballBankCapDelta`), which the cap here does not.
    if rules < 110.0 && run.has_relic("glass_crown") {
        return unsupported("relic.glass_crown.before_rework");
    }
    if run.has_relic("spyglass") {
        return unsupported("relic_pool.on_floor_start.spyglass");
    }
    // Before rules 100 the camp buys for the player on a stop floor (`automaticCampReward`, from rules 61): the next
    // floor's run carries the purchase; the board is built from the run as it was.
    let camp_run = crate::automatic_camp_rules::automatic_camp_reward(run)?;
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
            suppress_findables: false,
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
    let wanderers: f64 = if rules < WANDERER_RULES_FROM || pairs < WANDERER_MIN_PAIRS {
        0.0
    } else if cf >= 25.0 {
        3.0
    } else if cf >= 13.0 {
        2.0
    } else {
        0.0
    };
    // Depth 7 and 19 (`depth-rules.ts`): two Wanderers from floor 7, three wherever there are any.
    let depth_has = |id: &str| crate::common::depth_has(run, id);
    let wanderers: f64 = if rules < WANDERER_RULES_FROM || pairs < WANDERER_MIN_PAIRS {
        wanderers
    } else {
        let early = if depth_has("wanderers_early") && cf >= 7.0 { wanderers.max(2.0) } else { wanderers };
        if early > 0.0 && depth_has("wanderers_three") { early.max(3.0) } else { early }
    };
    let masks: f64 = if rules < MASK_RULES_FROM || pairs < MASK_MIN_PAIRS {
        0.0
    } else if cf >= 33.0 {
        3.0
    } else if cf >= 25.0 {
        2.0
    } else {
        0.0
    };
    // Depth 11 and 17: two masks from floor 13, three wherever there are any.
    let masks: f64 = if rules < MASK_RULES_FROM || pairs < MASK_MIN_PAIRS {
        masks
    } else {
        let wanted = if masks > 0.0 { masks } else if depth_has("masks_early") && cf >= 13.0 { 2.0 } else { 0.0 };
        if wanted > 0.0 && depth_has("masks_three") { wanted.max(3.0) } else { wanted }
    };
    // Depth 12: Sleepers from floor 25.
    // `sleeperCountFor`: two from floor 41, three from 51; Depth 16 makes it three wherever there are any.
    let sleepers: f64 = if rules < SLEEPER_RULES_FROM || pairs < SLEEPER_MIN_PAIRS {
        0.0
    } else {
        let wanted: f64 = if cf >= 51.0 {
            3.0
        } else if cf >= SLEEPER_FROM_FLOOR || (depth_has("sleepers_early") && cf >= 25.0) {
            2.0
        } else {
            0.0
        };
        if wanted > 0.0 && depth_has("sleepers_three") { wanted.max(3.0) } else { wanted }
    };
    // The Dread's purchase (`dread-composition-rules.ts`).
    let dread_bought = if rules >= DREAD_COMPOSITION_FROM {
        let field = |key: &str| realm_fields.iter().find(|(k, _)| *k == key).map(|(_, v)| v.clone()).or_else(|| run.get(key).cloned());
        let dread = dread_at(entered.level, nni_value(field("dreadRagingFloors").as_ref()), nni_value(field("dreadWildFloors").as_ref()));
        dread_purchase(dread, (sleepers, masks, wanderers))?
    } else {
        (0.0, 0.0, 0.0)
    };
    let odd = deal_odd_cards(entered, seed, rules)?;
    let wander_omen = gate_omen_count("wanderer", cf, pairs, &omens, wanderers, WANDERER_MIN_PAIRS);
    let odd = if wanderers > 0.0 || wander_omen > 0.0 {
        let prefer = crate::learned_rule_rules::learned_suit(&learned_rule, "wandering_suit");
        crate::wanderer_rules::deal_wanderers(odd, seed, rules, wanderers + wander_omen + dread_bought.2, prefer.as_deref())
    } else {
        odd
    };
    let mask_omen = gate_omen_count("mask", cf, pairs, &omens, masks, MASK_MIN_PAIRS);
    let odd = if masks > 0.0 || mask_omen > 0.0 {
        let prefer = crate::learned_rule_rules::learned_suit(&learned_rule, "masked_suit");
        crate::mask_rules::deal_masks(odd, seed, rules, masks + mask_omen + dread_bought.1, prefer.as_deref())
    } else {
        odd
    };
    let sleep_omen = if rules >= SLEEPER_RULES_FROM { gate_omen_count("sleeper", cf, pairs, &omens, sleepers, SLEEPER_MIN_PAIRS) } else { 0.0 };
    let odd = if sleepers > 0.0 || sleep_omen > 0.0 {
        let prefer = crate::learned_rule_rules::learned_suit(&learned_rule, "sleeping_suit");
        crate::sleeper_rules::deal_sleepers(odd, seed, rules, sleepers + sleep_omen + dread_bought.0, prefer.as_deref())
    } else {
        odd
    };
    // The Unmasking Glass drops every mask as the floor is dealt.
    let odd = if crate::common::has_evolution(run, "unmasking_glass") && odd.tiles.iter().any(|t| t.rest.get("mask").is_some_and(|v| !v.is_null())) {
        let mut unmasked = odd;
        for tile in unmasked.tiles.iter_mut() {
            tile.rest.shift_remove("mask");
        }
        unmasked
    } else {
        odd
    };
    let odd = crate::board_layers_rules::deal_layers(odd, seed, rules)?;
    let rule = match_rule_for(seed, rules, odd.level, odd.str("floorTag"), descent_length_for(rules))?;
    let recipe_kept = if rules >= crate::match_rule_rules::THREES_KEEP_RECIPES_FROM {
        crate::realm_rules::featured_recipe_element_pair_keys(&odd)
    } else {
        Vec::new()
    };
    let next_board = crate::match_rule_rules::deal_match_rule(odd, rule, seed, &recipe_kept)?;
    let mut memorize_run = camp_run.clone();
    memorize_run.active_mutators = active_mutators.clone();
    memorize_run.board = Some(next_board.clone());
    let memorize_ms = get_memorize_duration_for_run(&memorize_run, next_board.level);

    let fresh_recipe = rules >= 64.0 && matches!(featured.as_deref(), Some("amplified_reaction" | "calm_reaction"));
    let mut transition = camp_run;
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
