//! What the game tells Steam, decided without Steam: the achievements' API names (`steam-achievement-api-names.ts`), the
//! profile totals (`steam-stats.ts`), the leaderboards and who may rank (`steam-leaderboards.ts`, `daily-seed.ts`) and
//! the line friends see (`rich-presence.ts`). `steam.rs` does the saying.

use crate::catalog::STARTING_KIT_ORDER;
use crate::normalize::{is_daily_date_key, is_weekly_week_key, pad, utc_parts, weekly_week_key_utc};
use md_core::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use md_core::state::{js_truthy, nni_value};
use md_core::RunState;
use serde_json::Value;

const DAY_MS: f64 = 86_400_000.0;
/// Rows a board shows per list (`STEAM_LEADERBOARD_ROWS`).
pub const BOARD_ROWS: usize = 5;

/// `parseSteamAppId`: a positive decimal u32.
pub fn parse_app_id(raw: &str) -> Option<u32> {
    let raw = raw.trim();
    let digits = !raw.is_empty() && raw.bytes().all(|b| b.is_ascii_digit());
    raw.parse().ok().filter(|id| digits && *id > 0)
}

/// `STEAM_ACHIEVEMENT_API_NAME`: the name on the Partner site. Three in-game ids are older than their thresholds; mind
/// that the id `ACH_SCORE_TEN_THOUSAND` is not the API name `ACH_SCORE_TEN_THOUSAND`.
pub fn achievement_api_name(id: &str) -> &str {
    match id {
        "ACH_CHUNK_SIX" => "ACH_CHUNK_FOUR",
        "ACH_SCORE_TEN_THOUSAND" => "ACH_SCORE_HUNDRED_THOUSAND",
        "ACH_SCORE_THOUSAND" => "ACH_SCORE_TEN_THOUSAND",
        id => id,
    }
}

/// Steam keeps stats and scores as int32.
fn whole(value: Option<&Value>) -> i32 {
    nni_value(value).min(f64::from(i32::MAX)) as i32
}

/// `steamRunStatEntries(steamRunStatsFromSave(save))`: the stats' API names and the profile's totals.
pub fn stat_totals(save: &Value) -> [(&'static str, i32); 3] {
    let stats = &save["playerStats"];
    [
        ("STAT_RUNS_FINISHED", whole(stats.get("runsFinished"))),
        ("STAT_DEEPEST_FLOOR", whole(stats["descent"].get("deepestFloor"))),
        ("STAT_WARDEN_CLEARS", whole(stats["descent"].get("wardenClears"))),
    ]
}

/// The rich presence keys, a `None` clearing its key. It says where a player is, never how the run is going.
#[derive(Clone, Debug, PartialEq)]
pub struct Presence {
    pub display: &'static str,
    pub mode: Option<&'static str>,
    pub floor: Option<String>,
}

impl Presence {
    /// `buildRichPresence` for the run being played, or for the menus and a run that has ended.
    pub fn of(run: Option<&RunState>) -> Self {
        let Some(run) = run.filter(|run| run.status != "gameOver") else {
            return Presence { display: "#Status_Menu", mode: None, floor: None };
        };
        let (display, mode) = if run.get("endless") == Some(&Value::Bool(true)) { ("#Status_Endless", "Endless") } else { ("#Status_Run", "Descent") };
        let floor = run.board.as_ref().map(|board| board.level as u32).filter(|floor| *floor >= 1);
        Presence { display, mode: Some(mode), floor: floor.map(|floor| floor.to_string()) }
    }

    pub fn pairs(&self) -> [(&'static str, Option<&str>); 3] {
        [("steam_display", Some(self.display)), ("mode", self.mode), ("floor", self.floor.as_deref())]
    }
}

/// A leaderboard of the game.
#[derive(Clone, Debug, PartialEq)]
pub enum Board {
    BestScore,
    DeepestFloor,
    /// A day (`YYYYMMDD`) or an ISO week (`YYYYWww`) at a rules version. Its first upload creates it.
    Trial { key: String, rules: u32 },
}

impl Board {
    pub fn api_name(&self) -> String {
        match self {
            Board::BestScore => "LB_BEST_SCORE".into(),
            Board::DeepestFloor => "LB_DEEPEST_FLOOR".into(),
            Board::Trial { key, rules } => trial_board_name(key, *rules),
        }
    }
}

/// One score for one board, with the other figure kept beside it.
#[derive(Clone, Debug, PartialEq)]
pub struct Entry {
    pub board: Board,
    pub score: i32,
    pub detail: i32,
}

/// A row as a screen shows it. Steam may not have resolved a name yet: it is empty then.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Row {
    pub rank: u32,
    pub name: String,
    pub score: i32,
    pub is_player: bool,
}

/// A board as a screen shows it: the top, the player's friends, and the player's own place wherever it is.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct BoardView {
    pub world: Vec<Row>,
    pub friends: Vec<Row>,
    pub player: Option<Row>,
    pub entries: u32,
}

