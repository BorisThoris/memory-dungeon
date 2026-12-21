//! `floor-clear-transition.ts`: `finalizeLevel`, the floor clear. The run when the board's last pair went: the clear's
//! score and gold, the level result, the realm's doors and carryover, the store stop's shelf every third floor, the
//! Purse's win, awakenings, the boss reward.
//!
//! Entry: `finalize_level(run, cleared_board)`, called with the run after the turn that cleared the board and that
//! run's board (`finalizeLevel(lockedRun, completionBoard)` in `board-turn-transition.ts`, and the turn wrappers'
//! `finalizeLevel(survived, survived.board)`). `Err(feature)` names what it reads that md-core does not play:
//! the Spiral (`floor.spiral_hall`), Sleepers (`sleepers`), the Warden's re-deal (`floor.warden_redeal`), Depth,
//! fusions and awakened relics (`relic.fusions`, `relic.awakened`), the test pace (`pace.fast`), the Endless's rent
//! (`endless.rent`), a stop shelf off the catalog's rules (`store.*`).

use serde_json::{json, Map, Value};

use crate::boss_reward_rules::{apply_boss_reward, offers_boss_doors};
use crate::chain_tier_rules::{chain_momentum, get_chain_tier, higher_chain_tier, run_chain_momentum_pairs};
use crate::combo_pay_rules::combo_clear_steps;
use crate::common::{check_no_depth, clear_resolve_state};
use crate::elemental_loot_rules::uses_elemental_loot;
use crate::endless_rent_rules::settle_endless_rent;
use crate::floor_clear_momentum_bonus_rules::{get_floor_clear_momentum_bonus, EXTREME_FEVER_BONUS_TAG};
use crate::floor_par::{par_turns_for_board, turns_taken_this_floor};
use crate::level_clear_rules::{calculate_floor_clear_bonus, calculate_floor_clear_score, create_floor_clear_level_result, FloorClearLevelResultInput};
use crate::rarity_rank_rules::{rarity_ranks, stop_set_aside_rank};
use crate::realm_carryover_rules::realm_carryover_at_clear;
use crate::realm_rules::{realm_clear_gold, roll_realm_doors, run_realm_id};
use crate::realm_weather_rules::{realm_attunement_level, run_realm_secondary_id, run_realm_severity};
use crate::relic_pool::{on_pool_floor_clear, record_trigger};
use crate::relic_streak_rules::gamblers_purse_win;
use crate::run_store_rules::{is_store_stop_floor, roll_stop_offer_ranks, roll_store_stock};
use crate::run_store_rules::floor_clear_gold;
use crate::scarce_gold_rules::{combo_clear_gold, scarce_gold, scarce_par_gold};
use crate::snowball_relic_rules::build_paid_gold;
use crate::scoring_rules::calculate_rating;
use crate::secondary_objective_rules::get_floor_clear_objective_result;
use crate::secondary_objectives::get_floor_clear_level_result_tags;
use crate::session_stats_rules::normalize_session_stats;
use crate::snowball_relic_rules::{awaken_grown_relics, clear_interest_for, floor_keeps_crown, interest_for, next_clean_floor_streak, on_snowball};
use crate::state::{js_truthy, nni, nni_value, string_array, Board, RunState};

const SLEEPER_RULES_FROM: f64 = 84.0;
const WARDEN_TEST_FROM: f64 = 78.0;
const STOP_CHOICE_FROM: f64 = 113.0;
const CAMP_RULES_VERSION: f64 = 58.0;
const MISERS_PURSE_GOLD_MULTIPLIER: f64 = 2.0;

fn non_empty_array(run: &RunState, key: &str) -> bool {
    run.get(key).and_then(Value::as_array).is_some_and(|a| !a.is_empty())
}

fn pair_count(board: &Board) -> Option<f64> {
    board.rest.get("pairCount").and_then(Value::as_f64)
}

/// What the clear reads that md-core does not play, before anything is computed.
fn check_supported(run: &RunState, _cleared: &Board) -> Result<(), String> {
    check_no_depth(run)?;
    if non_empty_array(run, "fusions") {
        return Err("relic.fusions".into());
    }
    if non_empty_array(run, "awakened") {
        return Err("relic.awakened".into());
    }
    if run.get("descentPace").and_then(Value::as_str) == Some("fast") {
        return Err("pace.fast".into());
    }
    if uses_elemental_loot(run) {
        return Err("elemental_loot".into());
    }
    Ok(())
}

/// `finalizeLevel(run, clearedBoard)`.
const WARDEN_DEAL_AGAIN_PAIRS: usize = 6;

