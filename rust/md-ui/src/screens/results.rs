//! The end of a run: the verdict and what next (`RunEndCinematic.tsx`), and the run in numbers behind Results
//! (`GameOverScreen.tsx`).

pub use super::run_end::{Best, RunEnd};
use super::table::draw_standings;
use super::{page, sheet, MenuPress, Press};
use crate::data::run_end_text::ACHIEVEMENTS;
use crate::text::Face;
use crate::ui::{danger, gold, ink, line, muted, style, Align, Rect, Ui};
use crate::Tr;

pub struct Results<'a> {
    pub end: &'a RunEnd,
    /// The numbers are open.
    pub record: bool,
    pub scroll: f32,
    /// Its key was copied, or could not be.
    pub copied: Option<bool>,
}

fn tone(end: &RunEnd) -> [u8; 4] {
    match end.reason.as_str() {
        "miss_budget" => danger(),
        "quit" => ink(),
        _ => gold(),
    }
}

fn score_line(tr: &Tr, end: &RunEnd) -> String {
    tr.f("{0} · Floor {1}", &[&tr.number(end.score), &end.floor.to_string()])
}

/// Draws the end of the run; returns how far it scrolls.
pub fn draw(ui: &mut Ui<Press>, tr: &Tr, results: &Results) -> f32 {
    if results.record { draw_record(ui, tr, results) } else { draw_verdict(ui, tr, results) }
}

fn draw_verdict(ui: &mut Ui<Press>, tr: &Tr, results: &Results) -> f32 {
    let end = results.end;
    sheet::dim(ui, 242);
    let w = (ui.w - 32.0).min(560.0);
    let x = (ui.w - w) / 2.0;
    let small = ui.short();
    let body = style(Face::Sans, if small { 14.0 } else { 16.0 }, ink());
    let mut words = end.cause.clone();
    if let Some(help) = &end.help {
        words = format!("{words} {help}");
    }
    if let Some(table) = &end.table {
        words = format!("{}. {words}", table.verdict(tr));
    }
    // The whole thing stands in the middle of the window when it fits.
    let lines = ui.line_count(body, w, &words) as f32;
    let (big, other) = if small { (44.0, 34.0) } else { (62.0, 48.0) };
    // A shared game's scores, their heading and note.
    let scores = end.table.as_ref().map_or(0.0, |table| table.seats.len() as f32 * 40.0 + 84.0);
    let tall = scores + 110.0 + lines * body.size * 1.5 + big + other * 2.0 + 48.0;
    let top = 44.0 + ((ui.h - 44.0 - tall) / 2.0).max(0.0) - results.scroll;
    ui.scrolled(0.0, ui.h);
    ui.text(ui.w / 2.0, 30.0 - results.scroll, style(Face::Body, 13.0, muted()).spaced(0.24), Align::Center, &tr.t("Expedition over").to_uppercase());
    ui.label(Rect::new(x, top, w, 40.0), style(Face::TitleItalic, 40.0, tone(end)), tr.t(end.verdict()));
    ui.text(ui.w / 2.0, top + 70.0, style(Face::Title, 25.0, gold()).spaced(0.06), Align::Center, &score_line(tr, end));
    let mut y = top + 100.0;
    if end.personal_best == Some(Best::Beaten) {
        ui.label(Rect::new(x, y - 12.0, w, 20.0), style(Face::TitleItalic, 22.0, gold()), tr.t("NEW RECORD!"));
        y += 28.0;
    }
    y = ui.paragraph(x, y, w, body, Align::Center, &words) + 6.0;
    if let Some(table) = &end.table {
        y = draw_standings(ui, tr, table, x, y - 14.0, w) + 22.0;
    }
    // The TypeScript has these two words in English only.
    let choices = [
        (tr.t("PLAY AGAIN"), Press::PlayAgain),
        ("REMATCH", if end.share_key.is_some() { Press::Rematch } else { Press::Nothing }),
        (tr.t("MAIN MENU"), Press::MainMenu),
        ("RESULTS", Press::Menu(MenuPress::Record(true))),
    ];
    let half = (w - 12.0) / 2.0;
    for (i, (name, press)) in choices.into_iter().enumerate() {
        // The first takes the whole width; the others stand two and one.
        let r = match i {
            0 => Rect::new(x, y, w, big),
            2 if end.share_key.is_none() => Rect::new(x, y + big + 6.0, w, other),
            1 | 2 => Rect::new(x + (i - 1) as f32 * (half + 12.0), y + big + 6.0, half, other),
            _ => Rect::new(x, y + big + other + 12.0, w, other),
        };
        if press == Press::Nothing {
            continue;
        }
        let lit = ui.press(r, press);
        let size = if i == 0 { big * 0.74 } else { other * 0.6 };
        ui.label(r, style(Face::TitleItalic, size, if lit { gold() } else { ink() }), name);
    }
    y += big + other * 2.0 + 24.0;
    ui.end_scrolled();
    (y + results.scroll - ui.h).max(0.0)
}