/// Whether Steam hears of the run at all: test pace and a shared table are not the profile's runs.
pub fn is_recorded(run: &RunState) -> bool {
    run.get("descentPace").and_then(Value::as_str) != Some("fast") && !run.get("passAndPlay").is_some_and(js_truthy)
}

/// What an ended run posts: nothing unless it may rank (`steamLeaderboardRunEligible`), and the trial's board only for
/// the counted attempt. Whether the trial's day is still open is the caller's to ask, by Steam's clock (`trial_open`).
pub fn entries_of(run: &RunState) -> Vec<Entry> {
    let Some(summary) = run.get("lastRunSummary").filter(|s| s.is_object()) else { return Vec::new() };
    let flag = |key: &str| summary.get(key) == Some(&Value::Bool(true)) || run.get(key).is_some_and(js_truthy);
    let (score, floor) = (whole(summary.get("totalScore")), whole(summary.get("highestLevel")));
    let counts = summary.get("achievementsEnabled") == Some(&Value::Bool(true));
    if !is_recorded(run) || flag("practiceMode") || flag("assisted") || flag("debugUsed") || !counts || score <= 0 {
        return Vec::new();
    }
    let mut entries = vec![Entry { board: Board::BestScore, score, detail: floor }];
    if floor > 0 {
        entries.push(Entry { board: Board::DeepestFloor, score: floor, detail: score });
    }
    let trial = run.get("dailySeed").filter(|trial| trial.get("counted") == Some(&Value::Bool(true)));
    if let Some(key) = trial.and_then(|t| t.get("dateKey")).and_then(Value::as_str).filter(|key| is_trial_key(key)) {
        entries.push(Entry { board: Board::Trial { key: key.into(), rules: run.rules() }, score, detail: floor });
    }
    entries
}

pub fn is_trial_key(key: &str) -> bool {
    is_daily_date_key(key) || is_weekly_week_key(key)
}

/// `dailyDateKeyUtc`.
pub fn daily_date_key_utc(now_ms: f64) -> String {
    let (year, month, day, _) = utc_parts(now_ms);
    format!("{}{}{}", pad(year, 4), pad(month + 1.0, 2), pad(day, 2))
}

/// `steamDailyDayOpen`: this day or the last, this week or the last, so a run finished just past midnight still posts
/// and a wrong clock cannot open a board for a day that has not come.
pub fn trial_open(key: &str, now_ms: f64) -> bool {
    if is_weekly_week_key(key) {
        return [0.0, 7.0].iter().any(|ago| weekly_week_key_utc(now_ms - ago * DAY_MS) == key);
    }
    [0.0, 1.0].iter().any(|ago| daily_date_key_utc(now_ms - ago * DAY_MS) == key)
}

/// `DAILY_MODIFIERS_FROM`: earlier days keep their plain names.
const DAILY_MODIFIERS_FROM: &str = "20261219";
/// `TRIAL_KITS`, `TRIAL_RULES` by their codes, `WEEKLY_TRIAL_DEPTHS` (`trial-modifiers.ts`). Append only.
const TRIAL_KITS: [&str; 5] = ["seer", "sapper", "purse", "gilded", "spare"];
const TRIAL_RULES: [&str; 3] = ["W", "S", "P"];
const WEEKLY_TRIAL_DEPTHS: [u32; 4] = [0, 1, 2, 3];

fn kit_code(index: usize) -> String {
    format!("K{}", STARTING_KIT_ORDER.iter().position(|kit| *kit == TRIAL_KITS[index]).unwrap_or(0))
}

/// `trialLeaderboardName`: the period, the rules and the modifiers it deals, so two builds that deal different games
/// never share a board.
pub fn trial_board_name(key: &str, rules: u32) -> String {
    if is_weekly_week_key(key) {
        let mut rng = mulberry(hash_string_to_seed(&format!("memory-dungeon:weekly:v1:modifiers:{key}")));
        let kit = pick_rng_index(&mut rng, TRIAL_KITS.len());
        let rule = pick_rng_index(&mut rng, TRIAL_RULES.len());
        let depth = WEEKLY_TRIAL_DEPTHS[pick_rng_index(&mut rng, WEEKLY_TRIAL_DEPTHS.len())];
        let depth = if depth > 0 { format!("D{depth}") } else { String::new() };
        return format!("WEEKLY_{key}_R{rules}_{}{}{depth}", kit_code(kit), TRIAL_RULES[rule]);
    }
    if key < DAILY_MODIFIERS_FROM {
        return format!("DAILY_{key}_R{rules}");
    }
    // `DAILY_MODIFIER_POOL`: the kits, the rule pieces, then Depth 1.
    let mut rng = mulberry(hash_string_to_seed(&format!("memory-dungeon:daily:v1:modifier:{key}")));
    let code = match pick_rng_index(&mut rng, TRIAL_KITS.len() + TRIAL_RULES.len() + 1) {
        at if at < TRIAL_KITS.len() => kit_code(at),
        at => TRIAL_RULES.get(at - TRIAL_KITS.len()).unwrap_or(&"D1").to_string(),
    };
    format!("DAILY_{key}_R{rules}_{code}")
}