/// `wardenDealsAgain`: six pairs the floor has taken come back face down with fresh faces.
fn warden_deals_again(board: &Board, seed: &str) -> Board {
    use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index, shuffle_with_rng};
    let mut rng = mulberry(hash_string_to_seed(seed));
    let mut gone_by_pair: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if (tile.state != "matched" && tile.state != "removed") || crate::tile_identity::is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match gone_by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some((_, cells)) => cells.push(index),
            None => gone_by_pair.push((tile.pair_key.clone(), vec![index])),
        }
    }
    let pairs: Vec<Vec<usize>> = gone_by_pair.into_iter().map(|(_, c)| c).filter(|c| c.len() == 2).collect();
    let cells: Vec<Vec<usize>> = shuffle_with_rng(&mut rng, &pairs).into_iter().take(WARDEN_DEAL_AGAIN_PAIRS).collect();
    if cells.is_empty() {
        return board.clone();
    }
    let faces = crate::board_layers_rules::fresh_board_faces(&board.tiles, board.level);
    let mut next = board.clone();
    let num = crate::jsmath::num_to_string;
    for (slot, pair) in cells.iter().enumerate() {
        let (symbol, label) = match faces.get(slot) {
            Some(face) => (face.symbol.clone(), face.label.clone()),
            None => (format!("W{}", slot + 1), format!("Warden {}", slot + 1)),
        };
        let pair_key = format!("{}-warden-{}-{}-{}", num(board.level), seed.encode_utf16().count(), slot, pick_rng_index(&mut rng, 1_000_000));
        let suit = crate::tile_suit_rules::TILE_SUITS[pick_rng_index(&mut rng, 4)];
        for (half, &cell) in pair.iter().enumerate() {
            let mut rest = crate::state::Rest::default();
            rest.insert("symbol".into(), json!(symbol));
            rest.insert("label".into(), json!(label));
            rest.insert("atomicVariant".into(), json!(crate::board_tile_generation_rules::atomic_variant_for_pair_key(&pair_key)));
            rest.insert("suit".into(), json!(suit));
            next.tiles[cell] = crate::state::Tile { id: format!("{}-{}", pair_key, if half == 0 { "A" } else { "B" }), pair_key: pair_key.clone(), state: "hidden".into(), rest };
        }
    }
    next.matched_pairs = (board.matched_pairs - cells.len() as f64).max(0.0);
    next
}

