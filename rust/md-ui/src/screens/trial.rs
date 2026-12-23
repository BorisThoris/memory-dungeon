//! What is said about the day's descent, the week's trial and the challenges (`dailySeedCopy.ts`, `trialsCopy.ts`), and a
//! setup in words.

use crate::data::setup_text::{DATES, DEPTHS, KITS};
use crate::trial_model::{date_of, first_day, is_week, summary};
use crate::Tr;
use md_platform::run_start::ClassicSetup;
use md_platform::trials::Modifier;
use md_platform::SaveData;

/// The day in the language's own long form, or the week from its Monday to its Sunday.
pub fn date(tr: &Tr, key: &str) -> String {
    let dates = DATES.iter().find(|d| d.language == tr.language).unwrap_or(&DATES[1]);
    let say = |days: i64, months: &[&str; 12]| {
        let (year, month, day) = date_of(days);
        months[month as usize - 1].replace("{0}", &day.to_string()).replace("{1}", &year.to_string())
    };
    match first_day(key) {
        Some(monday) if is_week(key) => format!("{} – {}", say(monday, &dates.short), say(monday + 6, &dates.short)),
        Some(day) => say(day, &dates.long),
        None => key.into(),
    }
}

pub fn title<'t>(tr: &'t Tr, key: &str) -> &'t str {
    if is_week(key) { tr.t("This week's trial") } else { tr.t("Today's descent") }
}

/// The record in a line: how often it was played, the best score, the days in a row. None before the first.
pub fn record(tr: &Tr, save: &SaveData, key: &str) -> Option<String> {
    let sum = summary(save, key);
    if sum.played == 0 {
        return None;
    }
    let best = sum.best.map_or(String::new(), |best| tr.f(" · best {0}", &[&tr.number(best)]));
    if is_week(key) {
        let now = crate::trial_model::attempt(save, key).filter(|week| week.ended);
        let now = now.map_or(String::new(), |week| tr.f(" · this week {0}", &[&tr.number(week.score.0)]));
        return Some(tr.f("Weekly trial: {0}{1}{2}", &[&tr.plural(sum.played.into(), "{0} week played", "{0} weeks played"), &best, &now]));
    }
    let row = if sum.in_a_row < 2 { String::new() } else { format!(" · {}", tr.plural(sum.in_a_row.into(), "{0} day in a row", "{0} days in a row")) };
    Some(tr.f("Today's descent: {0}{1}{2}", &[&tr.plural(sum.played.into(), "{0} day played", "{0} days played"), &best, &row]))
}

pub fn kit_name<'t>(tr: &'t Tr, id: &str) -> &'t str {
    KITS.iter().find(|kit| kit.id == id).map_or("", |kit| tr.t(kit.name))
}

pub fn depth_name(depth: f64) -> &'static str {
    DEPTHS.get((depth as usize).wrapping_sub(1)).map_or("", |rung| rung.0)
}

/// (its name, what it does)
pub fn modifier(tr: &Tr, modifier: Modifier) -> (String, String) {
    match modifier {
        Modifier::Kit(id) => (kit_name(tr, id).into(), KITS.iter().find(|kit| kit.id == id).map_or("", |kit| tr.t(kit.words)).into()),
        Modifier::Rule("scholar") => (tr.t("Scholar vow").into(), tr.t("No shuffle all run.").into()),
        Modifier::Rule("pin_vow") => (tr.t("Pin vow").into(), tr.t("Ten pins for the whole run.").into()),
        Modifier::Rule(_) => (tr.t("Wild").into(), tr.t("A joker card, and the chaotic mutators on every floor.").into()),
        Modifier::Depth(depth) => {
            (tr.f("Depth {0}: {1}", &[&depth.to_string(), tr.t(depth_name(depth))]), tr.t("Every Depth rung up to this one is in play.").into())
        }
    }
}

/// A setup in words, one a choice (`describeClassicRunSetup`).
pub fn setup(tr: &Tr, setup: &ClassicSetup) -> Vec<String> {
    let mut words = Vec::new();
    for (on, name) in [
        (setup.scholar, tr.t("Scholar vow")),
        (setup.pin_vow, tr.t("Pin vow")),
        (setup.wild, tr.t("Wild")),
        (setup.calm, tr.t("Calm")),
        (setup.unrecorded, tr.t("Unrecorded")),
    ] {
        if on {
            words.push(name.to_string());
        }
    }
    if setup.depth > 0.0 {
        words.push(tr.f("Depth {0}", &[&setup.depth.to_string()]));
    }
    words.extend(setup.kit.as_deref().map(|id| kit_name(tr, id).to_string()));
    words
}
