//! The day's descent and the week's trial as the save keeps them (`daily-seed.ts`): which days a key names, and what the
//! record adds up to. A day's key is `20261223`, a week's `2026W52`, both UTC.

use md_platform::model::{TrialDay, TrialRecord};
use md_platform::SaveData;

/// Days since 1970 of a date, and back (Howard Hinnant's algorithms).
fn days_of(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let doy = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

/// (year, month, day)
pub fn date_of(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let (era, doe) = (z.div_euclid(146_097), z.rem_euclid(146_097));
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(month <= 2), month, doy - (153 * mp + 2) / 5 + 1)
}

pub fn is_week(key: &str) -> bool {
    key.contains('W')
}

/// The day a key names, or its week's Monday, in days since 1970.
pub fn first_day(key: &str) -> Option<i64> {
    let number = |part: Option<&str>| part?.parse::<i64>().ok();
    let year = number(key.get(..4))?;
    if is_week(key) {
        let fourth = days_of(year, 1, 4);
        // 1970 began on a Thursday.
        return Some(fourth - (fourth + 3).rem_euclid(7) + (number(key.get(5..))? - 1) * 7);
    }
    Some(days_of(year, number(key.get(4..6))?, number(key.get(6..))?))
}

/// What the record comes to (`summarizeDailyRecord`).
#[derive(Debug, Default, PartialEq)]
pub struct Summary {
    pub played: u32,
    /// Days or weeks in a row, up to this one or the last.
    pub in_a_row: u32,
    pub best: Option<f64>,
}

fn record<'s>(save: &'s SaveData, key: &str) -> Option<&'s TrialRecord> {
    let stats = &save.player_stats;
    if is_week(key) { stats.weekly_trial.as_ref() } else { stats.daily_seed.as_ref() }
}

/// The counted attempt at this day or week, once it is spent.
pub fn attempt<'s>(save: &'s SaveData, key: &str) -> Option<&'s TrialDay> {
    record(save, key)?.days.iter().find(|day| day.date_key == key)
}

pub fn summary(save: &SaveData, now: &str) -> Summary {
    let Some(record) = record(save, now) else { return Summary::default() };
    let step = if is_week(now) { 7 } else { 1 };
    let apart = |from: &str, to: &str| Some((first_day(to)? - first_day(from)?) / step);
    let mut row = 0;
    for (i, day) in record.days.iter().enumerate() {
        row = if i > 0 && apart(&record.days[i - 1].date_key, &day.date_key) == Some(1) { row + 1 } else { 1 };
    }
    let goes_on = record.days.last().and_then(|day| apart(&day.date_key, now)).is_some_and(|gap| (0..=1).contains(&gap));
    let best = record.days.iter().filter(|day| day.ended && day.assisted != Some(true)).map(|day| day.score.0).reduce(f64::max);
    Summary { played: record.days_played.0 as u32, in_a_row: if goes_on { row } else { 0 }, best }
}

#[cfg(test)]
mod tests {
    use super::*;
    use md_platform::trials::{daily_date_key_utc, weekly_week_key_utc};

    /// The keys md-platform makes (compared with the TypeScript) name the days they were made on.
    #[test]
    fn a_key_names_its_own_day_and_week() {
        for day in 0..30_000_i64 {
            let ms = day as f64 * 86_400_000.0;
            assert_eq!(first_day(&daily_date_key_utc(ms)), Some(day));
            let monday = first_day(&weekly_week_key_utc(ms)).unwrap();
            assert!((0..7).contains(&(day - monday)), "{day}");
            assert_eq!((monday + 3).rem_euclid(7), 0);
            let (y, m, d) = date_of(day);
            assert_eq!(format!("{y:04}{m:02}{d:02}"), daily_date_key_utc(ms));
        }
    }

    #[test]
    fn days_in_a_row_run_up_to_today_or_yesterday() {
        let day = |key: &str, score: f64, ended: bool| serde_json::json!({ "dateKey": key, "rulesVersion": 127, "score": score, "floor": 3, "ended": ended });
        let days = [day("20261228", 900.0, true), day("20261230", 50.0, true), day("20261231", 70.0, true), day("20270101", 0.0, false)];
        let save = SaveData::from_unknown(&serde_json::json!({ "schemaVersion": 1, "playerStats": { "dailySeed": { "daysPlayed": 9, "days": days } } }));
        assert_eq!(summary(&save, "20270101"), Summary { played: 9, in_a_row: 3, best: Some(900.0) });
        assert_eq!(summary(&save, "20270102").in_a_row, 3);
        assert_eq!(summary(&save, "20270103").in_a_row, 0);
        assert_eq!(summary(&save, "2026W53"), Summary::default());
    }
}
