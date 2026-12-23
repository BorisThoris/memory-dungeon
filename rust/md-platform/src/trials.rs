//! `daily-seed.ts` and `trial-modifiers.ts`: the day's descent and the week's trial. Each is a share key everyone gets,
//! and the first attempt at it is the one that counts.

use md_core::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use serde_json::{json, Value};

use crate::js::num;
use crate::normalize::{normalize_trial_record, normalize_unknown_save_data, trial_period_of, TrialPeriod};
use crate::share_key::ShareKey;

pub use crate::normalize::{daily_date_key_utc, weekly_week_key_utc};

/// The first day that carries a modifier.
const DAILY_MODIFIERS_FROM: &str = "20261219";

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Modifier {
    Kit(&'static str),
    /// A share key's variant: Wild, or a vow.
    Rule(&'static str),
    Depth(f64),
}

/// Fixed lists the draws read (`TRIAL_KITS`, `TRIAL_RULES`, `WEEKLY_TRIAL_DEPTHS`): append only, whatever else ships.
const KITS: [&str; 5] = ["seer", "sapper", "purse", "gilded", "spare"];
const RULES: [&str; 3] = ["wild", "scholar", "pin_vow"];
const WEEKLY_DEPTHS: [f64; 4] = [0.0, 1.0, 2.0, 3.0];

fn period(key: &str) -> Option<TrialPeriod> {
    trial_period_of(Some(&key.into()))
}

pub(crate) fn is_day(key: &str) -> bool {
    period(key) == Some(TrialPeriod::Day)
}

/// `trialModifiers`: the week's kit, rule and perhaps Depth; the day's one modifier.
pub fn trial_modifiers(key: &str) -> Vec<Modifier> {
    let roll = |salt: &str| mulberry(hash_string_to_seed(&format!("{salt}{key}")));
    match period(key) {
        Some(TrialPeriod::Week) => {
            let mut rng = roll("memory-dungeon:weekly:v1:modifiers:");
            let kit = KITS[pick_rng_index(&mut rng, KITS.len())];
            let rule = RULES[pick_rng_index(&mut rng, RULES.len())];
            let depth = WEEKLY_DEPTHS[pick_rng_index(&mut rng, WEEKLY_DEPTHS.len())];
            let mut set = vec![Modifier::Kit(kit), Modifier::Rule(rule)];
            if depth > 0.0 {
                set.push(Modifier::Depth(depth));
            }
            set
        }
        Some(TrialPeriod::Day) if key >= DAILY_MODIFIERS_FROM => {
            let pool: Vec<Modifier> = KITS.map(Modifier::Kit).into_iter().chain(RULES.map(Modifier::Rule)).chain([Modifier::Depth(1.0)]).collect();
            vec![pool[pick_rng_index(&mut roll("memory-dungeon:daily:v1:modifier:"), pool.len())]]
        }
        _ => Vec::new(),
    }
}

/// `trialShareKey`: the run a day (`YYYYMMDD`) or a week (`YYYYWww`) deals.
pub fn trial_share_key(key: &str, rules_version: f64) -> ShareKey {
    let salt = if period(key) == Some(TrialPeriod::Week) { "weekly" } else { "daily" };
    let seed = hash_string_to_seed(&format!("memory-dungeon:{salt}:v1:{key}")) & 0x7fff_ffff;
    let mut dealt = ShareKey { variant: "classic", rules_version, seed: f64::from(seed.max(1)), camp: None, depth: 0.0, bans: Vec::new(), kit: None };
    for modifier in trial_modifiers(key) {
        match modifier {
            Modifier::Kit(kit) => dealt.kit = Some(kit),
            Modifier::Rule(variant) => dealt.variant = variant,
            Modifier::Depth(depth) => dealt.depth = depth,
        }
    }
    dealt
}

fn field(period: TrialPeriod) -> &'static str {
    if period == TrialPeriod::Week { "weeklyTrial" } else { "dailySeed" }
}

/// The record a key writes to, read back whole.
fn record_of(save: &Value, period: TrialPeriod) -> Value {
    normalize_trial_record(save["playerStats"].get(field(period)), period)
}

fn day_at(record: &Value, key: &str) -> Option<usize> {
    record["days"].as_array()?.iter().position(|day| day["dateKey"] == key)
}

/// `dailyAttemptUsed`: this profile has already started the counted attempt.
pub fn attempt_used(save: &Value, key: &str) -> bool {
    period(key).is_some_and(|period| day_at(&record_of(save, period), key).is_some())
}

/// `recordDailyAttemptStart`: the attempt is spent as it starts.
pub fn record_attempt_start(save: &Value, key: &str, rules_version: f64) -> Value {
    let Some(period) = period(key).filter(|_| !attempt_used(save, key)) else { return save.clone() };
    let mut record = record_of(save, period);
    record["daysPlayed"] = num(record["daysPlayed"].as_f64().unwrap_or(0.0) + 1.0);
    if let Some(days) = record["days"].as_array_mut() {
        days.push(json!({ "dateKey": key, "rulesVersion": rules_version, "score": 0, "floor": 0, "ended": false }));
    }
    let mut next = save.clone();
    next["playerStats"][field(period)] = record;
    normalize_unknown_save_data(&next)
}

/// `recordDailyAttemptEnd`: how the counted attempt went, written once.
pub(crate) fn record_attempt_end(save: &mut Value, key: &str, score: f64, floor: f64, assisted: bool, warden_felled: bool) {
    let Some(period) = period(key) else { return };
    let mut record = record_of(save, period);
    let Some(at) = day_at(&record, key).filter(|at| record["days"][*at]["ended"] != true) else { return };
    let day = &mut record["days"][at];
    day["score"] = num(score);
    day["floor"] = num(floor);
    day["ended"] = true.into();
    if assisted {
        day["assisted"] = true.into();
    }
    if warden_felled {
        day["wardenFelled"] = true.into();
    }
    save["playerStats"][field(period)] = record;
}
