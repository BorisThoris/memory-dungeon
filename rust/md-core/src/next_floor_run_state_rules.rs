//! `next-floor-run-state-rules.ts`: `createNextFloorRunState`, the run as the next floor opens.

use serde_json::{json, Value};

use crate::board_tile_generation_rules::count_findable_pairs;
use crate::floor_curio_rules::{apply_floor_curio, pick_floor_curio};
use crate::miss_bank::{carry_miss_bank, miss_bank_value};
use crate::scoring_rules::calculate_rating;
use crate::session_stats_rules::normalize_session_stats;
use crate::state::{Board, RunState, TimerState};

pub const INITIAL_REGION_SHUFFLE_CHARGES: f64 = 1.0;
const RELIC_STREAK_FROM: f64 = 112.0;

/// `gamblersPurseHeldNextFloor` (`relic-streak-rules.ts`).
fn gamblers_purse_held_next_floor(run: &RunState) -> Value {
    let won = if run.run_rules_version >= RELIC_STREAK_FROM && run.has_relic("gamblers_purse") {
        crate::state::nni_value(run.last_level_result.as_ref().and_then(|r| r.get("gamblersPurseLives")))
    } else {
        0.0
    };
    if won > 0.0 { json!({ "gamblers_purse": won }) } else { json!({}) }
}
const RELIC_POOL_FROM: f64 = 114.0;
const TRAIT_CHARGES_FROM: f64 = 115.0;

