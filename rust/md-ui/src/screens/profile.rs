//! The Profile (`ProfileScreen.tsx`): the save's level and marks, its goals, and the runs it has kept.

use super::archive::{self, Card, Frame};
use super::page::{self, fitted};
use super::{trial, MenuPress, Press};
use crate::archive_model::{self as model, Metric, Reach};
use crate::text::Face;
use crate::ui::{gold, ink, line, muted, style, Align, Rect, Ui};
use crate::Tr;
use md_platform::SaveData;

pub struct Profile<'a> {
    pub save: &'a SaveData,
    pub section: &'a str,
    pub listing: bool,
    pub scroll: f32,
    /// The key last copied, and whether it was.
    pub copied: Option<(&'a str, bool)>,
    /// Today's and this week's keys, for the record of each.
    pub trials: [&'a str; 2],
}

const VIEWS: [(&str, &str); 4] = [("progress", "In progress"), ("runs", "Recent runs"), ("records", "By mode"), ("trends", "Over time")];

fn card(title: String, words: String, status: String, lit: bool) -> Card {
    Card { kicker: String::new(), title, words, status, lit, press: None }
}

fn view(tr: &Tr, save: &SaveData, view: &str, copied: Option<(&str, bool)>) -> (Vec<Card>, &'static str) {
    let runs = &save.run_history;
    match view {
        "runs" => {
            let best = runs.iter().map(|run| run.total_score.0).fold(0.0, f64::max);
            let cards = runs
                .iter()
                .map(|run| {
                    let mut marks = Vec::new();
                    if best > 0.0 && run.total_score.0 == best {
                        marks.push(tr.t("Best"));
                    }
                    if run.assisted == Some(true) {
                        marks.push(tr.t("Assisted"));
                    }
                    // The day as the save has it, in UTC.
                    let day = run.ended_at_iso.get(..10).unwrap_or("");
                    // A run is pressed to copy its key.
                    let key = run.share_key.as_deref();
                    marks.extend(key.map(|key| match copied.filter(|(done, _)| *done == key) {
                        None => tr.t("Copy"),
                        Some((_, true)) => tr.t("Copied"),
                        Some((_, false)) => tr.t("Failed"),
                    }));
                    let status = std::iter::once(day).chain(marks).filter(|part| !part.is_empty()).collect::<Vec<_>>().join(" · ");
                    let result = tr.f("Floor {0} · {1}", &[&run.highest_level.0.to_string(), &tr.number(run.total_score.0)]);
                    Card { press: key.map(|key| Press::Menu(MenuPress::Copy(key.into()))), ..card(tr.t(&run.mode).to_string(), result, status, true) }
                })
                .collect();
            (cards, "Finished runs are recorded here.")
        }
        "records" => {
            let cards = model::mode_records(runs)
                .into_iter()
                .map(|record| {
                    let mut words = tr.f("{0} · floor {1}", &[&tr.number(record.score), &record.floor.to_string()]);
                    if record.best_chain > 0 {
                        words = format!("{words} · {}", tr.f("Chain ×{0}", &[&record.best_chain.to_string()]));
                    }
                    if record.biggest_break > 0 {
                        words = format!("{words} · {}", tr.f("chunk of {0}", &[&record.biggest_break.to_string()]));
                    }
                    card(tr.t(&record.mode).to_string(), words, tr.plural(record.runs.into(), "{0} run", "{0} runs"), true)
                })
                .collect();
            (cards, "A record appears here for each mode you finish a run in.")
        }
        _ => {
            let cards = model::goals(save)
                .into_iter()
                .map(|goal| {
                    let status = format!("{} · {}/{}", tr.t(goal.status), goal.now, goal.target);
                    Card { kicker: tr.t(goal.kind).to_string(), ..card(tr.t(goal.name).to_string(), String::new(), status, goal.now == goal.target) }
                })
                .collect();
            (cards, "Play a run to start tracking progress here.")
        }
    }
}

fn shown(tr: &Tr, metric: Metric, value: f64) -> String {
    match metric {
        Metric::MatchRate => format!("{}%", (value * 100.0 + 0.5).floor()),
        Metric::Score => tr.number((value + 0.5).floor()),
        _ => ((value * 10.0 + 0.5).floor() / 10.0).to_string(),
    }
}

/// The four figures over the runs kept, each with its line of dots.
fn trends(ui: &mut Ui<Press>, tr: &Tr, save: &SaveData, x: f32, y: f32, w: f32) -> f32 {
    let (trends, runs) = model::trends(&save.run_history);
    if runs == 0 {
        return page::prose(ui, x, y, w, tr.t("Finish a run to see it here, beside the runs that follow."));
    }
    let columns = if w > 640.0 { 2 } else { 1 };
    let each = (w - 10.0 * (columns as f32 - 1.0)) / columns as f32;
    let (h, step) = (154.0, 164.0);
    for (i, trend) in trends.iter().enumerate() {
        let r = Rect::new(x + (i % columns) as f32 * (each + 10.0), y + (i / columns) as f32 * step, each, h);
        ui.stroke(r, 4.0, 1.0, page::hairline());
        let (name, hint) = match trend.metric {
            Metric::Floor => (tr.t("Floor reached"), tr.t("The deepest floor of each run")),
            Metric::Score => (tr.t("Score"), tr.t("Each run's final score")),
            Metric::MatchRate => (tr.t("Match rate"), tr.t("Share of turns that made a match")),
            Metric::BestChain => (tr.t("Best chain"), tr.t("The longest chain in each run")),
        };
        let inner = each - 28.0;
        let used = ui.text(r.x + 14.0, r.y + 28.0, style(Face::Title, 20.0, ink()), Align::Left, name);
        let s = fitted(ui, style(Face::BodyItalic, 13.0, muted()), (inner - used - 12.0).max(20.0), hint);
        ui.text(r.right() - 14.0, r.y + 28.0, s, Align::Right, hint);
        let known: Vec<f64> = trend.points.iter().flatten().copied().collect();
        if known.is_empty() {
            let s = style(Face::Body, 13.0, muted());
            ui.paragraph(r.x + 14.0, r.y + 58.0, inner, s, Align::Left, tr.t("Recorded from this version on; finish a run to start it."));
            continue;
        }
        let (low, high) = known.iter().fold((f64::MAX, f64::MIN), |(low, high), n| (low.min(*n), high.max(*n)));
        let (top, tall) = (r.y + 46.0, 46.0);
        ui.rule(r.x + 14.0, top + tall + 4.0, inner, page::soft_line());
        let place = |at: usize, value: f64| {
            let across = if trend.points.len() > 1 { at as f32 / (trend.points.len() - 1) as f32 } else { 0.5 };
            let up = if high > low { ((value - low) / (high - low)) as f32 } else { 0.5 };
            (r.x + 18.0 + across * (inner - 8.0), top + (1.0 - up) * tall)
        };
        let mut before: Option<(f32, f32)> = None;
        for (at, value) in trend.points.iter().enumerate() {
            let Some((px, py)) = value.map(|value| place(at, value)) else {
                before = None;
                continue;
            };
            // The line between two runs, in small steps.
            if let Some((fx, fy)) = before {
                let steps = ((px - fx).hypot(py - fy) / 1.5).ceil().max(1.0);
                for i in 0..steps as usize {
                    let t = i as f32 / steps;
                    ui.fill(Rect::new(fx + (px - fx) * t - 0.6, fy + (py - fy) * t - 0.6, 1.2, 1.2), line());
                }
            }
            ui.round(Rect::new(px - 2.5, py - 2.5, 5.0, 5.0), 2.5, gold());
            before = Some((px, py));
        }
        let say = |value: f64| shown(tr, trend.metric, value);
        let stats = tr.f("Latest {0} · average {1} · best {2}", &[&say(trend.latest), &say(trend.average), &say(trend.best)]);
        let s = fitted(ui, style(Face::Body, 13.5, ink()), inner, &stats);
        ui.text(r.x + 14.0, r.y + 120.0, s, Align::Left, &stats);
        let compared = match trend.comparison {
            Some((size, recent, earlier)) => tr.f("Last {0} runs: {1} · the {2} before: {3}", &[&size.to_string(), &say(recent), &size.to_string(), &say(earlier)]),
            None => tr.t("Four runs or more show the last runs beside the ones before.").to_string(),
        };
        let s = fitted(ui, style(Face::Body, 12.5, muted()), inner, &compared);
        ui.text(r.x + 14.0, r.y + 140.0, s, Align::Left, &compared);
    }
    y + trends.len().div_ceil(columns) as f32 * step
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, page: &Profile) -> f32 {
    let save = page.save;
    let sharp = match model::sharp_floors(save) {
        0 => tr.t("no Sharp floor yet").to_string(),
        n => tr.plural(n.into(), "{0} Sharp floor", "{0} Sharp floors"),
    };
    let level = model::level(save).to_string();
    let honors = [model::honors_earned(save).to_string(), model::honors_total().to_string()];
    let current = VIEWS.iter().find(|v| v.0 == page.section).unwrap_or(&VIEWS[0]).0;
    let frame = Frame {
        title: "Profile",
        note: tr.f("Level {0} · {1} of {2} honors · {3} · stored on this device only.", &[&level, &honors[0], &honors[1], &sharp]),
        sections: VIEWS.iter().map(|(id, name)| (*id, tr.t(name).to_string(), String::new())).collect(),
        current,
        listing: page.listing,
        scroll: page.scroll,
    };
    archive::frame(ui, tr, &frame, |ui, x, y, w| {
        let deepest = save.player_stats.descent.as_ref().filter(|d| d.deepest_act_id.is_some()).map_or(tr.t("None").to_string(), |d| d.deepest_floor.0.to_string());
        let facts = [
            (tr.t("Profile level"), level),
            (tr.t("Honor marks"), model::honor_marks(save).to_string()),
            (tr.t("Best score"), tr.number(save.best_score.0)),
            (tr.t("Title"), model::worn(save, "title").map_or(tr.t("None").to_string(), |item| tr.say(item.label))),
            (tr.t("Recent runs kept"), save.run_history.len().to_string()),
            (tr.t("Deepest floor"), deepest),
        ];
        let columns = if w > 900.0 { 6 } else if w > 520.0 { 3 } else { 2 };
        let each = w / columns as f32;
        for (i, (name, value)) in facts.iter().enumerate() {
            let (left, top) = (x + (i % columns) as f32 * each, y + (i / columns) as f32 * 56.0);
            let s = fitted(ui, style(Face::Body, 11.5, muted()).spaced(0.12), each - 12.0, &name.to_uppercase());
            ui.text(left, top + 14.0, s, Align::Left, &name.to_uppercase());
            let s = fitted(ui, style(Face::Title, 24.0, gold()), each - 12.0, value);
            ui.text(left, top + 40.0, s, Align::Left, value);
        }
        let mut y = y + facts.len().div_ceil(columns) as f32 * 56.0 + 4.0;
        let tiers = model::tiers(save);
        let columns = if w > 640.0 { 4 } else { 2 };
        let each = (w - 8.0 * (columns as f32 - 1.0)) / columns as f32;
        for (i, (level, name, reach)) in tiers.iter().enumerate() {
            let r = Rect::new(x + (i % columns) as f32 * (each + 8.0), y + (i / columns) as f32 * 58.0, each, 50.0);
            let here = *reach == Reach::Current;
            ui.stroke(r, 4.0, 1.0, if here { gold() } else { page::hairline() });
            let name = format!("{} {level} · {}", tr.t("Lv"), tr.t(name));
            let s = fitted(ui, style(Face::Title, 17.0, if matches!(reach, Reach::Ahead(_)) { muted() } else { ink() }), each - 20.0, &name);
            ui.text(r.x + 10.0, r.y + 21.0, s, Align::Left, &name);
            let words = match reach {
                Reach::Current => tr.t("Current").to_string(),
                Reach::Reached => tr.t("Reached").to_string(),
                Reach::Ahead(marks) => tr.f("{0} honor marks", &[&marks.to_string()]),
            };
            let s = fitted(ui, style(Face::Body, 12.5, if here { gold() } else { muted() }), each - 20.0, &words);
            ui.text(r.x + 10.0, r.y + 40.0, s, Align::Left, &words);
        }
        y += tiers.len().div_ceil(columns) as f32 * 58.0 + 6.0;
        if let Some(goal) = model::goals(save).iter().find(|goal| goal.now < goal.target && !goal.words.is_empty()) {
            y = page::prose(ui, x, y, w, &format!("{}: {}. {}", tr.t("Next goal"), tr.t(goal.name), tr.t(goal.words))) + 14.0;
        }
        for line in page.trials.iter().filter_map(|key| trial::record(tr, save, key)) {
            y = page::prose(ui, x, y - 8.0, w, &line) + 8.0;
        }
        if current == "trends" {
            return trends(ui, tr, save, x, y, w);
        }
        let (cards, none) = view(tr, save, current, page.copied);
        if cards.is_empty() { page::prose(ui, x, y, w, tr.t(none)) } else { archive::cards(ui, x, y, w, 230.0, cards) }
    })
}
