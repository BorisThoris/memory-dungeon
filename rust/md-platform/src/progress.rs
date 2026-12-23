//! What a run writes into the profile (`runResolutionController.ts`, `applyResolvedRun`): after every resolved step the
//! best score, achievements, feats and the floor's chain record; when the run ends, its summary, history, encore pairs,
//! the Descent's record, kit marks, challenges, honours and the playtest's log. Compared with the TypeScript by
//! `rust/parity/progress-dual.mts`.

use md_core::chain_tier_rules::{get_chain_tier, higher_chain_tier};
use md_core::descent_length_rules::descent_floor_for;
use md_core::floor_mutator_schedule::{descent_act_for_level, DESCENT_ACTS, ENDLESS_CYCLE_FLOOR_COUNT};
use md_core::session_stats_rules::normalize_session_stats;
use md_core::state::{js_truthy, nni_value, string_array};
use md_core::RunState;
use serde_json::{json, Map, Value};

use crate::catalog::{AUTHORED_CHALLENGE_IDS, DREAD_TIER_IDS, KIT_MARK_STARTS, MAX_DEPTH, STARTING_KIT_IDS, STARTING_KIT_ORDER};
use crate::js::num;
use crate::normalize::{normalize_run_history, normalize_unknown_save_data};

/// Whose clock and session the record is stamped with.
#[derive(Clone, Copy, Debug)]
pub struct Moment<'a> {
    pub now_ms: f64,
    /// The same instant as `Date.toISOString` writes it.
    pub now_iso: &'a str,
    /// One launch of the game (`replayRecordSessionId`).
    pub session: &'a str,
    /// Seen-card marks were on at some point of the run (`runAssist.ts`).
    pub assisted: bool,
}

pub struct Recorded {
    pub save: Value,
    /// The run; at its end, with its summary.
    pub run: RunState,
    pub unlocked: Vec<&'static str>,
}

const DREAD_TIER_FROM: [f64; 8] = [0.0, 8.0, 30.0, 75.0, 160.0, 320.0, 1500.0, 7000.0];
const REPLAY_HISTORY_LIMIT: usize = 50;
const PLAYTEST_RUN_LIMIT: usize = 12;
const PLAYTEST_RELIC_LIMIT: usize = 24;
const PLAYTEST_TRIGGER_LIMIT: usize = 240;
const ENCORE_LIMIT: usize = 80;
const HISTORY_LIMIT: usize = 20;
const RELIC_SLOTS: usize = 4;
const RANKED_RELICS: [&str; 4] = ["long_look", "deep_pockets", "gilded_chain", "tallow_candle"];
const HONOR_COSMETICS: [(&str, &str); 2] = [("honor_sharp_initiate", "crest_daily_bronze"), ("honor_ascendant_5", "title_ascendant_v")];

/// The run's fields the way the TypeScript reads them.
struct Read<'a> {
    run: &'a RunState,
    stats: Map<String, Value>,
}

impl<'a> Read<'a> {
    fn new(run: &'a RunState) -> Self {
        Read { run, stats: normalize_session_stats(&run.stats) }
    }
    fn stat(&self, key: &str) -> f64 {
        nni_value(self.stats.get(key))
    }
    fn count(&self, key: &str) -> f64 {
        self.run.nni(key)
    }
    fn flag(&self, key: &str) -> bool {
        self.run.get(key) == Some(&Value::Bool(true))
    }
    fn set(&self, key: &str) -> bool {
        self.run.get(key).is_some_and(|v| !v.is_null())
    }
    fn truthy(&self, key: &str) -> bool {
        self.run.get(key).is_some_and(js_truthy)
    }
    fn text(&self, key: &str) -> Option<&'a str> {
        self.run.get(key).and_then(Value::as_str)
    }
    fn len(&self, key: &str) -> usize {
        self.run.get(key).and_then(Value::as_array).map_or(0, Vec::len)
    }
    fn hall(&self) -> Option<&'a str> {
        self.run.board.as_ref().and_then(|b| b.str("floorArchetypeId"))
    }
    fn won_floor(&self) -> bool {
        self.run.status == "levelComplete"
    }
    fn depth(&self) -> f64 {
        self.count("depth").min(MAX_DEPTH)
    }
    /// `runFelledWarden`.
    fn felled_warden(&self) -> bool {
        self.text("runEndReason") == Some("warden_cleared") || self.flag("endless") || self.text("wardenOutcome") == Some("cleared")
    }
    fn fast(&self) -> bool {
        self.text("descentPace") == Some("fast")
    }
    fn best_chain(&self) -> f64 {
        self.count("bestChainThisRun").max(self.count("bestChainThisFloor"))
    }
    /// `runStartingKit`.
    fn kit(&self) -> Option<&'a str> {
        self.text("startingKit").filter(|id| STARTING_KIT_IDS.contains(id))
    }
    fn contract(&self, key: &str) -> Option<&'a Value> {
        self.run.get("activeContract").and_then(|c| c.get(key)).filter(|v| !v.is_null())
    }
}

