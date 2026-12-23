//! The Tutorial Hall (`TutorialHall.tsx`): the lessons by kind, and the frame round a lesson's practice board.

use super::archive::{self, Card, Frame};
use super::page::{fitted, outlined_to};
use super::{MenuPress, Press};
use crate::data::tutorial_text::{COMPLETE, ELEMENTS, LESSONS, NEXT_CARD, PRACTICE_NOTE, RESOLVING, TITLE};
use crate::data::Lesson;
use crate::text::Face;
use crate::ui::{gold, ink, line, muted, style, Align, Rect, Ui};
use crate::Tr;
use md_render::srgb;

const CATEGORIES: [&str; 4] = ["Essentials", "Elements", "Combinations", "Interactions"];

pub fn element_name<'t>(tr: &'t Tr, element: &str) -> &'t str {
    ELEMENTS.iter().find(|(id, ..)| *id == element).map_or("", |(_, name, _)| tr.t(name))
}

/// The list of lessons; `done` are those practised since the game opened.
pub fn draw_lessons(ui: &mut Ui<Press>, tr: &Tr, section: &str, done: &[&str], listing: bool, scroll: f32) -> f32 {
    let current = CATEGORIES.into_iter().find(|c| *c == section).unwrap_or(CATEGORIES[0]);
    let of = |category: &'static str| LESSONS.iter().filter(move |lesson| lesson.category == category);
    let frame = Frame {
        title: TITLE,
        note: tr.t(PRACTICE_NOTE).to_string(),
        sections: CATEGORIES.iter().map(|c| (*c, tr.t(c).to_string(), of(c).count().to_string())).collect(),
        current,
        listing,
        scroll,
    };
    let cards = of(current)
        .map(|lesson| {
            let elements = lesson.elements.iter().map(|e| element_name(tr, e)).collect::<Vec<_>>().join(" + ");
            let practised = done.contains(&lesson.id);
            let taps = (lesson.steps.len() * 2).to_string();
            Card {
                kicker: elements,
                title: tr.say(lesson.title),
                words: if current == "Combinations" { String::new() } else { tr.say(lesson.outcome) },
                status: if practised { tr.t("✓ Practised").trim_start_matches("✓ ").to_string() } else { tr.f("{0} guided taps", &[&taps]) },
                lit: practised,
                press: Some(Press::Menu(MenuPress::Lesson(lesson.id))),
            }
        })
        .collect();
    archive::frame(ui, tr, &frame, |ui, x, y, w| archive::cards(ui, x, y, w, 230.0, cards))
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Phase {
    Select,
    Resolve,
    Result,
    Complete,
}

/// A lesson as it stands.
pub struct Guide<'a> {
    pub lesson: &'static Lesson,
    pub step: usize,
    /// One card of the pair is up.
    pub second: bool,
    pub phase: Phase,
    /// Another card was pressed than the one shown.
    pub strayed: bool,
    pub combo: u32,
    /// The element being matched in a row, and how often.
    pub streak: Option<(&'a str, u32)>,
    /// What the step's reaction did, when there was one.
    pub reaction: Option<String>,
    /// The card to press.
    pub target: Option<Rect>,
}

/// Where the practice board lies.
pub fn lesson_area(ui: &Ui<Press>) -> Rect {
    let (top, bottom) = if ui.short() { (58.0, 66.0) } else { (118.0, 120.0) };
    let side = if ui.narrow() || ui.short() { 12.0 } else { 120.0 };
    Rect::new(side, top, ui.w - side * 2.0, (ui.h - top - bottom).max(1.0))
}

pub fn draw_lesson(ui: &mut Ui<Press>, tr: &Tr, guide: &Guide) {
    let small = ui.short();
    let area = lesson_area(ui);
    let w = (ui.w - 24.0).min(1152.0);
    let x = (ui.w - w) / 2.0;
    ui.fill(Rect::new(0.0, 0.0, ui.w, if small { 48.0 } else { 100.0 }), srgb(10, 11, 14, 190));
    let (button_y, button_h) = if small { (6.0, 36.0) } else { (12.0, 40.0) };
    let left = outlined_to(ui, x + w, button_y, button_h, tr.t("Lessons"), Some(Press::Back), false);
    let restart = Some(Press::Menu(MenuPress::Lesson(guide.lesson.id)));
    let left = if small { outlined_to(ui, left - 8.0, button_y, button_h, tr.t("Restart"), restart.clone(), false) } else { left };
    let title = tr.say(guide.lesson.title);
    let row = if small { x + w * 0.36 } else { x };
    let room = if small { row - x } else { left - x } - 12.0;
    let s = fitted(ui, style(Face::Title, if small { 22.0 } else { 30.0 }, ink()), room, &title);
    ui.text(x, if small { 31.0 } else { 43.0 }, s, Align::Left, &title);

    // The steps, and what the chain has come to.
    let cy = if small { 24.0 } else { 78.0 };
    let mut at = row;
    for i in 0..guide.lesson.steps.len() {
        let done = i < guide.step || guide.phase == Phase::Complete;
        let r = Rect::new(at, cy - 12.0, 24.0, 24.0);
        if done {
            ui.round(r, 12.0, srgb(225, 173, 102, 60));
        }
        ui.stroke(r, 12.0, 1.0, if done || i == guide.step { gold() } else { line() });
        ui.label(r, style(Face::Body, 13.0, if done || i == guide.step { gold() } else { muted() }), &(i + 1).to_string());
        at += 30.0;
    }
    let mut chain = format!("{} {}", tr.t("Combo"), guide.combo);
    if let Some((element, links)) = guide.streak {
        chain = format!("{chain} · {} ×{links}", element_name(tr, element));
    }
    let end = if small { left } else { outlined_to(ui, x + w, 60.0, 34.0, tr.t("Restart"), restart, false) };
    let s = fitted(ui, style(Face::Body, 14.0, ink()), (end - at - 20.0).max(20.0), &chain);
    ui.text(at + 8.0, cy + 5.0, s, Align::Left, &chain);

    if let Some(card) = guide.target {
        ui.stroke(card.inset(-5.0), 8.0, 3.0, gold());
        let words = tr.t(if guide.second { "Now here" } else { "Tap here" });
        let s = style(Face::Body, 13.0, srgb(20, 16, 10, 255));
        let wide = ui.text_width(s, words) + 18.0;
        let tag = Rect::new((card.cx() - wide / 2.0).clamp(4.0, ui.w - wide - 4.0), (card.y - 32.0).max(area.y - 26.0), wide, 22.0);
        ui.round(tag, 11.0, gold());
        ui.label(tag, s, words);
    }

    let (_, instruction, result) = guide.lesson.steps[guide.step.min(guide.lesson.steps.len() - 1)];
    let words = match guide.phase {
        Phase::Complete => tr.t(COMPLETE).to_string(),
        Phase::Result => guide.reaction.as_ref().map_or_else(|| tr.say(result), |did| format!("{}: {did}.", tr.say(guide.lesson.title))),
        _ if guide.strayed => tr.t("Try the highlighted card.").to_string(),
        Phase::Resolve => tr.t(RESOLVING).to_string(),
        Phase::Select if guide.second => tr.t(NEXT_CARD).to_string(),
        Phase::Select => tr.say(instruction),
    };
    let foot = area.bottom() + 10.0;
    ui.fill(Rect::new(0.0, foot, ui.w, ui.h - foot), srgb(10, 11, 14, 205));
    ui.rule(0.0, foot, ui.w, line());
    let button = match guide.phase {
        Phase::Result if guide.step + 1 == guide.lesson.steps.len() => Some((tr.t("Finish lesson"), MenuPress::LessonNext)),
        Phase::Result => Some((tr.t("Next step"), MenuPress::LessonNext)),
        Phase::Complete => Some((tr.t("Choose a lesson"), MenuPress::LessonNext)),
        _ => None,
    };
    let mut right = x + w;
    if let Some((name, press)) = button {
        right = outlined_to(ui, x + w, if small { foot + 8.0 } else { ui.h - 58.0 }, 40.0, name, Some(Press::Menu(press)), true);
    }
    // On a phone held upright the words stand over the button.
    let room = if small || !ui.narrow() { right - x - 16.0 } else { w };
    let s = style(Face::Body, if small { 14.0 } else { 16.0 }, ink());
    ui.paragraph(x, foot + if small { 24.0 } else { 28.0 }, room, s, Align::Left, &words);
}
