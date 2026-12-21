//! `run-creation-rules.ts`: `createNewRun` (and `createWildRun`), for the options the soak's players start with: a
//! Wild run, a ban list, a starting kit, waiting on a miss. No fixed board, pass-and-play, practice or Depth.

use serde_json::{json, Map, Value};

use crate::board_build_rules::{build_board, BuildBoardOptions};
use crate::board_tile_generation_rules::count_findable_pairs;
use crate::floor_curio_rules::{pick_floor_curio, seat_floor_curio};
use crate::floor_mutator_schedule::{pick_floor_schedule_entry, run_follows_floor_schedule, scheduled_floor_mutators};
use crate::realm_rules::{enter_realm_floor_with, opening_realm_door};
use crate::run_signature_rules::{gate_omens_for, OMEN_DISCOVERY_FROM};
use crate::scoring_rules::get_memorize_duration_for_run;
use crate::state::{RunState, TimerState};
use crate::unsupported;

pub const GAME_RULES_VERSION: f64 = 127.0;
const INITIAL_SHUFFLE_CHARGES: f64 = 1.0;
const INITIAL_RECALL_FOCUS: f64 = 1.0;
const INITIAL_REGION_SHUFFLE_CHARGES: f64 = 1.0;
const TRAIT_CHARGES_FROM: f64 = 115.0;

/// The `CreateRunOptions` the port takes; the fields left out are refused by their absence.
#[derive(Clone, Debug, Default)]
pub struct CreateRunOptions {
    pub run_seed: f64,
    pub game_mode: Option<String>,
    pub echo_feedback_enabled: Option<bool>,
    pub wait_on_miss: bool,
    pub runs_finished: f64,
    pub depth: f64,
    pub camp_preference: Option<String>,
    pub best_score: f64,
    /// `createWildRun`: the joker dealt, the Wild menu's run (its chaos set is the floor schedule's, from rules 65).
    pub wild: bool,
    /// The ban list asked for (`relicBans`), held to the rules.
    pub relic_bans: Vec<String>,
    /// The starting kit asked for (`startingKit`).
    pub starting_kit: Option<String>,
}