/// `recordDailyRank`: the place Steam gave the trial's upload, kept beside its entry. `None` when there is none to keep.
pub fn record_trial_rank(save: &Value, key: &str, rank: u32) -> Option<Value> {
    let record = if is_weekly_week_key(key) { "weeklyTrial" } else { "dailySeed" };
    let at = save["playerStats"][record]["days"].as_array()?.iter().position(|day| day["dateKey"] == key)?;
    if rank == 0 {
        return None;
    }
    let mut next = save.clone();
    next["playerStats"][record]["days"][at]["rank"] = rank.into();
    Some(crate::normalize_unknown_save_data(&next))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::ACHIEVEMENT_IDS;
    use serde_json::json;

    #[test]
    fn every_achievement_has_its_own_api_name() {
        let names: std::collections::HashSet<_> = ACHIEVEMENT_IDS.iter().map(|id| achievement_api_name(id)).collect();
        assert_eq!(names.len(), ACHIEVEMENT_IDS.len());
        for id in ["ACH_CHUNK_SIX", "ACH_SCORE_TEN_THOUSAND", "ACH_SCORE_THOUSAND"] {
            assert!(ACHIEVEMENT_IDS.contains(&id));
        }
    }

    /// Printed by `trialLeaderboardName` in Node (2026-12-23).
    #[test]
    fn trial_boards_are_named_as_the_typescript_names_them() {
        for name in [
            "DAILY_20261218_R127", "DAILY_20261219_R127_W", "DAILY_20261223_R127_K1", "DAILY_20261231_R127_D1", "DAILY_20270115_R127_K2",
            "WEEKLY_2026W52_R127_K0PD3", "WEEKLY_2027W01_R127_K1S", "WEEKLY_2027W02_R127_K2SD3", "WEEKLY_2027W09_R127_K5P",
        ] {
            assert_eq!(trial_board_name(name.split('_').nth(1).unwrap(), 127), name);
        }
    }

    #[test]
    fn a_trial_is_open_for_its_period_and_the_next() {
        // 2026-12-23T10:20:30Z, a Wednesday of week 52.
        let now = 1_798_021_230_456.0;
        for (key, open) in [("20261223", true), ("20261222", true), ("20261221", false), ("20261224", false), ("2026W52", true), ("2026W51", true), ("2026W50", false), ("2027W01", false)] {
            assert_eq!(trial_open(key, now), open, "{key}");
        }
    }

    #[test]
    fn only_a_run_that_may_rank_posts() {
        let options = md_core::CreateRunOptions { run_seed: 3.0, game_mode: Some("endless".into()), ..Default::default() };
        let mut run = md_core::create_run(&options).unwrap();
        assert_eq!(Presence::of(Some(&run)), Presence { display: "#Status_Run", mode: Some("Descent"), floor: Some("1".into()) });
        run.status = "gameOver".into();
        assert_eq!(Presence::of(Some(&run)).display, "#Status_Menu");
        assert!(entries_of(&run).is_empty(), "no summary");
        run.set("lastRunSummary", json!({ "totalScore": 900, "highestLevel": 4, "achievementsEnabled": true }));
        assert_eq!(entries_of(&run).len(), 2);
        run.set("dailySeed", json!({ "dateKey": "20261223", "counted": true }));
        assert_eq!(entries_of(&run)[2].board.api_name(), format!("DAILY_20261223_R{}_K1", run.rules()));
        for (key, value) in [("practiceMode", json!(true)), ("debugUsed", json!(true)), ("descentPace", json!("fast"))] {
            let mut barred = run.clone();
            barred.set(key, value);
            assert!(entries_of(&barred).is_empty(), "{key}");
        }
    }

    #[test]
    fn app_ids_are_positive_whole_numbers() {
        assert_eq!(parse_app_id(" 480\n"), Some(480));
        for bad in ["", "0", "+5", "-1", "4.8", "4294967296", "x"] {
            assert_eq!(parse_app_id(bad), None, "{bad}");
        }
    }
}