fn at<'a>(value: &'a Value, path: &[&str]) -> Option<&'a Value> {
    path.iter().try_fold(value, |v, key| v.get(*key))
}

fn stats_of(save: &mut Value) -> &mut Map<String, Value> {
    save["playerStats"].as_object_mut().expect("a normalized save has player stats")
}

/// `[...new Set([...unlocks, ...tags])]`; true when a tag was new.
fn add_unlocks(save: &mut Value, tags: impl IntoIterator<Item = String>) -> bool {
    let unlocks = save["unlocks"].as_array_mut().expect("a normalized save has unlocks");
    let mut added = false;
    for tag in tags {
        if !unlocks.iter().any(|u| u.as_str() == Some(&tag)) {
            unlocks.push(tag.into());
            added = true;
        }
    }
    added
}

/// `mergeEncoreFromRun` and `mergeBestFloorNoPowers`.
fn merge_run_ledgers(save: &mut Value, read: &Read) {
    let encore: Vec<String> = md_core::common::uniq(string_array(read.run.get("matchedPairKeysThisRun"))).into_iter().take(ENCORE_LIMIT).collect();
    let floor = nni_value(read.run.stats.get("highestLevel"));
    let powers = read.truthy("powersUsedThisRun");
    let stats = stats_of(save);
    stats.insert("encorePairKeysLastRun".into(), json!(encore));
    if !powers && floor > nni_value(stats.get("bestFloorNoPowers")) {
        stats.insert("bestFloorNoPowers".into(), num(floor));
    }
}

/// `startingKitsClearedWith`.
fn kits_cleared(save: &Value, read: &Read) -> Vec<String> {
    let mut held = string_array(at(save, &["playerStats", "startingKitsCleared"]));
    if let Some(kit) = read.kit().filter(|_| read.stat("levelsCleared") >= 1.0) {
        held.push(kit.into());
    }
    STARTING_KIT_ORDER.iter().filter(|id| held.iter().any(|h| h == *id)).map(|id| id.to_string()).collect()
}

