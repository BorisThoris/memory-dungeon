//! `run-creation-rules.ts`: `createNewRun` (and `createWildRun`). Left out: a fixed board or a named opening realm (the
//! test hall's), a puzzle id, and the options no start of the game sets (`enablePeek`, `shuffleScoreTaxActive`).

use serde_json::{json, Map, Value};

use crate::board_build_rules::{build_board, BuildBoardOptions};
use crate::board_tile_generation_rules::count_findable_pairs;
use crate::floor_curio_rules::{pick_floor_curio, seat_floor_curio};
use crate::floor_mutator_schedule::{CHAOS_MUTATORS, pick_floor_schedule_entry, run_follows_floor_schedule, scheduled_floor_mutators};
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

/// The `CreateRunOptions` the port takes.
#[derive(Clone, Debug, Default)]
pub struct CreateRunOptions {
    pub run_seed: f64,
    pub game_mode: Option<String>,
    pub echo_feedback_enabled: Option<bool>,
    pub wait_on_miss: bool,
    pub runs_finished: f64,
    /// The Depths: every rung up to this one in play.
    pub depth: f64,
    pub camp_preference: Option<String>,
    pub best_score: f64,
    /// `createWildRun`: the joker dealt, the Wild menu's run (`enableWildJoker` and `wildMenuRun`), with its chaos set.
    pub wild: bool,
    /// Mutators the first floor is dealt with instead of the schedule's. Empty on a Wild run: the chaos set.
    pub active_mutators: Vec<String>,
    /// Practice: nothing the run does counts for an achievement.
    pub practice_mode: bool,
    /// `activeContract`, as the setup or the share key words it.
    pub active_contract: Option<Value>,
    /// The rules a share key names; None: this build's own.
    pub rules_version: Option<f64>,
    /// Above 1, a Calm run's pace.
    pub resolve_delay_multiplier: Option<f64>,
    pub weaker_shuffle_mode: Option<String>,
    /// A very first run opens on ordinary pairs only.
    pub onboarding_safe_first_floor: bool,
    /// A shared table's seats. It plays the game as it is: no Depth, bans or kit.
    pub pass_and_play_seats: Option<f64>,
    /// The ban list asked for (`relicBans`), held to the rules.
    pub relic_bans: Vec<String>,
    /// The starting kit asked for (`startingKit`).
    pub starting_kit: Option<String>,
}