/// `createNewRun(bestScore, options)`.
pub fn create_new_run(o: &CreateRunOptions) -> Result<RunState, String> {
    let run_seed = o.run_seed;
    let game_mode = o.game_mode.clone().unwrap_or_else(|| "endless".into());
    let rules = GAME_RULES_VERSION;
    if o.depth != 0.0 {
        return unsupported("depth.create");
    }
    let mut active_mutators: Vec<String> = vec![];
    let mut floor_tag = "normal".to_string();
    let mut archetype: Option<String> = None;
    let mut featured: Option<String> = None;
    let mut cycle_floor: Option<f64> = None;
    if game_mode == "endless" && run_follows_floor_schedule(&game_mode, rules, o.wild) {
        let entry = pick_floor_schedule_entry(run_seed, rules, 1.0, &game_mode);
        active_mutators = scheduled_floor_mutators(&entry.mutators, o.wild);
        floor_tag = entry.floor_tag;
        archetype = entry.floor_archetype_id;
        featured = entry.featured_objective_id;
        cycle_floor = entry.cycle_floor;
    }
    if o.wild && !run_follows_floor_schedule(&game_mode, rules, true) {
        return unsupported("create.wild_chaos_set");
    }
    let built = build_board(
        1.0,
        &BuildBoardOptions {
            run_seed,
            run_rules_version: rules,
            active_mutators: &active_mutators,
            include_wild_tile: o.wild,
            floor_tag: &floor_tag,
            floor_archetype_id: archetype.as_deref(),
            featured_objective_id: featured.as_deref(),
            cycle_floor,
        },
    )?;
    let door = opening_realm_door(run_seed);
    let (board, realm_fields) = enter_realm_floor_with(run_seed, rules, None, 0.0, 0.0, built, Some(&door));
    let findables = count_findable_pairs(&board.tiles);

    let trait_counts = json!({ "echo": 0, "heavy": 0, "conduit": 0, "stasis": 0 });
    let mut m = Map::new();
    let mut put = |k: &str, v: Value| {
        m.insert(k.to_string(), v);
    };
    put("status", json!("memorize"));
    put("runEndReason", Value::Null);
    put("passAndPlay", Value::Null);
    put("board", serde_json::to_value(&board).map_err(|e| format!("state.write ({e})"))?);
    put(
        "stats",
        json!({
            "totalScore": 0, "currentLevelScore": 0, "bestScore": o.best_score, "tries": 0, "rating": "S++",
            "levelsCleared": 0, "matchesFound": 0, "mismatches": 0, "highestLevel": 1, "currentStreak": 0,
            "bestStreak": 0, "perfectClears": 0, "tileTraitMatches": trait_counts, "tileTraitMismatches": trait_counts,
            "shufflesUsed": 0
        }),
    );
    put("achievementsEnabled", json!(true));
    put("debugUsed", json!(false));
    put("debugPeekActive", json!(false));
    put("shuffleCharges", json!(INITIAL_SHUFFLE_CHARGES));
    put("pinnedTileIds", json!([]));
    put("powersUsedThisRun", json!(false));
    put("timerState", json!({ "memorizeRemainingMs": null, "resolveRemainingMs": null, "debugRevealRemainingMs": null, "pausedFromStatus": null }));
    put("lastLevelResult", Value::Null);
    put("lastRunSummary", Value::Null);
    put("runSeed", json!(run_seed));
    put("runRulesVersion", json!(rules));
    if rules >= OMEN_DISCOVERY_FROM {
        put("gateOmens", json!(gate_omens_for(run_seed, rules, o.runs_finished)));
    }
    if let Some(camp) = &o.camp_preference {
        put("campPreference", json!(camp));
    }
    // An empty list is no field, so the run is the one it was.
    let bans = crate::relic_ban_rules::legal_relic_bans(&o.relic_bans, rules)?;
    if !bans.is_empty() {
        put("relicBans", json!(bans));
    }
    put("gameMode", json!(game_mode));
    put("shuffleNonce", json!(0));
    put("activeMutators", json!(active_mutators));
    put("featuredObjectiveStreak", json!(0));
    put("activeContract", Value::Null);
    put("practiceMode", json!(false));
    put("dailyDateKeyUtc", Value::Null);
    put("puzzleId", Value::Null);
    put("stickyBlockIndex", Value::Null);
    put("flipHistory", json!([]));
    put("peekCharges", json!(1));
    put("bombCharges", json!(1));
    for k in ["meteorCharges", "crucibleCharges", "stormGlassCharges", "misersPurseOffers", "stillBellCharges"] {
        put(k, json!(0));
    }
    if rules >= TRAIT_CHARGES_FROM {
        put("sweepCharges", json!(0));
        put("inscribeCharges", json!(0));
        put("sightedTileIds", json!([]));
        put("sweepsThisFloor", json!(0));
        put("inscriptionsThisFloor", json!(0));
    }
    put("meteorArmed", json!(false));
    put("peekRevealedTileIds", json!([]));
    put("undoUsesThisFloor", json!(1));
    put("gambitAvailableThisFloor", json!(true));
    put("gambitThirdFlipUsed", json!(false));
    put("wildMatchesRemaining", json!(if o.wild { 1 } else { 0 }));
    put("matchScoreMultiplier", json!(1));
    put("nBackMatchCounter", json!(0));
    put("nBackAnchorPairKey", Value::Null);
    put("anchorClaimsThisFloor", json!(0));
    put("matchedPairKeysThisRun", json!([]));
    put("weakerShuffleMode", json!("full"));
    put("shuffleScoreTaxActive", json!(false));
    put("resolveDelayMultiplier", json!(1));
    if o.wait_on_miss {
        put("waitOnMiss", json!(true));
    }
    put("echoFeedbackEnabled", json!(o.echo_feedback_enabled.unwrap_or(true)));
    put("wildMenuRun", json!(o.wild));
    put("shuffleUsedThisFloor", json!(false));
    put("cursedMatchedEarlyThisFloor", json!(false));
    put("matchResolutionsThisFloor", json!(0));
    put("flashPairCharges", json!(if o.wild { 1 } else { 0 }));
    put("flashPairRevealedTileIds", json!([]));
    put("regionShuffleCharges", json!(INITIAL_REGION_SHUFFLE_CHARGES));
    put("pinsPlacedCountThisRun", json!(0));
    put("findablesClaimedThisFloor", json!(0));
    put("findablesTotalThisFloor", json!(findables));
    put("recallFocus", json!(INITIAL_RECALL_FOCUS));
    for k in ["recallMatchesThisFloor", "recallMistakesThisFloor", "recallBonusScoreThisFloor"] {
        put(k, json!(0));
    }
    put("forgottenTileIdsThisFloor", json!([]));
    for k in [
        "chunkBreaksThisFloor", "chunkPairsBrokenThisFloor", "chunkScoreThisFloor", "chunkPairsThisChain", "skipMomentumThisChain",
        "comboLinksCarried", "feverBreaksThisFloor", "bestChainThisFloor",
    ] {
        put(k, json!(0));
    }
    put("peakChainTierThisFloor", json!("none"));
    for k in ["feverBreaksThisRun", "biggestChunkPairs", "bestChainThisRun"] {
        put(k, json!(0));
    }
    put("peakChainTierThisRun", json!("none"));
    for k in ["sharpFloorsThisRun", "feverFloorsThisRun", "chunkPairsDroppedThisFloor", "chunkDropsThisRun", "bestRippleThisFloor", "turnsThisFloor"] {
        put(k, json!(0));
    }
    put("missBank", json!([{ "floor": 1, "misses": 3 }]));
    put("gold", json!(0));
    put("storePurchases", json!({}));
    put("relics", json!([]));
    for k in [
        "largestChunkScoreThisFloor", "bestRippleThisRun", "magpieTheftsThisFloor", "voidSpewsThisFloor", "restlessDriftsThisFloor",
        "skittishFlinchesThisFloor", "wandererStepsThisFloor", "turncoatTurnsThisFloor", "hourglassesCaughtThisRun",
        "hourglassesSpentThisFloor", "colossusHitsThisFloor", "colossusSplitsThisFloor", "colossiFelledThisRun",
    ] {
        put(k, json!(0));
    }
    put("lastColossusEvent", Value::Null);
    put("lanternLitTileIds", json!([]));
    for k in ["lanternLightsThisFloor", "lookingGlassTurnsThisFloor", "heatPerkTurnsThisFloor"] {
        put(k, json!(0));
    }
    put("zone", Value::Null);
    put("zonesThisRun", json!(0));
    put("zonePairsThisRun", json!(0));
    put("lastZone", Value::Null);
    put("shiftingSpotlightNonce", json!(0));
    put("realmReactionsThisRun", json!(0));
    put("realmFloorsThisRun", json!({}));
    for (k, v) in realm_fields {
        put(k, v);
    }
    let mut run: RunState = serde_json::from_value(Value::Object(m)).map_err(|e| format!("state.read ({e})"))?;
    // The starting kit swaps the plain start's tools, misses, gold or relic; none (or one the start cannot pay for) leaves it.
    if let Some(kit) = o.starting_kit.as_deref().filter(|_| rules >= crate::starting_kit_rules::STARTING_KITS_FROM) {
        crate::starting_kit_rules::apply_starting_kit(&mut run, kit);
    }
    let memorize_ms = get_memorize_duration_for_run(&run, 1.0);
    run.timer_state = TimerState {
        memorize_remaining_ms: Some(memorize_ms),
        resolve_remaining_ms: None,
        debug_reveal_remaining_ms: None,
        paused_from_status: None,
        rest: Map::new(),
    };
    seat_floor_curio(&mut run, pick_floor_curio(run_seed, 1.0, rules));
    Ok(run)
}