/// `evaluateAchievementUnlocks`: what the run has earned that the profile does not hold, in the rules' order.
fn achievements(save: &Value, read: &Read) -> Vec<&'static str> {
    if !read.truthy("achievementsEnabled") {
        return Vec::new();
    }
    let run = read.run;
    let mut out = Vec::new();
    let mut award = |id: &'static str, earned: bool| {
        if earned && at(save, &["achievements", id]) != Some(&Value::Bool(true)) {
            out.push(id);
        }
    };
    let result = run.last_level_result.as_ref().filter(|r| !r.is_null());
    let of_result = |key: &str| result.and_then(|r| r.get(key));
    let endless = read.text("gameMode") == Some("endless");
    let (highest, score, cleared_floors) = (read.stat("highestLevel"), read.stat("totalScore"), read.stat("levelsCleared"));
    award("ACH_FIRST_CLEAR", cleared_floors >= 1.0);
    award("ACH_LEVEL_FIVE", highest >= 5.0);
    award("ACH_SCORE_THOUSAND", score >= 10_000.0);
    award("ACH_PERFECT_CLEAR", of_result("perfect").is_some_and(js_truthy) && !read.truthy("powersUsedThisRun"));
    let misses = md_core::miss_bank::read_miss_bank(run).map(|bank| md_core::miss_bank::sum_misses(&md_core::miss_bank::normalize_miss_bank(&bank)));
    award("ACH_LAST_LIFE", nni_value(of_result("mistakes")) > 0.0 && misses == Some(0.0));
    award("ACH_ENDLESS_TEN", endless && highest >= 10.0);
    let runs = nni_value(at(save, &["playerStats", "runsFinished"]));
    for (id, from) in [("ACH_RUNS_FIVE", 5.0), ("ACH_RUNS_TEN", 10.0), ("ACH_RUNS_TWENTY_FIVE", 25.0), ("ACH_RUNS_FIFTY", 50.0), ("ACH_RUNS_HUNDRED", 100.0)] {
        award(id, runs >= from);
    }
    award("ACH_ENDLESS_CYCLE", endless && highest >= ENDLESS_CYCLE_FLOOR_COUNT);
    award("ACH_ENDLESS_TWENTY", endless && highest >= 20.0);
    award("ACH_SCORE_TEN_THOUSAND", score >= 100_000.0);
    award("ACH_STREAK_TEN", read.stat("bestStreak") >= 10.0);
    let traits = read.stats.get("tileTraitMatches");
    award("ACH_TRAIT_SCHOLAR", ["echo", "heavy", "conduit", "stasis"].iter().all(|kind| nni_value(traits.and_then(|t| t.get(*kind))) > 0.0));
    award("ACH_NO_POWERS_TEN", nni_value(at(save, &["playerStats", "bestFloorNoPowers"])) >= 10.0);
    award("ACH_FIRST_FEVER", read.count("feverBreaksThisRun") >= 1.0);
    award("ACH_CHUNK_SIX", read.count("biggestChunkPairs") >= 4.0);
    award("ACH_EXTREME_FEVER", of_result("momentumBonusTier").and_then(Value::as_str) == Some("fever"));
    award("ACH_NOTHING_HELD_IT", read.count("chunkDropsThisRun") >= 1.0);
    award("ACH_CHAIN_REACTION", read.count("bestRippleThisRun") >= 3.0);

    let content_floor = descent_floor_for(highest, run.run_rules_version);
    let boss = |act: &str| DESCENT_ACTS.iter().find(|a| a.id == act).and_then(|a| a.boss_floor).unwrap_or(f64::INFINITY);
    award("ACH_REACH_KEEPER", content_floor >= boss("living_dungeon"));
    award("ACH_REACH_CARTOGRAPHER", content_floor >= boss("deep"));
    award("ACH_REACH_WARDEN", content_floor >= boss("abyss"));
    let felled = read.text("wardenOutcome") == Some("cleared");
    award("ACH_WARDEN_FELLED", felled);
    award("ACH_ENDLESS_ENTERED", felled && read.flag("endless"));
    for (id, depth) in [("ACH_DEPTH_FIVE", 5.0), ("ACH_DEPTH_TEN", 10.0), ("ACH_DEPTH_FIFTEEN", 15.0), ("ACH_DEPTH_TWENTY", MAX_DEPTH)] {
        award(id, felled && read.depth() >= depth);
    }
    award("ACH_KIT_KEEPER", read.kit().is_some() && content_floor >= boss("living_dungeon"));
    let kits = kits_cleared(save, read);
    award("ACH_KIT_EVERY", STARTING_KIT_IDS.iter().all(|id| kits.iter().any(|k| k == id)));
    // The day's first attempt only (`isCountedDailyRun`), never a week's.
    let daily = counted_trial(read).is_some_and(crate::trials::is_day);
    award("ACH_DAILY_CLEAR", daily && cleared_floors >= 1.0);
    award("ACH_DAILY_WARDEN", daily && content_floor >= boss("abyss"));
    award("ACH_BANNED_WARDEN", felled && read.len("relicBans") > 0);
    award("ACH_FULL_HANDS", held_relics(run).len() >= RELIC_SLOTS);

    let totals = run.get("relicTriggerTotals").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
    let mut by_floor: Vec<(f64, Vec<&str>)> = Vec::new();
    let mut pendulum = 0.0f64;
    for total in totals {
        let (times, id) = (nni_value(total.get("times")), total.get("id").and_then(Value::as_str).unwrap_or_default());
        if id == "pendulum" {
            pendulum = pendulum.max(times);
        }
        if times > 0.0 {
            let floor = total.get("floor").and_then(Value::as_f64).unwrap_or(0.0);
            match by_floor.iter_mut().find(|(f, _)| *f == floor) {
                Some((_, ids)) if ids.contains(&id) => {}
                Some((_, ids)) => ids.push(id),
                None => by_floor.push((floor, vec![id])),
            }
        }
    }
    award("ACH_RELIC_CHORUS", by_floor.iter().any(|(_, ids)| ids.len() >= 3));
    award("ACH_PENDULUM_FULL", pendulum >= 4.0);

    // `justClearedResult`: the floor cleared this moment.
    let just = result.filter(|r| read.won_floor() && run.board.as_ref().is_some_and(|b| r.get("level").and_then(Value::as_f64) == Some(b.level)));
    let clean = just.is_some_and(|r| nni_value(r.get("mistakes")) == 0.0);
    award("ACH_KEEPER_NO_MISS", clean && read.hall() == Some("keeper_hall"));
    award("ACH_CARTOGRAPHER_NO_MISS", clean && read.hall() == Some("cartographer_hall"));
    award("ACH_WARDEN_NO_MISS", clean && read.hall() == Some("warden_hall"));
    award("ACH_THREE_MUTATORS_NO_MISS", clean && md_core::common::uniq(run.active_mutators.clone()).len() >= 3);
    award("ACH_CONFLUENCE_NO_MISS", clean && read.set("realmSecondaryId"));
    let turns = |key: &str| just.and_then(|r| r.get(key)).and_then(Value::as_f64);
    award("ACH_PAR_FIFTEEN_UNDER", turns("parTurns").zip(turns("turnsTaken")).is_some_and(|(par, taken)| par - taken >= 15.0));
    award("ACH_FLOOR_GOLD_HUNDRED", just.is_some_and(|r| nni_value(r.get("goldEarned")) >= 100.0));
    award("ACH_CHAIN_THIRTY", read.best_chain() >= 30.0);
    let zone = run.get("lastZone").filter(|z| !z.is_null());
    let of_zone = |key: &str| zone.and_then(|z| z.get(key)).and_then(Value::as_f64).unwrap_or(0.0);
    award("ACH_ZONE_FOUR_PERFECT", zone.is_some() && of_zone("pairs") >= 4.0 && of_zone("matched") >= of_zone("pairs") && of_zone("missed") <= 0.0);
    let deepest = run.get("realmAttunement").and_then(Value::as_object).map_or(0.0, |m| m.values().map(|v| nni_value(Some(v))).fold(0.0, f64::max));
    award("ACH_REALM_DEPTH_TEN", deepest >= 10.0);
    out
}