/// `createNewRun(bestScore, options)`.
pub fn create_new_run(o: &CreateRunOptions) -> Result<RunState, String> {
    let run_seed = o.run_seed;
    let game_mode = o.game_mode.clone().unwrap_or_else(|| "endless".into());
    let rules = o.rules_version.unwrap_or(GAME_RULES_VERSION);
    // A share key may name rules md-core does not play; the run would be refused at its first action.
    if !crate::SUPPORTED_RULES.iter().any(|known| f64::from(*known) == rules) {
        return unsupported(&format!("rules_version.{}", crate::jsmath::num_to_string(rules)));
    }
    let table = o.pass_and_play_seats.is_some();
    let depth = if table || o.depth.is_nan() { 0.0 } else { o.depth };
    let safe_first_floor = o.onboarding_safe_first_floor && game_mode == "endless";
    let mut active_mutators = o.active_mutators.clone();
    if o.wild && active_mutators.is_empty() {
        active_mutators = CHAOS_MUTATORS.map(String::from).to_vec();
    }
    let mut floor_tag = "normal".to_string();
    let mut archetype: Option<String> = None;
    let mut featured: Option<String> = None;
    let mut cycle_floor: Option<f64> = None;
    // A Wild run arrives with its chaos set chosen; any other preset set opts out of the schedule.
    if run_follows_floor_schedule(&game_mode, rules, o.wild) && !safe_first_floor && (o.wild || active_mutators.is_empty()) {
        let entry = pick_floor_schedule_entry(run_seed, rules, 1.0, &game_mode);
        active_mutators = scheduled_floor_mutators(&entry.mutators, o.wild);
        floor_tag = entry.floor_tag;
        archetype = entry.floor_archetype_id;
        featured = entry.featured_objective_id;
        cycle_floor = entry.cycle_floor;
    }
    let built = build_board(
        1.0,
        &BuildBoardOptions {
            run_seed,
            run_rules_version: rules,
            active_mutators: if safe_first_floor { &[] } else { &active_mutators },
            include_wild_tile: o.wild,
            floor_tag: &floor_tag,
            floor_archetype_id: archetype.as_deref(),
            featured_objective_id: featured.as_deref(),
            cycle_floor,
            suppress_findables: safe_first_floor,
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
    put("passAndPlay", o.pass_and_play_seats.map_or(Value::Null, crate::pass_and_play_rules::create_pass_and_play));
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
    put("achievementsEnabled", json!(!o.practice_mode && !table));
    put("debugUsed", json!(false));
    put("debugPeekActive", json!(false));
    // Depth 15: no shuffle charge to start.
    put("shuffleCharges", json!(if crate::common::depth_has_at(depth, "no_shuffle_start") { 0.0 } else { INITIAL_SHUFFLE_CHARGES }));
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
    if let Some(camp) = o.camp_preference.as_ref().filter(|camp| rules >= 64.0 && !camp.is_empty()) {
        put("campPreference", json!(camp));
    }
    if depth != 0.0 {
        put("depth", json!(depth.floor().max(0.0).min(crate::common::DEPTH_RUNGS.len() as f64)));
    }
    // An empty list is no field, so the run is the one it was.
    let bans = if table { Vec::new() } else { crate::relic_ban_rules::legal_relic_bans(&o.relic_bans, rules)? };
    if !bans.is_empty() {
        put("relicBans", json!(bans));
    }
    put("gameMode", json!(game_mode));
    put("shuffleNonce", json!(0));
    put("activeMutators", json!(active_mutators));
    put("featuredObjectiveStreak", json!(0));
    put("activeContract", o.active_contract.clone().unwrap_or(Value::Null));
    put("practiceMode", json!(o.practice_mode));
    put("dailyDateKeyUtc", Value::Null);
    put("puzzleId", Value::Null);
    put("stickyBlockIndex", Value::Null);
    put("flipHistory", json!([]));
    put("peekCharges", json!(1));
    put("bombCharges", json!(if rules >= 51.0 { 1 } else { 0 }));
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
    put("weakerShuffleMode", json!(o.weaker_shuffle_mode.as_deref().unwrap_or("full")));
    put("shuffleScoreTaxActive", json!(false));
    put("resolveDelayMultiplier", json!(o.resolve_delay_multiplier.unwrap_or(1.0)));
    if o.wait_on_miss {
        put("waitOnMiss", json!(true));
    }
    put("echoFeedbackEnabled", json!(o.echo_feedback_enabled.unwrap_or(true)));
    put("wildMenuRun", json!(o.wild));
    put("shuffleUsedThisFloor", json!(false));
    put("cursedMatchedEarlyThisFloor", json!(false));
    put("matchResolutionsThisFloor", json!(0));
    put("flashPairCharges", json!(if o.practice_mode || o.wild { 1 } else { 0 }));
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
    put("missBank", crate::miss_bank::opening_miss_bank(depth));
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
    if let Some(kit) = o.starting_kit.as_deref().filter(|_| !table && rules >= crate::starting_kit_rules::STARTING_KITS_FROM) {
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
    /// `runSeed` is required; absent fields take `createNewRun`'s defaults.
    pub fn from_json(options: &Value) -> Result<CreateRunOptions, String> {
        let num = |key: &str| options.get(key).and_then(Value::as_f64);
        let text = |key: &str| options.get(key).and_then(Value::as_str).map(str::to_string);
        let flag = |key: &str| options.get(key) == Some(&Value::Bool(true));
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
            relic_bans: crate::state::string_array(options.get("relicBans")),
            starting_kit: text("startingKit"),
            active_mutators: crate::state::string_array(options.get("activeMutators")),
            practice_mode: flag("practiceMode"),
            active_contract: options.get("activeContract").filter(|c| !c.is_null()).cloned(),
            rules_version: num("runRulesVersionOverride"),
            resolve_delay_multiplier: num("resolveDelayMultiplier"),
            weaker_shuffle_mode: text("weakerShuffleMode"),
            onboarding_safe_first_floor: flag("onboardingSafeFirstFloor"),
            pass_and_play_seats: num("passAndPlaySeats"),
        })
    }
}
