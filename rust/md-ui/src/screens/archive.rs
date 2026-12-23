//! What the Codex, the Collection, the Profile and the Inventory share: a head with the page's name and its Back button,
//! a row of sections (one line that opens into a list on a small window), and a grid of cards that scrolls under them.

use super::page::{self, fitted, outlined_to};
use super::{List, MenuPress, Press};
use crate::text::Face;
use crate::ui::{gold, ink, line, muted, style, Align, Color, Rect, Style, Ui};
use crate::Tr;
use md_render::srgb;

/// (id, name, how much of it there is)
pub type Section = (&'static str, String, String);

pub struct Frame<'a> {
    pub title: &'a str,
    pub note: String,
    pub sections: Vec<Section>,
    pub current: &'a str,
    /// The sections are listed, on a small window.
    pub listing: bool,
    pub scroll: f32,
}

/// Draws a page around `body`, which is given where to draw (x, y, width) and answers where it ended; returns how far the
/// page scrolls.
pub fn frame(ui: &mut Ui<Press>, tr: &Tr, page: &Frame, body: impl FnOnce(&mut Ui<Press>, f32, f32, f32) -> f32) -> f32 {
    frame_over(ui, tr, page, 0.0, body)
}

/// The same over a foot of this height, which the caller draws after it.
pub fn frame_over(ui: &mut Ui<Press>, tr: &Tr, frame: &Frame, foot: f32, body: impl FnOnce(&mut Ui<Press>, f32, f32, f32) -> f32) -> f32 {
    ui.fill(Rect::new(0.0, 0.0, ui.w, ui.h), crate::ui::page());
    let small = ui.short();
    let stacked = ui.w <= 760.0 || small;
    let w = (ui.w - if stacked { 24.0 } else { 64.0 }).min(1152.0);
    let x = (ui.w - w) / 2.0;

    // The head is drawn first and laid over what scrolls (`under`).
    let chrome = ui.out.len();
    // Painted once its height is known.
    ui.fill(Rect::new(0.0, 0.0, ui.w, 1.0), crate::ui::page());
    let back = outlined_to(ui, x + w, if small { 7.0 } else { 14.0 }, if small { 36.0 } else { 42.0 }, tr.t("Back"), Some(Press::Back), false);
    let name = tr.t(frame.title).to_uppercase();
    let name_w = if small { w * 0.36 } else { back - x - 12.0 };
    let s = fitted(ui, style(Face::Title, if stacked { 28.0 } else { 38.0 }, ink()).spaced(0.03), name_w, &name);
    ui.text(x, if small { 34.0 } else { 48.0 }, s, Align::Left, &name);
    let mut y = if small { 48.0 } else { 64.0 };
    if !small && !frame.note.is_empty() {
        let s = style(Face::BodyItalic, ui.reading(14.0), muted());
        y = ui.paragraph(x, y + 10.0, w, s, Align::Left, &frame.note) - 6.0;
    }
    if !frame.sections.is_empty() {
        if stacked {
            let (_, name, badge) = frame.sections.iter().find(|s| s.0 == frame.current).unwrap_or(&frame.sections[0]);
            let label = format!("{name}  {badge}");
            y = if small {
                page::select(ui, x + name_w + 12.0, 2.0, back - x - name_w - 28.0, &label, List::Section, frame.listing).max(y)
            } else {
                page::select(ui, x, y, w, &label, List::Section, frame.listing)
            };
        } else {
            let tab = |s: &Section| (format!("{} {}", s.1, s.2), s.0 == frame.current, Press::Menu(MenuPress::Section(s.0)));
            y = page::tabs(ui, x, y, w, None, frame.sections.iter().map(tab));
        }
    } else {
        ui.rule(x, y, w, line());
    }
    ui.out[chrome].rect[3] = y * ui.scale;

    let from = ui.out.len();
    ui.scrolled(y, ui.h - foot);
    let top = y + 10.0 - frame.scroll;
    let end = if frame.listing && stacked {
        let row = |s: &Section| (format!("{}  {}", s.1, s.2), s.0 == frame.current, Press::Menu(MenuPress::Section(s.0)));
        page::options(ui, x, top, w, frame.sections.iter().map(row))
    } else {
        // A phone on its side has no room for the note in the head.
        let top = if small && !frame.note.is_empty() { page::prose(ui, x, top - 6.0, w, &frame.note) + 4.0 } else { top };
        body(ui, x, top, w)
    };
    ui.end_scrolled();
    ui.under(chrome, from);
    (end + frame.scroll + 16.0 - (ui.h - foot)).max(0.0)
}