/// `earnedFeats`: (feat, its title), in the catalog's order.
fn feats(read: &Read) -> Vec<(&'static str, &'static str)> {
    let won = read.won_floor();
    let raging = read.text("realmSeverity") == Some("raging");
    let (keeper, cartographer) = (read.hall() == Some("keeper_hall"), read.hall() == Some("cartographer_hall"));
    let n = |key: &str| read.count(key);
    [
        ("held_twelve", "title_twelve_held", n("largestHeldReleaseThisRun") >= 12.0),
        ("warden_felled", "title_warden_feller", won && read.flag("wardenFelled")),
        ("first_evolution", "title_alchemist", read.len("evolutions") > 0),
        ("three_carves", "title_mason", n("carvesSpentThisFloor") >= 3.0),
        ("five_reprises", "title_encore", n("reprisesThisRun") >= 5.0),
        ("spiral_survived", "title_ring_walker", won && read.flag("spiralSurvived")),
        ("sleepers_kept", "title_night_watch", n("sleepersKeptDownThisFloor") >= 3.0),
        ("keeper_raging", "title_hallbreaker", won && raging && keeper),
        ("cartographer_raging", "title_map_burner", won && raging && cartographer),
        ("three_unmasked", "title_unmasker", n("masksDroppedThisFloor") >= 3.0),
        ("keeper_felled", "title_doorwarden", won && keeper),
        ("cartographer_felled", "title_chartwright", won && cartographer),
        ("keeper_deep", "title_deep_doorwarden", won && keeper && read.depth() >= 10.0),
        ("cartographer_deep", "title_deep_chartwright", won && cartographer && read.depth() >= 15.0),
        ("warden_deepest", "title_abyssal", won && read.text("wardenOutcome") == Some("cleared") && read.depth() >= 20.0),
        ("keeper_pinned", "title_lockkeeper", keeper && n("keeperSwapsThisFloor") >= 1.0 && read.len("pinnedTileIds") > 0),
        ("warden_dealt_again", "title_second_board", n("wardenDealsAgainThisFloor") >= 1.0),
        ("learned", "title_known", read.set("learnedRule")),
        ("sleeper_woken", "title_early_riser", n("sleepersWokenThisFloor") >= 1.0),
        ("spiral_two_rings", "title_spiral_breaker", n("spiralRingsSealedThisFloor") >= 2.0),
        ("carve_through_hold", "title_hollow_stone", n("carvesSpentThisFloor") >= 1.0 && n("holdsReleasedThisFloor") >= 1.0),
        ("vault_saved", "title_vault_keeper", read.flag("misersVaultUsedThisFloor")),
        ("raging_blueprint", "title_draughtsman", read.len("blueprints") > 0),
        ("first_reprise", "title_second_take", n("reprisesThisRun") >= 1.0),
        ("wanderer_steps", "title_tracker", n("wandererStepsThisFloor") >= 3.0),
        ("colossus_felled", "title_giantsbane", n("colossiFelledThisRun") >= 1.0),
        ("hourglass_three", "title_sandcatcher", n("hourglassesCaughtThisRun") >= 3.0),
        ("realm_peak", "title_weathered", n("realmPeaksThisFloor") >= 1.0),
        ("confluence", "title_confluent", read.set("realmSecondaryId")),
        ("endless_floor", "title_past_the_gate", won && read.flag("endless")),
    ]
    .into_iter()
    .filter(|(.., earned)| *earned)
    .map(|(id, title, _)| (id, title))
    .collect()
}

/// `mergeHonorUnlockTags`.
fn merge_honours(save: &mut Value) {
    let powerless = nni_value(at(save, &["playerStats", "bestFloorNoPowers"]));
    let earned = [
        ("honor_sharp_initiate", nni_value(at(save, &["playerStats", "sharpFloors"])) >= 1.0),
        ("honor_ascendant_5", powerless >= 5.0),
        ("honor_ascendant_10", powerless >= 10.0),
        ("honor_score_maestro", nni_value(save.get("bestScore")) >= 2000.0),
    ];
    let tags: Vec<String> = earned
        .into_iter()
        .filter(|(_, earned)| *earned)
        .flat_map(|(id, _)| {
            let cosmetic = HONOR_COSMETICS.iter().find(|(honour, _)| *honour == id).map(|(_, cosmetic)| format!("cosmetic:{cosmetic}"));
            std::iter::once(format!("honor:{id}")).chain(cosmetic)
        })
        .collect();
    if add_unlocks(save, tags) {
        *save = normalize_unknown_save_data(save);
    }
}

fn held_relics(run: &RunState) -> Vec<String> {
    md_core::common::uniq(run.relics.clone())
}

