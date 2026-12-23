//! What the Collection and the Profile say about a save: marks, level and tiers (`meta-progression.ts`), honors
//! (`honorUnlocks.ts`), what is worn (`cosmetics.ts`), goals (`objective-board.ts`, `quest-campaign.ts`), and the runs kept
//! (`mode-records.ts`, `run-trends.ts`).

use crate::data::archive_text::{BANNABLE, BAN_CAP, CHALLENGES, COSMETICS, HONORS};
use crate::data::Cosmetic;
use md_platform::model::RunHistoryRecord;
use md_platform::SaveData;

/// The rules version new runs start on, whose relics the ban list is about.
const RULES: f64 = md_core::store_text_catalog::TEXT_RULES;
const MARKS_PER_LEVEL: u32 = 5;
/// (level, name)
const TIERS: [(u32, &str); 4] = [(1, "Initiate tier"), (3, "Adept tier"), (5, "Ascendant tier"), (8, "Legend tier")];

fn whole(n: f64) -> u32 {
    if n.is_finite() && n > 0.0 { n as u32 } else { 0 }
}

pub fn earned(save: &SaveData, achievement: &str) -> bool {
    save.achievements.get(achievement) == Some(&true)
}

pub fn unlocked(save: &SaveData, tag: &str) -> bool {
    save.unlocks.iter().any(|known| known == tag)
}

pub fn sharp_floors(save: &SaveData) -> u32 {
    whole(save.player_stats.sharp_floors.0)
}

pub fn best_no_powers(save: &SaveData) -> u32 {
    whole(save.player_stats.best_floor_no_powers.0)
}

pub fn honor_marks(save: &SaveData) -> u32 {
    let achievements = save.achievements.values().filter(|earned| **earned).count() as u32;
    achievements * 2 + sharp_floors(save).min(7) + best_no_powers(save).min(5)
}

pub fn level(save: &SaveData) -> u32 {
    honor_marks(save) / MARKS_PER_LEVEL + 1
}

/// The honors the save's records have earned.
pub fn honors_earned(save: &SaveData) -> usize {
    let deep = best_no_powers(save);
    [sharp_floors(save) >= 1, deep >= 5, deep >= 10, save.best_score.0 >= 2000.0].into_iter().filter(|earned| *earned).count()
}

pub fn honors_total() -> usize {
    HONORS.len()
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Reach {
    Current,
    Reached,
    /// Still ahead, at this many marks.
    Ahead(u32),
}

/// (level, name, where the player stands to it)
pub fn tiers(save: &SaveData) -> Vec<(u32, &'static str, Reach)> {
    let marks = honor_marks(save);
    let current = TIERS.iter().rposition(|(from, _)| level(save) >= *from);
    let reach = |i: usize, from: u32| match (from - 1) * MARKS_PER_LEVEL {
        needed if marks < needed => Reach::Ahead(needed),
        _ if current == Some(i) => Reach::Current,
        _ => Reach::Reached,
    };
    TIERS.iter().enumerate().map(|(i, (from, name))| (*from, *name, reach(i, *from))).collect()
}

/// The challenges completed, in the list's order.
pub fn challenges_done(save: &SaveData) -> Vec<&'static str> {
    CHALLENGES.iter().copied().filter(|id| save.player_stats.challenges_completed.iter().flatten().any(|done| done == id)).collect()
}

pub fn owned(save: &SaveData, item: &Cosmetic) -> bool {
    let done = |id: &str| save.player_stats.challenges_completed.iter().flatten().any(|done| done == id);
    if item.owned || unlocked(save, &format!("cosmetic:{}", item.id)) {
        true
    } else if !item.challenge.is_empty() {
        if item.challenge == "all" { CHALLENGES.iter().all(|id| done(id)) } else { done(item.challenge) }
    } else {
        !item.achievement.is_empty() && earned(save, item.achievement)
    }
}

/// What is worn in a slot: the player's choice while it is owned, or else the last thing earned for it.
pub fn worn(save: &SaveData, slot: &str) -> Option<&'static Cosmetic> {
    let mine = || COSMETICS.iter().filter(|item| item.slot == slot && owned(save, item));
    let chosen = save.equipped_cosmetics.as_ref().and_then(|worn| worn.get(slot));
    let chosen = chosen.and_then(|id| mine().find(|item| item.id == id));
    chosen.or_else(|| mine().filter(|item| !item.owned).last()).or_else(|| mine().last())
}