pub fn finalize_level(run: &RunState, cleared_board: &Board) -> Result<RunState, String> {
    if run.status == "levelComplete"
        && run.last_level_result.as_ref().and_then(|r| r.get("level")).and_then(Value::as_f64) == Some(cleared_board.level)
    {
        return Ok(run.clone());
    }
    check_supported(run, cleared_board)?;
    // The Spiral (`spiral-rules.ts`): a board emptied before par seals its live ring and is dealt inside it; the floor
    // ends only at par or with the last ring, survived.
    let spiral = crate::spiral_rules::spiral_holds(run, cleared_board);
    let survived_run;
    let run = if spiral {
        if !run.get("spiralSurvived").is_some_and(js_truthy) {
            let seed = format!(
                "spiral-clear:{}:{}:{}:{}",
                crate::jsmath::num_to_string(run.run_seed.floor()),
                crate::jsmath::num_to_string(run.run_rules_version),
                crate::jsmath::num_to_string(cleared_board.level),
                crate::jsmath::num_to_string(run.get("turnsThisFloor").and_then(Value::as_f64).unwrap_or(0.0))
            );
            let sealed = crate::spiral_rules::seal_spiral_rings(cleared_board, &seed, &crate::spiral_rules::held_seed_ids(run));
            if sealed.rings_left {
                let mut next = run.clone();
                next.status = "playing".into();
                let mut board = sealed.board.unwrap_or_else(|| cleared_board.clone());
                board.flipped_tile_ids = Vec::new();
                next.board = Some(board);
                let count = run.nni("spiralRingsSealedThisFloor");
                next.set("spiralRingsSealedThisFloor", json!(count + sealed.sealed));
                return Ok(next);
            }
        }
        let mut next = run.clone();
        crate::spiral_rules::survive_fields(&mut next);
        survived_run = next;
        &survived_run
    } else {
        run
    };
    // Sleepers (`sleeper-rules.ts`): a board cleared with a pair asleep wakes it, and the floor goes on; one with
    // nowhere to wake leaves the board clear and the floor ends.
    let woken_run;
    let run = if !spiral && run.run_rules_version >= SLEEPER_RULES_FROM && non_empty_array(run, "sleepingPairs") {
        let (woken, board) = crate::sleeper_rules::wake_all_sleepers(run, cleared_board);
        if let Some(mut board) = board {
            let mut next = woken;
            next.status = "playing".into();
            board.flipped_tile_ids = Vec::new();
            next.board = Some(board);
            return Ok(next);
        }
        woken_run = woken;
        &woken_run
    } else {
        run
    };

    // The complete Warden: behind the wild or raging door, a board cleared without the release of twelve is dealt again,
    // and the floor goes on (`warden-rules.ts`).
    let severity = run.get("realmSeverity").and_then(Value::as_str);
    if run.run_rules_version >= WARDEN_TEST_FROM
        && cleared_board.str("floorArchetypeId") == Some("warden_hall")
        && (matches!(severity, Some("wild" | "raging")) || crate::common::depth_has(run, "warden_always"))
        && !run.get("wardenFelled").is_some_and(js_truthy)
    {
        let dealt = run.nni("wardenDealsAgainThisFloor");
        let num = crate::jsmath::num_to_string;
        let seed = format!("warden-deal:{}:{}:{}:{}", num(run.run_seed.floor()), num(run.run_rules_version), num(cleared_board.level), num(dealt));
        let mut next = run.clone();
        next.status = "playing".into();
        let mut board = warden_deals_again(cleared_board, &seed);
        board.flipped_tile_ids = Vec::new();
        next.board = Some(board);
        next.set("wardenDealsAgainThisFloor", json!(dealt + 1.0));
        return Ok(next);
    }

    let mut board = cleared_board.clone();
    if spiral {
        crate::spiral_rules::wipe_footprints(&mut board);
    }
    board.flipped_tile_ids = Vec::new();
    let level = board.level;
    let pairs = pair_count(&board);
    let stats = normalize_session_stats(&run.stats);
    let stat = |key: &str| nni_value(stats.get(key));
    let tries = stat("tries");
    let current_level_score_before = stat("currentLevelScore");
    let total_score_before = stat("totalScore");
    let perfect = tries == 0.0;

    let objective = get_floor_clear_objective_result(run, &board)?;
    let mut bonus_tags = objective.bonus_tags.clone();

    // `runLadderChain({ ...run, stats })`: the normalized stats' streak.
    let ladder_chain = nni_value(stats.get("currentStreak"));
    let momentum_bonus = get_floor_clear_momentum_bonus(ladder_chain, run_chain_momentum_pairs(run), pairs);
    let par_turns = par_turns_for_board(Some(&board));
    let turns_taken = turns_taken_this_floor(run);
    let floor_bonus = calculate_floor_clear_bonus(level, momentum_bonus.tier, par_turns, turns_taken);
    let score_gained = calculate_floor_clear_score(
        current_level_score_before,
        objective.featured_objective_streak_bonus,
        &floor_bonus,
        board.str("floorTag"),
        objective.objective_bonus,
    );
    if board.str("floorTag") == Some("boss") {
        bonus_tags.push("boss_floor".into());
    }
    bonus_tags.extend(get_floor_clear_level_result_tags(run, perfect));
    let banked_before = 0f64.max(total_score_before - current_level_score_before);
    let total_score = banked_before + score_gained;
    let best_score = stat("bestScore").max(total_score);
    let rating = calculate_rating(tries);
    if momentum_bonus.tier == "fever" {
        bonus_tags.push(EXTREME_FEVER_BONUS_TAG.into());
    }
    let peak_floor = run.get("peakChainTierThisFloor").and_then(Value::as_str);
    let floor_chain_tier =
        higher_chain_tier(Some(higher_chain_tier(peak_floor, Some(momentum_bonus.tier))), Some(get_chain_tier(run.nni("bestChainThisFloor"), pairs)));
    let realm_id = run_realm_id(run);
    let severity = run_realm_severity(run);
    let gold_doubled = run.has_relic("misers_purse");
    // Rules 111 (`scarce-gold-rules.ts`): the clear pays the combo's best rung and the turns under par, nothing flat.
    let scarce = scarce_gold(run);
    let combo_steps = if scarce {
        combo_clear_steps(nni_value(run.get("bestChainThisFloor")), chain_momentum(run_ladder_chain_of(&stats), run_chain_momentum_pairs(run)), pairs)
    } else {
        0.0
    };
    let combo_base = combo_clear_gold(combo_steps);
    let clear_base = if scarce {
        combo_base + scarce_par_gold(floor_bonus.turns_under_par)
    } else {
        // The build pays (rules 101): the clear's gold through every held relic's factor.
        build_paid_gold(run, floor_clear_gold(momentum_bonus.tier, floor_bonus.turns_under_par))?
    };
    let realm_gold = realm_clear_gold(
        clear_base,
        realm_id.as_ref().map(|_| severity.as_str()),
        run_realm_secondary_id(run).is_some(),
        realm_attunement_level(run, realm_id.as_deref()),
    );
    let gold_earned = if gold_doubled { realm_gold * MISERS_PURSE_GOLD_MULTIPLIER } else { realm_gold };
    let combo_clear = if scarce && clear_base > 0.0 { ((gold_earned * combo_base) / clear_base).floor() } else { 0.0 };
    let run_gold = nni_value(run.get("gold"));
    let stop_floor = is_store_stop_floor(level);
    let interest = clear_interest_for(run, run_gold + gold_earned, stop_floor);
    let carryover = realm_id.as_deref().map(|id| realm_carryover_at_clear(run, id, turns_taken, par_turns));
    let purse_lives = gamblers_purse_win(run, momentum_bonus.tier);

    let mut level_result = create_floor_clear_level_result(FloorClearLevelResultInput {
        bonus_tags: &bonus_tags,
        featured_objective_completed: objective.featured_objective_completed,
        featured_objective_id: objective.featured_objective_id.as_deref(),
        featured_objective_streak: objective.featured_objective_streak,
        featured_objective_streak_bonus: objective.featured_objective_streak_bonus,
        floor_bonus: &floor_bonus,
        level,
        mistakes: tries,
        momentum_bonus: &momentum_bonus,
        objective_bonus_score: objective.objective_bonus,
        par_turns,
        perfect,
        play_score: current_level_score_before,
        rating,
        run,
        score_gained,
        turns_taken,
    });
    level_result.insert("goldEarned".into(), json!(gold_earned));
    if gold_doubled && gold_earned > 0.0 {
        level_result.insert("goldDoubled".into(), json!(true));
    }
    if scarce {
        level_result.insert("comboClearGold".into(), json!(combo_clear));
        level_result.insert("stopInterest".into(), json!(interest));
    }
    if purse_lives > 0.0 {
        level_result.insert("gamblersPurseLives".into(), json!(purse_lives));
    }
    if floor_chain_tier != "none" {
        level_result.insert("chainTier".into(), json!(floor_chain_tier));
    }
    if let (Some(id), Some(c)) = (&realm_id, &carryover) {
        level_result.insert("realmId".into(), json!(id));
        if let Some(attuned) = &c.attuned {
            level_result.insert("realmAttuned".into(), json!(attuned));
        }
        if c.realm_smoke > 0.0 {
            level_result.insert("realmSmoke".into(), json!(c.realm_smoke));
        }
        if c.realm_chill > 0.0 {
            level_result.insert("realmChill".into(), json!(c.realm_chill));
        }
    }

    let boss_doors = offers_boss_doors(run);
    let mut next = run.clone();
    let relative = run.get("clearedTurnsRelativeToPar").filter(|v| !v.is_null()).and_then(Value::as_f64).unwrap_or(0.0);
    next.set("clearedTurnsRelativeToPar", json!(relative + turns_taken - par_turns));
    next.status = "levelComplete".into();
    if cleared_board.str("floorArchetypeId") == Some("warden_hall") {
        next.set("wardenOutcome", json!("cleared"));
    }
    next.set("featuredObjectiveStreak", json!(objective.featured_objective_streak));
    next.board = Some(board);
    next.set("pinnedTileIds", json!([]));
    next.peek_revealed_tile_ids = Vec::new();
    next.flash_pair_revealed_tile_ids = Vec::new();
    next.sticky_block_index = None;
    let sharp_or_better = floor_chain_tier == "sharp" || floor_chain_tier == "fever";
    next.set("sharpFloorsThisRun", json!(run.nni("sharpFloorsThisRun") + if sharp_or_better { 1.0 } else { 0.0 }));
    next.set("feverFloorsThisRun", json!(run.nni("feverFloorsThisRun") + if floor_chain_tier == "fever" { 1.0 } else { 0.0 }));
    let mut next_stats = stats.clone();
    next_stats.insert("totalScore".into(), json!(total_score));
    next_stats.insert("bestScore".into(), json!(best_score));
    next_stats.insert("currentLevelScore".into(), json!(score_gained));
    next_stats.insert("rating".into(), json!(rating));
    next_stats.insert("levelsCleared".into(), json!(stat("levelsCleared") + 1.0));
    next_stats.insert("highestLevel".into(), json!(stat("highestLevel").max(level)));
    next_stats.insert("perfectClears".into(), json!(stat("perfectClears") + if perfect { 1.0 } else { 0.0 }));
    next.stats = Value::Object(next_stats);
    let peak_run = run.get("peakChainTierThisRun").and_then(Value::as_str);
    next.set("peakChainTierThisRun", json!(higher_chain_tier(peak_run, Some(floor_chain_tier))));
    let stop_interest = if stop_floor { interest_for(run)? } else { 0.0 };
    next.set("gold", json!(run_gold + gold_earned + stop_interest + interest));
    if on_snowball(run) {
        next.set("cleanFloorStreak", json!(next_clean_floor_streak(run, floor_keeps_crown(tries))));
    }
    if let (Some(id), Some(c)) = (&realm_id, carryover) {
        let camp = run.run_rules_version >= CAMP_RULES_VERSION;
        let doors = roll_realm_doors(run.run_seed, level, Some(id));
        // Depth 4 (`depth-rules.ts`): before an act boss, the calm door is wild.
        let no_calm = boss_doors && crate::common::depth_has(run, "no_calm_door");
        let offered: Vec<Value> = doors
            .iter()
            .map(|door| {
                let mut door = door.clone();
                if no_calm && door.get("severity").and_then(Value::as_str) == Some("calm") {
                    door["severity"] = json!("wild");
                }
                door
            })
            .collect();
        let realm_doors = if camp && !boss_doors { Value::Null } else { Value::Array(offered) };
        next.set("realmDoors", realm_doors);
        next.set("nextRealm", if camp && !boss_doors { doors[0].clone() } else { Value::Null });
        let mut floors = run.get("realmFloorsThisRun").and_then(Value::as_object).cloned().unwrap_or_default();
        let count = nni_value(floors.get(id)) + 1.0;
        floors.insert(id.clone(), json!(count));
        next.set("realmFloorsThisRun", Value::Object(floors));
        next.set("realmSmoke", json!(c.realm_smoke));
        next.set("realmChill", json!(c.realm_chill));
        next.set("realmAttunement", Value::Object(c.realm_attunement));
        next.set("realmLitTileIds", json!([]));
    }
    let stop_choice = run.run_rules_version >= STOP_CHOICE_FROM;
    if stop_floor {
        let owned: Vec<String> = run.relics.clone();
        let bans = string_array(run.get("relicBans"));
        let set_aside = run.get("stopSetAside").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
        let set_aside_rank = stop_set_aside_rank(run);
        let stock_set_aside = if stop_choice { set_aside.as_deref() } else { None };
        let stock = roll_store_stock(run.run_seed, level, &owned, run.run_rules_version, perfect, stock_set_aside, set_aside_rank, &bans)?;
        next.set("storeStock", json!(stock));
        if rarity_ranks(run.run_rules_version) {
            let ranks = roll_stop_offer_ranks(run.run_seed, level, &owned, run.run_rules_version, perfect, set_aside.as_deref(), set_aside_rank, &bans)?;
            next.set("stopOfferRanks", Value::Object(ranks));
        }
        if stop_choice {
            next.set("stopRerolls", json!(0));
            next.rest.shift_remove("stopSetAside");
            match set_aside.as_deref() {
                Some(id) if !run.has_relic(id) => next.set("stopReturned", json!(id)),
                _ => {
                    next.rest.shift_remove("stopReturned");
                }
            }
        }
    }
    next.timer_state = clear_resolve_state(run);
    next.last_level_result = Some(Value::Object(level_result));

    // `toldPurse`: the Purse's win, told on the board's floor.
    if purse_lives > 0.0 {
        let mut trigger = Map::new();
        trigger.insert("id".into(), json!("gamblers_purse"));
        trigger.insert("effect".into(), json!("life"));
        trigger.insert("amount".into(), json!(purse_lives));
        record_trigger(&mut next, trigger, Some(level));
    }
    let pooled = on_pool_floor_clear(run, next);
    let awake = awaken_grown_relics(pooled);
    let rewarded = apply_boss_reward(awake, level, realm_id.as_ref().map(|_| severity.as_str()))?;
    settle_endless_rent(rewarded, score_gained)
}

/// `runLadderChain({ stats })` on stats already normalized.
fn run_ladder_chain_of(stats: &Map<String, Value>) -> f64 {
    nni(nni_value(stats.get("currentStreak")))
}