/// `createGameOverRunSummary`: the run ended, with what it came to.
fn end_run(run: &RunState, unlocked: &[&'static str], assisted: bool) -> RunState {
    let mut run = run.clone();
    run.status = "gameOver".into();
    if run.get("runEndReason").map_or(true, Value::is_null) {
        run.set("runEndReason", "quit".into());
    }
    if assisted {
        run.set("assisted", true.into());
    }
    let read = Read::new(&run);
    let total = read.stat("totalScore");
    let cleared = read.stat("levelsCleared");
    let pickups = read.count("findablesTotalThisFloor");
    let summary = json!({
        "totalScore": total,
        "bestScore": read.stat("bestScore").max(total),
        "levelsCleared": cleared,
        "highestLevel": read.stat("highestLevel"),
        "achievementsEnabled": run.get("achievementsEnabled"),
        "unlockedAchievements": unlocked,
        "bestStreak": read.stat("bestStreak"),
        "perfectClears": read.stat("perfectClears").min(cleared),
        "biggestChunk": read.count("biggestChunkPairs"),
        "bestChain": read.best_chain(),
        "bestRipple": read.count("bestRippleThisRun").max(read.count("bestRippleThisFloor")),
        "sharpFloors": read.count("sharpFloorsThisRun"),
        "feverFloors": read.count("feverFloorsThisRun"),
        "peakChainTier": higher_chain_tier(read.text("peakChainTierThisRun"), read.text("peakChainTierThisFloor")),
        "runSeed": run.run_seed,
        "runRulesVersion": run.run_rules_version,
        "gameMode": run.get("gameMode"),
        "activeMutators": run.active_mutators,
        "payoffPickupClaimed": read.count("findablesClaimedThisFloor").min(pickups),
        "payoffPickupTotal": pickups,
        "payoffPressureExtra": read.stat("mismatches"),
        "practiceMode": run.get("practiceMode"),
        "wildMenuRun": run.get("wildMenuRun"),
        "activeContract": run.get("activeContract"),
        "runEndReason": run.get("runEndReason"),
    });
    let mut summary = summary;
    if read.truthy("assisted") {
        summary["assisted"] = true.into();
    }
    for key in ["gameplayCommandJournal", "gameplayEventJournal"] {
        if let Some(journal) = run.get(key) {
            summary[key] = journal.clone();
        }
    }
    // `createValidatedGameOverRunSummary`: what is shown is what a reload would read.
    let read_back = normalize_unknown_save_data(&json!({ "lastRunSummary": summary }))["lastRunSummary"].take();
    run.set("lastRunSummary", read_back);
    run
}

/// `encodeRelicBans`: one bit a relic, in hex, lowest first.
fn encode_bans(bans: &[String]) -> String {
    let order = md_core::relic_ban_rules::RELIC_BAN_ORDER;
    let mut nibbles = vec![0u32; order.len().div_ceil(4)];
    for at in bans.iter().filter_map(|id| order.iter().position(|o| o == id)) {
        nibbles[at / 4] |= 1 << (at % 4);
    }
    while nibbles.len() > 1 && nibbles.last() == Some(&0) {
        nibbles.pop();
    }
    nibbles.iter().map(|n| format!("{n:x}")).collect()
}

/// The key that deals this run again (`describeRunShareKey`, `encodeRunShareKey`); None for a shared table, which has none.
pub fn run_share_key(run: &RunState) -> Option<String> {
    if md_core::pass_and_play_rules::is_shared_table(run) { None } else { share_key(&Read::new(run)) }
}

/// `describeRunShareKey` and `encodeRunShareKey`; None for a run no seed reproduces.
fn share_key(read: &Read) -> Option<String> {
    if read.fast() {
        return None;
    }
    let variant = if read.contract("maxPinsTotalRun").is_some() {
        "pin_vow"
    } else if read.truthy("wildMenuRun") {
        "wild"
    } else if read.truthy("practiceMode") {
        "practice"
    } else if read.contract("noShuffle") == Some(&Value::Bool(true)) {
        "scholar"
    } else {
        "classic"
    };
    let whole = crate::js::number_to_string;
    let mut key = format!("md1:{variant}:{}:", whole(read.run.run_rules_version));
    let bans = string_array(read.run.get("relicBans"));
    if !bans.is_empty() {
        key += &format!("b{}:", encode_bans(&bans));
    }
    if let Some(code) = read.text("startingKit").and_then(|id| STARTING_KIT_ORDER.iter().position(|k| *k == id)) {
        key += &format!("k{code}:");
    }
    key += &whole(read.run.run_seed);
    if let Some(camp) = read.text("campPreference").filter(|camp| !camp.is_empty() && read.run.run_rules_version >= 64.0) {
        key += &format!(":{camp}");
    }
    if read.truthy("depth") {
        key += &format!(":d{}", whole(read.count("depth")));
    }
    Some(key)
}

/// `buildRunHistoryRecord`.
fn history_record(read: &Read, now_iso: &str) -> Value {
    let run = read.run;
    let summary = run.get("lastRunSummary").cloned().unwrap_or(Value::Null);
    let of = |key: &str, fallback: f64| summary.get(key).filter(|v| !v.is_null()).map_or(fallback, |v| nni_value(Some(v)));
    let mode = if read.contract("maxPinsTotalRun").is_some() {
        "Pin vow"
    } else if read.truthy("wildMenuRun") {
        "Wild Run"
    } else if read.truthy("practiceMode") {
        "Practice"
    } else if read.contract("noShuffle") == Some(&Value::Bool(true)) {
        "Scholar Contract"
    } else {
        "Classic Dungeon"
    };
    let raw = |key: &str| run.get(key).and_then(Value::as_f64);
    let stat = |key: &str| run.stats.get(key).and_then(Value::as_f64).unwrap_or(0.0);
    let level = run.board.as_ref().map(|b| b.level);
    let floor_done = run.last_level_result.as_ref().and_then(|r| r.get("level")).and_then(Value::as_f64) == level;
    let this_floor = if floor_done { 0.0 } else { raw("turnsThisFloor").unwrap_or(0.0) - md_core::floor_par::par_turns_for_board(run.board.as_ref()) };
    let cleared_pace = raw("clearedTurnsRelativeToPar");
    let mut record = json!({
        "endedAtIso": now_iso,
        "highestLevel": of("highestLevel", nni_value(run.stats.get("highestLevel"))),
        "mode": mode,
        "shareKey": share_key(read),
        "totalScore": of("totalScore", nni_value(run.stats.get("totalScore"))),
        "missesSpent": raw("missesSpentThisRun").unwrap_or_else(|| stat("mismatches")),
        "turnsRelativeToPar": cleared_pace.unwrap_or(0.0) + this_floor,
        "strongestReaction": read.count("strongestReactionThisRun"),
        "matchesFound": nni_value(run.stats.get("matchesFound")),
        "mismatches": nni_value(run.stats.get("mismatches")),
    });
    if cleared_pace.is_some() || of("levelsCleared", stat("levelsCleared")) == 0.0 {
        record["clearedTurnsRelativeToPar"] = num(cleared_pace.unwrap_or(0.0));
    }
    for (key, value) in [("bestChain", of("bestChain", read.best_chain())), ("biggestChunk", of("biggestChunk", read.count("biggestChunkPairs")))] {
        if value > 0.0 {
            record[key] = num(value);
        }
    }
    if read.truthy("assisted") {
        record["assisted"] = true.into();
    }
    record
}

/// `buildPlaytestRunRecord`.
fn playtest_record(read: &Read, now_ms: f64) -> Value {
    let run = read.run;
    let rarity = |id: &str| {
        if RANKED_RELICS.contains(&id) && md_core::rarity_rank_rules::rarity_ranks(run.run_rules_version) {
            let rank = md_core::run_relic_rules::relic_rank(run, id);
            return if rank >= 3.0 { "rare" } else if rank == 2.0 { "uncommon" } else { "common" };
        }
        md_core::stop_choice_rules::relic_rarity(id, run.run_rules_version).unwrap_or("common")
    };
    let relics: Vec<Value> = held_relics(run).iter().take(PLAYTEST_RELIC_LIMIT).map(|id| json!({ "id": id, "rarity": rarity(id) })).collect();
    let mut triggers = run.get("relicTriggerTotals").and_then(Value::as_array).cloned().unwrap_or_default();
    let floor = |row: &Value| row.get("floor").and_then(Value::as_f64).unwrap_or(0.0);
    triggers.sort_by(|a, b| floor(a).total_cmp(&floor(b)));
    let from = triggers.len().saturating_sub(PLAYTEST_TRIGGER_LIMIT);
    let triggers: Vec<Value> =
        triggers[from..].iter().map(|t| json!({ "floor": t.get("floor"), "id": t.get("id"), "times": t.get("times"), "amount": t.get("amount") })).collect();
    json!({
        "endedAtMs": now_ms.max(0.0),
        "rulesVersion": run.run_rules_version,
        "floorsReached": nni_value(run.get("lastRunSummary").and_then(|s| s.get("highestLevel"))),
        "endReason": run.get("lastRunSummary").and_then(|s| s.get("runEndReason")).or(run.get("runEndReason")),
        "relics": relics,
        "triggers": triggers,
    })
}

/// `recordDescent`: how deep the run got, how bad the Dread, and whether the Warden fell.
fn record_descent(save: &mut Value, read: &Read) {
    let run = read.run;
    let won = read.felled_warden();
    let level = run.board.as_ref().map_or(0.0, |b| md_core::state::nni(b.level));
    let floor = nni_value(run.stats.get("highestLevel")).max(level);
    let dread = md_core::dread_rules::dread_at(run.board.as_ref().map_or(1.0, |b| b.level), read.count("dreadRagingFloors"), read.count("dreadWildFloors"));
    let tier = DREAD_TIER_FROM.iter().rposition(|from| dread >= *from).unwrap_or(0);
    let before = at(save, &["playerStats", "descent"]).cloned().unwrap_or(Value::Null);
    let had = |key: &str| nni_value(before.get(key));
    let deeper = floor > had("deepestFloor");
    let tier_before = before.get("deepestDreadTierId").and_then(Value::as_str).and_then(|id| DREAD_TIER_IDS.iter().position(|t| *t == id));
    let kept = |key: &str| before.get(key).cloned().unwrap_or(Value::Null);
    let trial = read.set("dailySeed") || read.truthy("challengeId");
    let opened = had("bestDepth").max((read.depth() + 1.0).min(MAX_DEPTH).min(if trial { had("bestDepth") + 1.0 } else { MAX_DEPTH }));
    let descent = json!({
        "wardenClears": had("wardenClears") + if won { 1.0 } else { 0.0 },
        "deepestFloor": if deeper { floor } else { had("deepestFloor") },
        "deepestActId": if deeper { json!(descent_act_for_level(floor, run.run_rules_version).id) } else { kept("deepestActId") },
        "deepestDreadTierId": if tier_before.map_or(true, |b| tier > b) { json!(DREAD_TIER_IDS[tier]) } else { kept("deepestDreadTierId") },
        "bestDepth": if won { opened } else { had("bestDepth") },
    });
    stats_of(save).insert("descent".into(), descent);
    if won {
        add_unlocks(save, [crate::catalog::ENDLESS_UNLOCK_TAG.to_string()]);
    }
}

/// `recordKitMark` and `recordChallengeCompleted`: the Warden felled with this start, or under this challenge.
fn record_marks(save: &mut Value, read: &Read) {
    if !read.felled_warden() {
        return;
    }
    let start = read.kit().filter(|kit| KIT_MARK_STARTS.contains(kit)).unwrap_or("plain");
    let mut marks = at(save, &["playerStats", "kitMarks"]).and_then(Value::as_object).cloned().unwrap_or_default();
    if marks.get(start).and_then(Value::as_f64).map_or(true, |held| held < read.depth()) {
        marks.insert(start.into(), num(read.depth()));
        stats_of(save).insert("kitMarks".into(), Value::Object(marks));
    }
    if let Some(id) = read.text("challengeId").filter(|id| AUTHORED_CHALLENGE_IDS.contains(id) && !read.truthy("practiceMode")) {
        let mut done = string_array(at(save, &["playerStats", "challengesCompleted"]));
        done.push(id.into());
        stats_of(save).insert("challengesCompleted".into(), json!(done));
    }
}

/// `isCountedTrialRun`: the key of the day or week this run is the counted attempt of.
fn counted_trial<'a>(read: &Read<'a>) -> Option<&'a str> {
    let trial = read.run.get("dailySeed").filter(|d| d.get("counted") == Some(&Value::Bool(true)))?;
    if read.fast() || read.truthy("passAndPlay") {
        return None;
    }
    trial.get("dateKey").and_then(Value::as_str)
}

