//! The title page (`MainMenu.tsx`): the name on one side, the contents on the other; one column on a phone.

use super::page::fitted;
use super::{Page, Press};
use crate::text::Face;
use crate::ui::{faint, gold, ink, line, muted, page, style, Align, Rect, Ui};
use crate::Tr;
use md_render::srgb;

pub struct Menu {
    pub level: u32,
    pub best_score: f64,
    /// The last run's deepest floor.
    pub last_floor: Option<u32>,
    /// A run put down mid-way: its floor and score.
    pub waiting: Option<(u32, f64)>,
    /// Only a desktop build can close itself.
    pub can_quit: bool,
}

const NUMERALS: [&str; 9] = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

fn title(ui: &mut Ui<Press>, tr: &Tr, cx: f32, top: f32, width: f32, big: f32) -> f32 {
    let crest = big * 0.95;
    ui.icon(Rect::new(cx - crest / 2.0, top, crest, crest), "ui", crate::art::CREST, [255; 4]);
    let mut y = top + crest + 22.0;
    ui.text(cx, y, style(Face::Body, 13.0, gold()).spaced(0.24), Align::Center, &tr.t("Seeker of Shards").to_uppercase());
    for word in [tr.t("Memory"), tr.t("Dungeon")] {
        let word = word.to_uppercase();
        let mut s = style(Face::Title, big, ink()).spaced(0.03);
        let w = ui.text_width(s, &word);
        s.size *= (width / w).min(1.0);
        y += big * 0.98;
        ui.text(cx, y, s, Align::Center, &word);
    }
    y += big * 0.42;
    ui.rule(cx - 38.0, y, 76.0, gold());
    y += big * 0.62;
    ui.paragraph(cx - width / 2.0, y, width, style(Face::TitleItalic, 21.0, muted()), Align::Center, tr.t("Test your mind. Conquer the depths."))
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, menu: &Menu) {
    ui.backdrop([255; 4]);
    let [r, g, b, _] = page();
    ui.fill(Rect::new(0.0, 0.0, ui.w, ui.h), [r, g, b, if ui.narrow() { 170 } else { 95 }]);

    let play_note = menu.last_floor.map_or_else(|| tr.t("Begin the descent").to_string(), |floor| tr.f("Floor {0} last time", &[&floor.to_string()]));
    // A run put down is the first thing on the page; a new one beside it replaces it.
    let (lead, lead_note, lead_press) = match menu.waiting {
        Some((floor, score)) => (tr.t("Continue"), tr.f("{0}Floor {1} · {2} score", &["", &floor.to_string(), &tr.number(score)]), Press::Continue),
        None => (tr.t("Play"), play_note, Press::Open(Page::Path)),
    };
    let mut entries = Vec::new();
    if menu.waiting.is_some() {
        entries.push((tr.t("New run"), tr.t("Begin the descent"), Press::Open(Page::Path)));
    }
    entries.extend([
        (tr.t("Tutorial Hall"), tr.t("Learn by playing"), Press::Open(Page::Tutorial)),
        (tr.t("Collection"), tr.t("Achievements and unlocks"), Press::Open(Page::Collection)),
        (tr.t("Profile"), tr.t("Marks and records"), Press::Open(Page::Profile)),
        (tr.t("Inventory"), tr.t("What you carry"), Press::Open(Page::Inventory)),
        (tr.t("Codex"), tr.t("How the dungeon works"), Press::Open(Page::Codex)),
        (tr.t("Settings"), tr.t("Sound, motion, display"), Press::Settings),
    ]);
    if menu.can_quit {
        entries.push((tr.t("Exit Game"), tr.t("Close the book"), Press::Quit));
    }

    if ui.narrow() || ui.w < ui.h {
        let w = (ui.w - 32.0).min(520.0);
        let x = (ui.w - w) / 2.0;
        let below = title(ui, tr, ui.w / 2.0, (ui.h * 0.09).max(20.0), w, (ui.w * 0.115).clamp(34.0, 64.0));
        let mut y = (below + 24.0).max(ui.h * 0.52);
        let play = Rect::new(x, y, w, 88.0);
        let lit = ui.press(play, lead_press);
        ui.round(play, 6.0, srgb(56, 42, 24, if lit { 235 } else { 150 }));
        ui.stroke(play, 6.0, 1.0, gold());
        ui.text(x + 18.0, play.cy() + 8.0, style(Face::Title, 20.0, gold()), Align::Left, NUMERALS[0]);
        ui.text(x + 62.0, play.cy() + 13.0, style(Face::Title, 40.0, gold()), Align::Left, lead);
        ui.text(play.right() - 16.0, play.cy() + 8.0, style(Face::BodyItalic, 15.0, ink()), Align::Right, &lead_note);
        y = play.bottom() + 10.0;
        // Two to a line, so that all of it is on a phone's one page.
        let half = (w - 8.0) / 2.0;
        for (i, (name, _, press)) in entries.into_iter().enumerate() {
            let r = Rect::new(x + (i % 2) as f32 * (half + 8.0), y + (i / 2) as f32 * 58.0, half, 50.0);
            let lit = ui.press(r, press);
            ui.round(r, 5.0, srgb(24, 25, 30, if lit { 240 } else { 165 }));
            ui.stroke(r, 5.0, 1.0, line());
            ui.text(r.x + 12.0, r.cy() + 7.0, style(Face::Title, 15.0, gold()), Align::Left, NUMERALS[i + 1]);
            let s = fitted(ui, style(Face::Title, 21.0, ink()), half - 52.0, name);
            ui.text(r.x + 44.0, r.cy() + 7.0, s, Align::Left, name);
        }
    } else {
        let column = (ui.w * 0.34).min(460.0);
        let left = ui.w * 0.3;
        let big = (ui.h * 0.095).clamp(34.0, 84.0);
        title(ui, tr, left, (ui.h - big * 5.2).max(16.0) / 2.0, column, big);
        let x = ui.w * 0.54;
        let w = (ui.w * 0.36).min(460.0);
        let small = ui.short();
        let first = if small { 56.0 } else { 78.0 };
        let row_h = ((ui.h - 78.0 - first) / entries.len() as f32).min(52.0);
        let mut y = ((ui.h - 30.0 - first - row_h * entries.len() as f32) / 2.0).max(24.0);
        ui.text(x, y, style(Face::Body, 13.0, muted()).spaced(0.22), Align::Left, &tr.t("Contents").to_uppercase());
        y += 14.0;
        ui.rule(x, y, w, line());
        let rows = std::iter::once((lead, lead_note.as_str(), lead_press)).chain(entries);
        for (i, (name, note, press)) in rows.enumerate() {
            let h = if i == 0 { first } else { row_h };
            let r = Rect::new(x, y, w, h);
            let lit = ui.press(r, press);
            let size = if i == 0 { first * 0.52 } else { row_h * 0.5 };
            let color = if i == 0 || lit { gold() } else { ink() };
            let base = r.cy() + size * 0.3;
            ui.text(x + 4.0, base, style(Face::Title, 18.0, gold()), Align::Left, NUMERALS[i]);
            let used = ui.text(x + 46.0, base, style(Face::Title, size, color), Align::Left, name);
            // A long name leaves no room for its note.
            let note_style = style(Face::BodyItalic, 14.0, muted());
            let note = if used + 70.0 + ui.text_width(note_style, note) < w { note } else { "" };
            let note_width = ui.text(r.right() - 4.0, base, note_style, Align::Right, note);
            let (from, to) = (x + 46.0 + used + 12.0, r.right() - 4.0 - note_width - 12.0);
            let mut dot = from;
            while dot < to {
                ui.fill(Rect::new(dot, base - 4.0, 2.0, 1.0), srgb(217, 166, 83, 70));
                dot += 6.0;
            }
            y = r.bottom();
            ui.rule(x, y, w, srgb(217, 166, 83, 50));
        }
    }
    let foot = format!("{} {}  ·  {} {}", tr.t("Level"), menu.level, tr.t("Best"), tr.number(menu.best_score));
    ui.text(ui.w / 2.0, ui.h - 18.0, style(Face::Body, 12.0, faint()).spaced(0.16), Align::Center, &foot.to_uppercase());
}