pub struct Card {
    pub kicker: String,
    pub title: String,
    pub words: String,
    pub status: String,
    /// Earned, owned or done: set in full ink like a card that can be pressed, and its status in gold.
    pub lit: bool,
    pub press: Option<Press>,
}

const PAD: f32 = 14.0;
const GAP: f32 = 10.0;

fn title_style() -> Style { style(Face::Title, 20.0, ink()) }

fn words_style(ui: &Ui<Press>) -> Style { style(Face::Body, ui.reading(13.5), muted()) }

/// Cards in as many columns as fit, each row as tall as its tallest; returns the y below them.
pub fn cards(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, least: f32, cards: Vec<Card>) -> f32 {
    let columns = ((w + GAP) / (least + GAP)).floor().max(1.0) as usize;
    let card_w = (w - GAP * (columns as f32 - 1.0)) / columns as f32;
    let inner = card_w - PAD * 2.0;
    let mut y = y;
    for row in cards.chunks(columns) {
        let (title, words) = (title_style(), words_style(ui));
        let tall = |ui: &mut Ui<Press>, card: &Card| {
            let kicker = if card.kicker.is_empty() { 0.0 } else { 18.0 };
            let body = if card.words.is_empty() { 0.0 } else { ui.line_count(words, inner, &card.words) as f32 * words.size * 1.5 };
            let status = if card.status.is_empty() { 0.0 } else { 20.0 };
            PAD * 2.0 + kicker + ui.line_count(title, inner, &card.title) as f32 * 26.0 + body + status
        };
        let h = row.iter().map(|card| tall(ui, card)).fold(0.0, f32::max);
        for (i, card) in row.iter().enumerate() {
            let r = Rect::new(x + i as f32 * (card_w + GAP), y, card_w, h);
            let over = card.press.clone().is_some_and(|press| ui.press(r, press));
            ui.round(r, 4.0, if over { srgb(225, 173, 102, 30) } else { srgb(21, 21, 25, 255) });
            ui.stroke(r, 4.0, 1.0, if over || card.lit { line() } else { page::hairline() });
            let at = r.x + PAD;
            let mut top = r.y + PAD;
            if !card.kicker.is_empty() {
                let kicker = card.kicker.to_uppercase();
                let s = fitted(ui, style(Face::Body, 11.0, gold()).spaced(0.18), inner, &kicker);
                ui.text(at, top + 9.0, s, Align::Left, &kicker);
                top += 18.0;
            }
            let color = if card.lit || card.press.is_some() { ink() } else { muted() };
            for line in ui.lines(title, inner, &card.title) {
                ui.text(at, top + 17.0, Style { color, ..title }, Align::Left, &line);
                top += 26.0;
            }
            if !card.words.is_empty() {
                ui.paragraph(at, top + 14.0, inner, words, Align::Left, &card.words);
            }
            if !card.status.is_empty() {
                let s = fitted(ui, style(Face::Body, 12.0, if card.lit { gold() } else { muted() }).spaced(0.1), inner, &card.status);
                ui.text(at, r.bottom() - PAD + 1.0, s, Align::Left, &card.status);
            }
        }
        y += h + GAP;
    }
    y
}

/// Words with their `**marks**` set in gold; returns the y below them.
pub fn marked(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, plain: Style, text: &str) -> f32 {
    let mut bold = false;
    let mut letters: Vec<(char, bool)> = Vec::new();
    for (i, part) in text.split("**").enumerate() {
        if i > 0 {
            bold = !bold;
        }
        letters.extend(part.chars().map(|c| (c, bold)));
    }
    let words: String = letters.iter().map(|(c, _)| *c).collect();
    let color = |bold: bool| -> Color { if bold { gold() } else { plain.color } };
    let mut next = 0;
    let mut y = y;
    // The lines are the text itself less the spaces they broke at, so each letter is found again in order.
    for line in ui.lines(plain, w, &words) {
        let mut pen = x;
        let mut run = String::new();
        let mut run_bold = false;
        for c in line.chars() {
            while next < letters.len() && letters[next].0 != c {
                next += 1;
            }
            let bold = letters.get(next).is_some_and(|(_, bold)| *bold);
            next += 1;
            if bold != run_bold && !run.is_empty() {
                pen += ui.text(pen, y, Style { color: color(run_bold), ..plain }, Align::Left, &run);
                run.clear();
            }
            run_bold = bold;
            run.push(c);
        }
        ui.text(pen, y, Style { color: color(run_bold), ..plain }, Align::Left, &run);
        y += plain.size * 1.55;
    }
    y
}