pub fn wear(save: &mut SaveData, id: &str) {
    if let Some(item) = COSMETICS.iter().find(|item| item.id == id && owned(save, item)) {
        save.equipped_cosmetics.get_or_insert_with(Default::default).insert(item.slot.into(), item.id.into());
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Ban {
    Banned,
    Open,
    /// The list is full.
    Full,
    /// Banning it would leave the shelf too few of its rarity.
    KeepsItsRarity,
}

/// The bans kept in the save, those the rules allow.
pub fn bans(save: &SaveData) -> Vec<String> {
    md_core::relic_ban_rules::legal_relic_bans(save.relic_bans.as_deref().unwrap_or(&[]), RULES).unwrap_or_default()
}

pub fn ban_state(bans: &[String], id: &str) -> Ban {
    if bans.iter().any(|banned| banned == id) {
        return Ban::Banned;
    }
    if bans.len() >= BAN_CAP {
        return Ban::Full;
    }
    let with: Vec<String> = bans.iter().cloned().chain([id.to_string()]).collect();
    let kept = md_core::relic_ban_rules::legal_relic_bans(&with, RULES).unwrap_or_default();
    if kept.iter().any(|banned| banned == id) { Ban::Open } else { Ban::KeepsItsRarity }
}

pub fn toggle_ban(save: &mut SaveData, id: &str) {
    let mut held = bans(save);
    match ban_state(&held, id) {
        Ban::Banned => held.retain(|banned| banned != id),
        Ban::Open if BANNABLE.iter().any(|relic| relic.id == id) => {
            held.push(id.into());
            held = md_core::relic_ban_rules::legal_relic_bans(&held, RULES).unwrap_or(held);
        }
        _ => return,
    }
    save.relic_bans = Some(held);
}

/// A goal of the profile: its kind, name, how far it is, and what to do for it.
pub struct Goal {
    pub kind: &'static str,
    pub name: &'static str,
    pub words: &'static str,
    pub status: &'static str,
    pub now: u32,
    pub target: u32,
}

pub fn goals(save: &SaveData) -> Vec<Goal> {
    let first = earned(save, "ACH_FIRST_CLEAR");
    let (quiet, sharp) = (best_no_powers(save), sharp_floors(save));
    [
        ("Objective", "First clear", "Clear any floor of any run.", u32::from(first), 1),
        ("Objective", "No-powers floor 5", "Reach floor 5 without disqualifying assist powers.", quiet, 5),
        ("Objective", "Sharp rhythm", "Clear three floors whose chain reached Sharp.", sharp, 3),
        // The TypeScript names its quests in English only.
        ("Quest", "First Lantern", "", u32::from(first), 1),
        ("Quest", "Scholar Oath", "", quiet, 5),
        ("Quest", "Chain Rhythm", "", sharp, 3),
    ]
    .into_iter()
    .map(|(kind, name, words, now, target)| {
        let now = now.min(target);
        let status = if now == target { "Done" } else if kind == "Objective" || now > 0 || first { "In progress" } else { "Locked" };
        Goal { kind, name, words, status, now, target }
    })
    .collect()
}

/// The best run of one mode, and how many were kept.
pub struct ModeRecord {
    pub mode: String,
    pub score: f64,
    pub floor: u32,
    pub runs: u32,
    pub best_chain: u32,
    pub biggest_break: u32,
}

fn some(n: &Option<md_platform::model::JsNum>) -> u32 {
    n.as_ref().map_or(0, |n| whole(n.0))
}

pub fn mode_records(history: &[RunHistoryRecord]) -> Vec<ModeRecord> {
    let mut records: Vec<ModeRecord> = Vec::new();
    for run in history {
        let (score, floor) = (run.total_score.0, whole(run.highest_level.0));
        let at = records.iter().position(|record| record.mode == run.mode).unwrap_or_else(|| {
            records.push(ModeRecord { mode: run.mode.clone(), score, floor, runs: 0, best_chain: 0, biggest_break: 0 });
            records.len() - 1
        });
        let record = &mut records[at];
        if score > record.score || (score == record.score && floor > record.floor) {
            (record.score, record.floor) = (score, floor);
        }
        record.runs += 1;
        record.best_chain = record.best_chain.max(some(&run.best_chain));
        record.biggest_break = record.biggest_break.max(some(&run.biggest_chunk));
    }
    records.sort_by(|a, b| b.score.total_cmp(&a.score).then_with(|| a.mode.cmp(&b.mode)));
    records
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Metric {
    Floor,
    Score,
    MatchRate,
    BestChain,
}

/// One figure over the runs kept, oldest first; None where a run did not record it.
pub struct Trend {
    pub metric: Metric,
    pub points: Vec<Option<f64>>,
    pub latest: f64,
    pub average: f64,
    pub best: f64,
    /// (runs in each half, the last ones' average, the average of as many before them)
    pub comparison: Option<(usize, f64, f64)>,
}

const TREND_WINDOW: usize = 10;

/// A practice run is left out of the trends; its share key says so (`run-share-key.ts`).
pub fn is_practice(run: &RunHistoryRecord) -> bool {
    run.share_key.as_deref().is_some_and(|key| key.trim().starts_with("md1:practice:"))
}

fn figure(run: &RunHistoryRecord, metric: Metric) -> Option<f64> {
    let turns = run.matches_found.as_ref().zip(run.mismatches.as_ref()).map(|(found, missed)| (found.0, missed.0));
    match metric {
        Metric::Floor => Some(run.highest_level.0),
        Metric::Score => Some(run.total_score.0),
        Metric::MatchRate => turns.filter(|(found, missed)| found + missed > 0.0).map(|(found, missed)| found / (found + missed)),
        Metric::BestChain => run.best_chain.as_ref().map(|n| n.0).or(turns.map(|_| 0.0)),
    }
}

fn mean(values: &[f64]) -> f64 {
    if values.is_empty() { 0.0 } else { values.iter().sum::<f64>() / values.len() as f64 }
}

/// The trends, and how many runs they count (`history` has the newest first).
pub fn trends(history: &[RunHistoryRecord]) -> (Vec<Trend>, usize) {
    let counted: Vec<&RunHistoryRecord> = history.iter().rev().filter(|run| !is_practice(run)).collect();
    let trends = [Metric::Floor, Metric::Score, Metric::MatchRate, Metric::BestChain].map(|metric| {
        let points: Vec<Option<f64>> = counted.iter().map(|run| figure(run, metric)).collect();
        let known: Vec<f64> = points.iter().flatten().copied().collect();
        let size = TREND_WINDOW.min(known.len() / 2);
        let end = known.len();
        Trend {
            metric,
            points,
            latest: known.last().copied().unwrap_or(0.0),
            average: mean(&known),
            best: known.iter().copied().fold(0.0, f64::max),
            comparison: (size >= 2).then(|| (size, mean(&known[end - size..]), mean(&known[end - 2 * size..end - size]))),
        }
    });
    (trends.into(), counted.len())
}
