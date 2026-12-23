//! What the menu pages share ("The Margin", `MetaShell.tsx` and `SettingsControls.tsx`): the outlined buttons, the ruled
//! headings, the line that opens into a list, and the switch and the slider.

use super::{List, MenuPress, Press};
use crate::text::Face;
use crate::ui::{faint, gold, ink, line, muted, style, Align, Rect, Style, Ui};
use md_render::srgb;

/// The page's own quiet lines: a hairline of paper, and a softer one between rows.
pub fn hairline() -> [u8; 4] { srgb(248, 244, 244, 46) }
pub fn soft_line() -> [u8; 4] { srgb(248, 244, 244, 26) }

/// A name at the size given, or smaller when it would not fit the width.
pub fn fitted(ui: &mut Ui<Press>, s: Style, w: f32, text: &str) -> Style {
    let width = ui.text_width(s, text);
    Style { size: if width > w { s.size * w / width } else { s.size }, ..s }
}

/// The TypeScript's outlined button; `main` is the one that goes on, set in gold.
pub fn outlined(ui: &mut Ui<Press>, r: Rect, text: &str, press: Option<Press>, main: bool) {
    let on = press.is_some();
    let lit = press.is_some_and(|p| ui.press(r, p));
    if lit {
        ui.round(r, 4.0, srgb(225, 173, 102, 36));
    }
    let edge = if !on { srgb(225, 173, 102, 70) } else if main { gold() } else { srgb(248, 244, 244, 90) };
    ui.stroke(r, 4.0, 1.0, edge);
    let color = if !on { faint() } else if main { gold() } else { ink() };
    ui.label(r.inset(6.0), style(Face::Body, 14.0, color), text);
}

/// An outlined button as wide as its words, ending at `right`; returns its left edge.
pub fn outlined_to(ui: &mut Ui<Press>, right: f32, y: f32, h: f32, text: &str, press: Option<Press>, main: bool) -> f32 {
    let w = ui.text_width(style(Face::Body, 14.0, ink()), text) + 32.0;
    outlined(ui, Rect::new(right - w, y, w, h), text, press, main);
    right - w
}

/// A small gold heading on a hairline; returns the y below it.
pub fn heading(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, text: &str) -> f32 {
    let s = fitted(ui, style(Face::Body, 12.0, gold()).spaced(0.3), w, &text.to_uppercase());
    ui.text(x + 2.0, y + 16.0, s, Align::Left, &text.to_uppercase());
    ui.rule(x, y + 24.0, w, hairline());
    y + 25.0
}

/// Plain text of a page; returns the y below it.
pub fn prose(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, text: &str) -> f32 {
    let s = style(Face::Body, 14.5, srgb(215, 211, 211, 255));
    ui.paragraph(x + 2.0, y + 21.0, w.min(700.0) - 4.0, s, Align::Left, text) - 10.0
}

/// A choice as one line with a mark at its end, which opens into a list; returns the y below it.
pub fn select(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, chosen: &str, list: List, open: bool) -> f32 {
    let r = Rect::new(x, y, w, 44.0);
    let lit = ui.press(r, Press::Menu(MenuPress::Open(list)));
    if lit {
        ui.fill(r, srgb(225, 173, 102, 18));
    }
    let s = fitted(ui, style(Face::Title, 20.0, gold()), w - 40.0, chosen);
    ui.text(x + 4.0, r.cy() + 7.0, s, Align::Left, chosen);
    // A chevron from two rows of dots, pointing where the list goes.
    for i in 0..5 {
        let down = if open { 5.0 - i as f32 } else { i as f32 };
        for side in [-1.0, 1.0] {
            ui.fill(Rect::new(r.right() - 16.0 + side * (5.0 - i as f32), r.cy() - 3.0 + down, 1.6, 1.6), gold());
        }
    }
    ui.rule(x, r.bottom(), w, line());
    r.bottom() + 1.0
}