impl CreateRunOptions {
    /// The options as TS names them (`CreateRunOptions` in `run-creation-rules.ts`, plus `wild` for `createWildRun`):
    /// `runSeed` (required), `gameMode`, `echoFeedbackEnabled`, `waitOnMiss`, `runsFinished`, `depth`, `campPreference`,
    /// `bestScore`, `wild`, `relicBans`, `startingKit`. Absent fields take `createNewRun`'s defaults.
    pub fn from_json(options: &Value) -> Result<CreateRunOptions, String> {
        let num = |key: &str| options.get(key).and_then(Value::as_f64);
        let text = |key: &str| options.get(key).and_then(Value::as_str).map(str::to_string);
        Ok(CreateRunOptions {
            run_seed: num("runSeed").ok_or("create.no_seed")?,
            game_mode: text("gameMode"),
            echo_feedback_enabled: options.get("echoFeedbackEnabled").and_then(Value::as_bool),
            wait_on_miss: options.get("waitOnMiss").and_then(Value::as_bool).unwrap_or(false),
            runs_finished: num("runsFinished").unwrap_or(0.0),
            depth: num("depth").unwrap_or(0.0),
            camp_preference: text("campPreference"),
            best_score: num("bestScore").unwrap_or(0.0),
            wild: options.get("wild").and_then(Value::as_bool).unwrap_or(false),
            relic_bans: options
                .get("relicBans")
                .and_then(Value::as_array)
                .map(|ids| ids.iter().filter_map(Value::as_str).map(String::from).collect())
                .unwrap_or_default(),
            starting_kit: text("startingKit"),
        })
    }
}