/// `createNextFloorRunState(run, { activeMutators, board, memorizeRemainingMs })`. `onPoolFloorStart` is a no-op:
/// the caller refuses the one relic with a floor-start hook (the Spyglass).
pub fn create_next_floor_run_state(run: &RunState, active_mutators: Vec<String>, board: Board, memorize_remaining_ms: f64) -> RunState {
    let stats = normalize_session_stats(&run.stats);
    let carried_chain = stats["currentStreak"].as_f64().unwrap_or(0.0);
    let next_level = board.level;
    let miss_bank = carry_miss_bank(run, next_level);
    let mut next = run.clone();
    next.status = "memorize".into();
    next.set("meteorArmed", json!(false));
    next.active_mutators = active_mutators;
    let findables = count_findable_pairs(&board.tiles);
    next.board = Some(board);
    let sets: Vec<(&str, Value)> = vec![
        ("debugPeekActive", json!(false)),
        ("pinnedTileIds", json!([])),
    ];
    for (k, v) in sets {
        next.set(k, v);
    }
    next.sticky_block_index = None;
    next.undo_uses_this_floor = 1.0;
    next.gambit_available_this_floor = true;
    next.gambit_third_flip_used = false;
    next.peek_revealed_tile_ids = vec![];
    let chunk_pairs = run.nni("chunkPairsThisChain");
    let skip_momentum = run.nni("skipMomentumThisChain");
    let mut fields: Vec<(&str, Value)> = vec![
        ("shuffleUsedThisFloor", json!(false)),
        ("cursedMatchedEarlyThisFloor", json!(false)),
        ("matchResolutionsThisFloor", json!(0)),
        ("findablesClaimedThisFloor", json!(0)),
        ("findablesTotalThisFloor", json!(findables)),
    ];
    next.recall_focus = 0.0;
    fields.extend([
        ("recallMatchesThisFloor", json!(0)),
        ("recallMistakesThisFloor", json!(0)),
        ("recallBonusScoreThisFloor", json!(0)),
        ("forgottenTileIdsThisFloor", json!([])),
        ("floorCurioGreeted", json!(false)),
        ("chunkBreaksThisFloor", json!(0)),
        ("chunkPairsBrokenThisFloor", json!(0)),
        ("chunkScoreThisFloor", json!(0)),
        ("chunkPairsThisChain", json!(chunk_pairs)),
        ("skipMomentumThisChain", json!(skip_momentum)),
        ("feverBreaksThisFloor", json!(0)),
        ("bestChainThisFloor", json!(0)),
        ("peakChainTierThisFloor", json!("none")),
        ("chunkPairsDroppedThisFloor", json!(0)),
        ("bestRippleThisFloor", json!(0)),
        ("turnsThisFloor", json!(0)),
    ]);
    for (k, v) in fields {
        next.set(k, v);
    }
    match miss_bank {
        Some(bank) => next.set("missBank", miss_bank_value(&bank)),
        // `missBank: undefined`: the key is written but serializes as absent.
        None => {
            next.rest.shift_remove("missBank");
        }
    }
    let mut more: Vec<(&str, Value)> = vec![
        ("largestChunkScoreThisFloor", json!(0)),
        ("magpieTheftsThisFloor", json!(0)),
        ("voidSpewsThisFloor", json!(0)),
        ("restlessDriftsThisFloor", json!(0)),
        ("wardenRedealsThisFloor", json!(0)),
        ("holding", json!(false)),
        ("heldSeedIds", json!([])),
        ("holdsReleasedThisFloor", json!(0)),
        ("skittishFlinchesThisFloor", json!(0)),
        ("wandererStepsThisFloor", json!(0)),
        ("layerCardsRisenThisFloor", json!(0)),
        ("lastBossReward", Value::Null),
        ("misersVaultUsedThisFloor", json!(false)),
        ("wardenFelled", json!(false)),
        ("carveDirection", Value::Null),
        ("carvesThisFloor", json!(0)),
        ("carvesSpentThisFloor", json!(0)),
        ("masksDroppedThisFloor", json!(0)),
        ("keeperSwapsThisFloor", json!(0)),
        ("cartographerTurnsThisFloor", json!(0)),
        ("repriseTurns", json!([])),
        ("sleepingPairs", json!([])),
        ("sleepersWokenThisFloor", json!(0)),
        ("sleepersKeptDownThisFloor", json!(0)),
        ("spiralSurvived", json!(false)),
        ("spiralRingsSealedThisFloor", json!(0)),
        ("repriseUsedThisFloor", json!(false)),
        ("wardenDealsAgainThisFloor", json!(0)),
        ("elementPairsRekeyedThisFloor", json!(0)),
        ("flurryGrabsThisFloor", json!(0)),
        ("relicUsesThisFloor", json!({})),
        ("relicLivesHeldThisFloor", gamblers_purse_held_next_floor(run)),
        ("tideHeartShownThisFloor", json!(0)),
    ];
    if run.run_rules_version >= TRAIT_CHARGES_FROM {
        more.extend([("sightedTileIds", json!([])), ("sweepsThisFloor", json!(0)), ("inscriptionsThisFloor", json!(0))]);
    }
    if run.run_rules_version >= RELIC_POOL_FROM {
        more.push(("relicPoolFloorState", json!({})));
    }
    more.extend([
        ("triplesClaimedThisFloor", json!(0)),
        ("turncoatTurnsThisFloor", json!(0)),
        ("hourglassesSpentThisFloor", json!(0)),
        ("colossusHitsThisFloor", json!(0)),
        ("colossusSplitsThisFloor", json!(0)),
        ("lastColossusEvent", Value::Null),
        ("lanternLitTileIds", json!([])),
        ("lanternLightsThisFloor", json!(0)),
        ("lookingGlassTurnsThisFloor", json!(0)),
        ("heatPerkTurnsThisFloor", json!(0)),
        ("zone", Value::Null),
        ("nBackAnchorPairKey", Value::Null),
        ("nBackMatchCounter", json!(0)),
        ("anchorClaimsThisFloor", json!(0)),
        ("shiftingSpotlightNonce", json!(0)),
    ]);
    for (k, v) in more {
        next.set(k, v);
    }
    next.flash_pair_revealed_tile_ids = vec![];
    next.set("regionShuffleCharges", json!(INITIAL_REGION_SHUFFLE_CHARGES));
    next.timer_state = TimerState {
        memorize_remaining_ms: Some(memorize_remaining_ms),
        resolve_remaining_ms: None,
        debug_reveal_remaining_ms: None,
        paused_from_status: None,
        rest: Default::default(),
    };
    next.last_level_result = None;
    let mut stats = stats;
    let highest = stats["highestLevel"].as_f64().unwrap_or(1.0).max(next_level);
    stats.insert("tries".into(), json!(0));
    stats.insert("currentLevelScore".into(), json!(0));
    stats.insert("rating".into(), json!(calculate_rating(0.0)));
    stats.insert("highestLevel".into(), json!(highest));
    stats.insert("currentStreak".into(), json!(carried_chain));
    next.stats = Value::Object(stats);
    next.set("comboLinksCarried", json!(carried_chain));
    apply_floor_curio(&mut next, pick_floor_curio(run.run_seed, next_level, run.run_rules_version));
    next
}