/// The lines of an open list; returns the y below them.
pub fn options(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, rows: impl Iterator<Item = (String, bool, Press)>) -> f32 {
    let mut y = y;
    for (name, chosen, press) in rows {
        let r = Rect::new(x, y, w, 44.0);
        let lit = ui.press(r, press);
        if lit {
            ui.fill(r, srgb(225, 173, 102, 18));
        }
        let s = fitted(ui, style(Face::Title, 20.0, if chosen || lit { gold() } else { ink() }), w - 24.0, &name);
        ui.text(x + 16.0, r.cy() + 7.0, s, Align::Left, &name);
        ui.rule(x, r.bottom(), w, soft_line());
        y = r.bottom() + 1.0;
    }
    y
}

/// Words in a row, the chosen one underlined in gold, wrapping when the row is full; returns the y below them.
/// `ground` is painted under each row, for tabs that content scrolls under.
pub fn tabs(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, ground: Option<[u8; 4]>, rows: impl Iterator<Item = (String, bool, Press)>) -> f32 {
    let (mut at, mut y) = (x + 2.0, y);
    let paint = |ui: &mut Ui<Press>, y: f32| ground.map(|color| ui.fill(Rect::new(x, y, w, 39.0), color));
    paint(ui, y);
    for (name, chosen, press) in rows {
        let name = name.to_uppercase();
        let s = style(Face::Body, 12.0, muted()).spaced(0.2);
        let width = ui.text_width(s, &name);
        if at > x + 2.0 && at + width > x + w {
            at = x + 2.0;
            y += 38.0;
            paint(ui, y);
        }
        let r = Rect::new(at - 4.0, y, width + 10.0, 38.0);
        let lit = ui.press(r, press);
        ui.text(at, y + 24.0, Style { color: if chosen { gold() } else if lit { ink() } else { muted() }, ..s }, Align::Left, &name);
        if chosen {
            ui.rule(at, y + 37.0, width, gold());
        }
        at += width + 22.0;
    }
    ui.rule(x, y + 38.0, w, hairline());
    y + 39.0
}

pub const SWITCH_W: f32 = 104.0;
pub const SLIDER_W: f32 = 250.0;

/// A switch and its word, ending at `right`.
pub fn switch(ui: &mut Ui<Press>, right: f32, cy: f32, on: bool, word: &str, lit: bool) {
    let track = Rect::new(right - SWITCH_W + 8.0, cy - 10.0, 38.0, 19.0);
    let edge = if on || lit { gold() } else { srgb(248, 244, 244, 110) };
    if on {
        ui.round(track, 9.5, srgb(225, 173, 102, 46));
    }
    ui.stroke(track, 9.5, 1.0, edge);
    let knob = if on { track.right() - 15.0 } else { track.x + 4.0 };
    ui.round(Rect::new(knob, cy - 6.0, 11.0, 11.0), 5.5, if on { gold() } else { muted() });
    let word = word.to_uppercase();
    let s = fitted(ui, style(Face::Body, 11.5, if on { gold() } else { muted() }).spaced(0.16), SWITCH_W - 54.0, &word);
    ui.text(track.right() + 9.0, cy + 4.0, s, Align::Left, &word);
}

/// A slider's thread, knob and value, ending at `right` and `w` wide. Its press takes the whole thread.
pub fn slider(ui: &mut Ui<Press>, right: f32, cy: f32, w: f32, share: f32, value: &str, press: Press) {
    let thread = Rect::new(right - w, cy - 16.0, w - 62.0, 32.0);
    let lit = ui.press(thread, press);
    let y = cy - 0.5;
    ui.fill(Rect::new(thread.x, y, thread.w, 1.0), hairline());
    ui.fill(Rect::new(thread.x, y - 0.5, thread.w * share, 2.0), gold());
    let knob = Rect::new(thread.x + thread.w * share - 7.0, cy - 7.0, 14.0, 14.0);
    ui.round(knob, 7.0, if lit { gold() } else { srgb(19, 17, 17, 255) });
    ui.stroke(knob, 7.0, 1.0, gold());
    ui.text(right, cy + 6.0, style(Face::Title, 18.0, gold()), Align::Right, value);
}