/// `applyResolvedRun`: the save and the run after a resolved step. `before` is the run's status before it.
pub fn record_step(save: &Value, before: Option<&str>, run: &RunState, moment: &Moment) -> Result<Recorded, String> {
    let mut run = run.clone();
    if run.status != "playing" {
        if let Some(settled) = md_core::run_timer_rules::disable_debug_peek(&run) {
            run = settled;
        }
    }
    let over = run.status == "gameOver";
    let read = Read::new(&run);
    let unrecorded = read.truthy("passAndPlay") || read.fast();
    let mut projected = save.clone();
    if over {
        merge_run_ledgers(&mut projected, &read);
    }
    let unlocked = achievements(&projected, &read);

    let mut next = save.clone();
    let best = run.stats.get("bestScore").and_then(Value::as_f64).unwrap_or(0.0);
    if !unrecorded && best > nni_value(next.get("bestScore")) {
        next["bestScore"] = num(best);
    }
    if read.won_floor() {
        next["onboardingDismissed"] = true.into();
    }
    if read.truthy("achievementsEnabled") {
        let (held, kits) = (string_array(at(&next, &["playerStats", "startingKitsCleared"])), kits_cleared(&next, &read));
        if kits.len() != held.len() {
            stats_of(&mut next).insert("startingKitsCleared".into(), json!(kits));
        }
    }
    if read.won_floor() && before != Some("levelComplete") && !unrecorded {
        let result = run.last_level_result.as_ref();
        let pairs = run.board.as_ref().and_then(|b| b.rest.get("pairCount")).and_then(Value::as_f64);
        let tier = match result.and_then(|r| r.get("chainTier")).and_then(Value::as_str) {
            Some(tier) => tier.to_string(),
            None => get_chain_tier(nni_value(result.and_then(|r| r.get("bestChain"))), pairs).to_string(),
        };
        let stats = stats_of(&mut next);
        for (key, reached) in [("sharpFloors", tier == "sharp" || tier == "fever"), ("feverFloors", tier == "fever")] {
            if reached {
                let count = nni_value(stats.get(key)) + 1.0;
                stats.insert(key.into(), num(count));
            }
        }
    }
    for id in &unlocked {
        next["achievements"][*id] = true.into();
    }
    add_unlocks(&mut next, unlocked.iter().map(|id| format!("achievement:{id}")));
    if !unrecorded {
        let tags = feats(&read).into_iter().flat_map(|(id, title)| {
            let option = (id == "first_evolution").then(|| "option:camp_evolve".to_string());
            [format!("feat:{id}"), format!("cosmetic:{title}")].into_iter().chain(option)
        });
        add_unlocks(&mut next, tags);
    }
    next = normalize_unknown_save_data(&next);

    if !over {
        merge_honours(&mut next);
        return Ok(Recorded { save: next, run, unlocked });
    }
    let ended = end_run(&run, &unlocked, moment.assisted);
    if !unrecorded {
        let read = Read::new(&ended);
        let stats = stats_of(&mut next);
        let finished = nni_value(stats.get("runsFinished")) + 1.0;
        stats.insert("runsFinished".into(), num(finished));
        let mut replay = stats.get("replayRecord").cloned().unwrap_or_else(|| json!({ "replays": 0, "replaysSameSession": 0, "replaysWithinTenMinutes": 0, "replaysFromResults": 0 }));
        replay["runsEnded"] = num(nni_value(replay.get("runsEnded")) + 1.0);
        let mut recent = replay.get("recent").and_then(Value::as_array).cloned().unwrap_or_default();
        recent.push(json!({ "endedAtMs": moment.now_ms.max(0.0), "sessionId": moment.session, "replay": null }));
        replay["recent"] = json!(recent[recent.len().saturating_sub(REPLAY_HISTORY_LIMIT)..]);
        stats.insert("replayRecord".into(), replay);
        let mut playtest = stats.get("playtestRuns").and_then(Value::as_array).cloned().unwrap_or_default();
        let mut record = playtest_record(&read, moment.now_ms);
        if stats.contains_key("playtestMode") && !ended.relics.is_empty() {
            record["answersPending"] = true.into();
        }
        playtest.push(record);
        stats.insert("playtestRuns".into(), json!(playtest[playtest.len().saturating_sub(PLAYTEST_RUN_LIMIT)..]));
        record_descent(&mut next, &read);
        record_marks(&mut next, &read);
        merge_run_ledgers(&mut next, &read);
        next["onboardingDismissed"] = true.into();
        next["lastRunSummary"] = ended.get("lastRunSummary").cloned().unwrap_or(Value::Null);
        let mut history = vec![history_record(&read, moment.now_iso)];
        if let Value::Array(older) = normalize_run_history(next.get("runHistory")) {
            history.extend(older);
        }
        history.truncate(HISTORY_LIMIT);
        next["runHistory"] = json!(history);
        next = normalize_unknown_save_data(&next);
        if let Some(key) = counted_trial(&read) {
            let summary = ended.get("lastRunSummary").filter(|s| !s.is_null());
            let of = |field: &str| nni_value(summary.and_then(|s| s.get(field)).or(ended.stats.get(field)));
            crate::trials::record_attempt_end(&mut next, key, of("totalScore"), of("highestLevel"), read.flag("assisted"), read.felled_warden());
        }
        merge_honours(&mut next);
    }
    Ok(Recorded { save: next, run: ended, unlocked })
}

