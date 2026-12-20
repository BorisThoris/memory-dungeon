//! `level-clear-rules.ts`: a floor clear's bonus, its score and the `lastLevelResult` it writes.

use serde_json::{json, Map, Value};

use crate::floor_clear_momentum_bonus_rules::FloorClearMomentumBonus;
use crate::state::{nni, RunState};

const FLOOR_CLEAR_BASE_PER_LEVEL: f64 = 100.0;
const FLOOR_EFFICIENCY_PER_TURN_PER_LEVEL: f64 = 50.0;
const BOSS_FLOOR_SCORE_MULTIPLIER: f64 = 1.25;

/// `FLOOR_TIER_MULT`.
fn floor_tier_mult(tier: &str) -> f64 {
    match tier {
        "clean" => 1.5,
        "sharp" => 2.5,
        "fever" => 5.0,
        _ => 1.0,
    }
}

pub struct FloorClearBonus {
    pub tier_mult: f64,
    pub turns_under_par: f64,
    pub efficiency_bonus: f64,
    pub total: f64,
}

/// `calculateFloorClearBonus`.
pub fn calculate_floor_clear_bonus(level: f64, tier: &str, par_turns: f64, turns_taken: f64) -> FloorClearBonus {
    let safe_level = 1f64.max(nni(level));
    let base = FLOOR_CLEAR_BASE_PER_LEVEL * safe_level;
    let tier_mult = floor_tier_mult(tier);
    let tier_bonus = (base * tier_mult).floor();
    let turns_under_par = 0f64.max(nni(par_turns) - nni(turns_taken));
    let efficiency_bonus = turns_under_par * FLOOR_EFFICIENCY_PER_TURN_PER_LEVEL * safe_level;
    FloorClearBonus { tier_mult, turns_under_par, efficiency_bonus, total: tier_bonus + efficiency_bonus }
}

/// `calculateFloorClearScore(...).scoreGained`.
pub fn calculate_floor_clear_score(current_level_score: f64, streak_bonus: f64, floor_bonus: &FloorClearBonus, floor_tag: Option<&str>, objective_bonus: f64) -> f64 {
    let pre_boss = nni(current_level_score) + floor_bonus.total + nni(objective_bonus) + nni(streak_bonus);
    if floor_tag == Some("boss") { (pre_boss * BOSS_FLOOR_SCORE_MULTIPLIER).floor() } else { pre_boss }
}

pub struct FloorClearLevelResultInput<'a> {
    pub bonus_tags: &'a [String],
    pub featured_objective_completed: bool,
    pub featured_objective_id: Option<&'a str>,
    pub featured_objective_streak: f64,
    pub featured_objective_streak_bonus: f64,
    pub floor_bonus: &'a FloorClearBonus,
    pub level: f64,
    pub mistakes: f64,
    pub momentum_bonus: &'a FloorClearMomentumBonus,
    pub objective_bonus_score: f64,
    pub par_turns: f64,
    pub perfect: bool,
    pub play_score: f64,
    pub rating: &'a str,
    pub run: &'a RunState,
    pub score_gained: f64,
    pub turns_taken: f64,
}

/// `positive(run[key])`: the field as it stands when it is a number above zero, else left out.
fn positive_field(out: &mut Map<String, Value>, name: &str, value: Option<&Value>) {
    if let Some(v) = value.filter(|v| v.as_f64().is_some_and(|x| x > 0.0)) {
        out.insert(name.into(), v.clone());
    }
}

/// `createFloorClearLevelResult`: fields the TS leaves `undefined` are left out (JSON drops them).
pub fn create_floor_clear_level_result(i: FloorClearLevelResultInput) -> Map<String, Value> {
    let mut out = Map::new();
    out.insert("level".into(), json!(i.level));
    out.insert("scoreGained".into(), json!(i.score_gained));
    out.insert("rating".into(), json!(i.rating));
    out.insert("perfect".into(), json!(i.perfect));
    out.insert("mistakes".into(), json!(i.mistakes));
    if !i.bonus_tags.is_empty() {
        out.insert("bonusTags".into(), json!(crate::common::uniq(i.bonus_tags.iter().cloned())));
    }
    if i.objective_bonus_score > 0.0 {
        out.insert("objectiveBonusScore".into(), json!(i.objective_bonus_score));
    }
    if let Some(id) = i.featured_objective_id {
        out.insert("featuredObjectiveId".into(), json!(id));
        out.insert("featuredObjectiveCompleted".into(), json!(i.featured_objective_completed));
        out.insert("featuredObjectiveStreak".into(), json!(i.featured_objective_streak));
        if i.featured_objective_streak_bonus > 0.0 {
            out.insert("featuredObjectiveStreakBonus".into(), json!(i.featured_objective_streak_bonus));
        }
    }
    // `getFloorClearStatLevelResultFields`.
    let run = i.run;
    positive_field(&mut out, "bestChain", run.get("bestChainThisFloor"));
    positive_field(&mut out, "chunkBreaks", run.get("chunkBreaksThisFloor"));
    positive_field(&mut out, "chunkPairsBroken", run.get("chunkPairsBrokenThisFloor"));
    positive_field(&mut out, "feverBreaks", run.get("feverBreaksThisFloor"));
    positive_field(&mut out, "recallBonusScore", run.get("recallBonusScoreThisFloor"));
    positive_field(&mut out, "recallMatches", run.get("recallMatchesThisFloor"));
    positive_field(&mut out, "recallMistakes", run.get("recallMistakesThisFloor"));
    if i.momentum_bonus.momentum > 0.0 {
        out.insert("chainMomentumAtClear".into(), json!(i.momentum_bonus.momentum));
    }
    if i.momentum_bonus.tier != "none" {
        out.insert("momentumBonusTier".into(), json!(i.momentum_bonus.tier));
    }
    out.insert("parTurns".into(), json!(i.par_turns));
    out.insert("turnsTaken".into(), json!(i.turns_taken));
    out.insert("playScore".into(), json!(nni(i.play_score)));
    out.insert("floorBonus".into(), json!(i.floor_bonus.total));
    out.insert("floorBonusTierMult".into(), json!(i.floor_bonus.tier_mult));
    if i.floor_bonus.efficiency_bonus > 0.0 {
        out.insert("floorEfficiencyBonus".into(), json!(i.floor_bonus.efficiency_bonus));
    }
    let largest = run.nni("largestChunkScoreThisFloor");
    if largest > 0.0 {
        out.insert("largestBreakScore".into(), json!(largest));
    }
    out
}