fn stat(ui: &mut Ui<Press>, r: Rect, name: &str, value: &str) {
    ui.stroke(r, 4.0, 1.0, page::hairline());
    let s = page::fitted(ui, style(Face::Body, 11.5, muted()).spaced(0.14), r.w - 20.0, &name.to_uppercase());
    ui.text(r.x + 10.0, r.y + 20.0, s, Align::Left, &name.to_uppercase());
    let s = page::fitted(ui, style(Face::Title, 26.0, gold()), r.w - 20.0, value);
    ui.text(r.x + 10.0, r.y + 48.0, s, Align::Left, value);
}

fn draw_record(ui: &mut Ui<Press>, tr: &Tr, results: &Results) -> f32 {
    let end = results.end;
    ui.fill(Rect::new(0.0, 0.0, ui.w, ui.h), crate::ui::page());
    let w = (ui.w - 32.0).min(760.0);
    let x = (ui.w - w) / 2.0;
    let head = if ui.short() { 56.0 } else { 76.0 };
    // A phone stands its four buttons two and two.
    let mut buttons = vec![
        (tr.t("Back"), Press::Menu(MenuPress::Record(false)), false),
        (tr.t("Main Menu"), Press::MainMenu, false),
        (tr.t("Rematch this board"), Press::Rematch, false),
        (tr.t("Play Again"), Press::PlayAgain, true),
    ];
    if end.share_key.is_none() {
        buttons.remove(2);
    }
    let across = if ui.narrow() { 2 } else { buttons.len() };
    let foot = 12.0 + buttons.len().div_ceil(across) as f32 * 52.0;

    let chrome = ui.out.len();
    ui.fill(Rect::new(0.0, 0.0, ui.w, head), crate::ui::page());
    ui.fill(Rect::new(0.0, ui.h - foot, ui.w, foot), crate::ui::page());
    let score = score_line(tr, end);
    let score_style = style(Face::Title, 22.0, gold());
    let score_w = ui.text(x + w, head - 18.0, score_style, Align::Right, &score);
    let s = page::fitted(ui, style(Face::TitleItalic, 32.0, tone(end)), w - score_w - 16.0, tr.t(end.verdict()));
    ui.text(x, head - 17.0, s, Align::Left, tr.t(end.verdict()));
    ui.rule(x, head - 1.0, w, line());
    ui.rule(x, ui.h - foot, w, line());
    let gap = 8.0;
    let each = (w - gap * (across as f32 - 1.0)) / across as f32;
    for (i, (name, press, main)) in buttons.into_iter().enumerate() {
        page::outlined(ui, Rect::new(x + (i % across) as f32 * (each + gap), ui.h - foot + 11.0 + (i / across) as f32 * 50.0, each, 42.0), name, Some(press), main);
    }

    let body = ui.out.len();
    ui.scrolled(head, ui.h - foot);
    let mut y = head + 6.0 - results.scroll;
    if let Some(table) = &end.table {
        y = page::prose(ui, x, y, w, &table.verdict(tr));
        y = draw_standings(ui, tr, table, x, y + 8.0, w);
    }
    y = page::prose(ui, x, y, w, &end.cause);
    if let Some(help) = &end.help {
        y = page::prose(ui, x, y, w, help);
    }
    for text in &end.lines {
        y = page::prose(ui, x, y, w, text);
    }
    match end.personal_best {
        Some(Best::Beaten) => y = page::prose(ui, x, y, w, tr.t("New personal best")),
        Some(Best::Matched) => y = page::prose(ui, x, y, w, tr.t("Matched your personal best")),
        None => {}
    }
    y += 16.0;
    let broke = match end.biggest_break {
        0 => tr.t("None yet").to_string(),
        1 => tr.t("1 pair").to_string(),
        n => tr.f("{0} pairs", &[&n.to_string()]),
    };
    let stats = [
        (tr.t("Best Streak"), end.best_streak.to_string()),
        (tr.t("Perfect Floors"), end.perfect_floors.to_string()),
        (tr.t("Largest Break"), broke),
        (tr.t("Best Score"), tr.number(end.best_score)),
    ];
    let columns = if ui.narrow() { 2 } else { 4 };
    let tile = (w - gap * (columns as f32 - 1.0)) / columns as f32;
    for (i, (name, value)) in stats.iter().enumerate() {
        stat(ui, Rect::new(x + (i % columns) as f32 * (tile + gap), y + (i / columns) as f32 * 68.0, tile, 60.0), name, value);
    }
    y += (4 / columns) as f32 * 68.0 + 8.0;
    if !end.earned.is_empty() {
        y = page::heading(ui, x, y, w, tr.t("New archive entries"));
        for (_, name, how) in ACHIEVEMENTS.iter().filter(|(id, ..)| end.earned.iter().any(|earned| earned == id)) {
            ui.text(x + 2.0, y + 24.0, style(Face::Title, 19.0, ink()), Align::Left, tr.t(name));
            let s = style(Face::BodyItalic, ui.reading(13.0), muted());
            y = ui.paragraph(x + 2.0, y + 44.0, w - 4.0, s, Align::Left, &tr.say(how)) - 6.0;
            ui.rule(x, y, w, page::soft_line());
        }
        y += 14.0;
    }
    y = page::heading(ui, x, y, w, tr.t("Run details"));
    y = page::prose(ui, x, y, w, tr.t("Classic descent: chain matches, keep a miss in the bank, and go as deep as you can."));
    y += 14.0;
    let mut at = x;
    for mark in &end.marks {
        let s = style(Face::Body, 13.0, ink());
        let mark_w = ui.text_width(s, mark) + 22.0;
        if at > x && at + mark_w > x + w {
            at = x;
            y += 36.0;
        }
        ui.stroke(Rect::new(at, y, mark_w, 28.0), 14.0, 1.0, page::hairline());
        ui.text(at + 11.0, y + 19.0, s, Align::Left, mark);
        at += mark_w + 8.0;
    }
    y += 32.0;
    y = page::prose(ui, x, y, w, tr.t(end.achievements_note)) + 18.0;
    if let Some(key) = &end.share_key {
        let words = match results.copied {
            None => tr.t("Copy"),
            Some(true) => tr.t("Copied"),
            Some(false) => tr.t("Could not copy"),
        };
        let left = page::outlined_to(ui, x + w, y, 42.0, words, Some(Press::Menu(MenuPress::Copy(key.clone()))), false);
        let s = page::fitted(ui, style(Face::Sans, 14.0, muted()), left - x - 14.0, key);
        ui.text(x + 2.0, y + 26.0, s, Align::Left, key);
        y += 58.0;
    }
    ui.end_scrolled();
    ui.under(chrome, body);
    (y + results.scroll - (ui.h - foot)).max(0.0)
}