/// `withReplayRunStart`: the next run started; the newest run end learns how soon, and whether from its results.
pub fn record_run_start(save: &Value, from_results: bool, moment: &Moment) -> Option<Value> {
    let last = at(save, &["playerStats", "replayRecord", "recent"])?.as_array()?.last()?.clone();
    if !last["replay"].is_null() {
        return None;
    }
    let after = crate::js::round((moment.now_ms - last["endedAtMs"].as_f64()?) / 1000.0).clamp(0.0, 366.0 * 86_400.0);
    let same = !moment.session.is_empty() && last["sessionId"] == moment.session;
    let mut next = save.clone();
    let record = &mut next["playerStats"]["replayRecord"];
    for (key, counts) in [("replays", true), ("replaysSameSession", same), ("replaysWithinTenMinutes", after <= 600.0), ("replaysFromResults", from_results)] {
        if counts {
            record[key] = num(nni_value(record.get(key)) + 1.0);
        }
    }
    if let Some(entry) = record["recent"].as_array_mut()?.last_mut() {
        entry["replay"] = json!({ "afterSeconds": after, "fromResults": from_results, "sameSession": same });
    }
    Some(next)
}

/// `applyRunSettings`: the settings a run is played with.
pub fn apply_run_settings(run: &RunState, settings: &Value) -> RunState {
    let mut run = run.clone();
    let flag = |key: &str| settings.get(key) == Some(&Value::Bool(true));
    run.set("weakerShuffleMode", settings.get("weakerShuffleMode").cloned().unwrap_or_else(|| "full".into()));
    run.set("shuffleScoreTaxActive", flag("shuffleScoreTaxEnabled").into());
    if run.resolve_delay_multiplier <= 1.0 {
        run.resolve_delay_multiplier = settings.get("resolveDelayMultiplier").and_then(Value::as_f64).unwrap_or(1.0);
    }
    run.echo_feedback_enabled = flag("echoFeedbackEnabled");
    let waits = run.get("waitOnMiss") == Some(&Value::Bool(true)) || flag("waitOnMiss");
    run.set("waitOnMiss", waits.into());
    run
}
