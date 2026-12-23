//! Settings (`SettingsScreen.tsx`): the categories in the margin, the chosen one's controls beside them, Back and Save at
//! the foot. A phone, or a window as small, opens the categories from one line instead. Changes are kept in a draft until
//! Save. Only what something in Rust reads is shown (`settings_model.rs`).

use super::page::{self, fitted, hairline, heading, outlined, outlined_to, prose, soft_line};
use super::{sheet, List, MenuPress, Press};
use crate::data::settings_text as text;
use crate::data::{Kind, Row};
use crate::i18n::LANGUAGES;
use crate::settings_model::{is_on, number, shown_key_actions, shown_rows};
use crate::text::Face;
use crate::ui::{gold, ink, line, muted, style, Align, Rect, Ui};
use crate::{key_bindings, Tr};
use md_platform::model;
use md_render::srgb;

pub struct Settings<'a> {
    /// The settings as they would be saved.
    pub draft: &'a model::Settings,
    /// The draft differs from what is saved.
    pub dirty: bool,
    pub in_run: bool,
    pub category: &'a str,
    pub tab: &'a str,
    pub open: Option<List>,
    /// The action waiting for its new key.
    pub listening: Option<&'a str>,
    /// What the last change of a key came to.
    pub note: &'a str,
    /// Leaving with an unsaved draft: asks first.
    pub asking: bool,
    pub version: &'a str,
    pub scroll: f32,
}

/// The tabs of a category that have something to show.
pub fn tabs(category: &str) -> Vec<(&'static str, &'static str)> {
    let written = [("controls", "input"), ("controls", "keys"), ("video", "display"), ("about", "build"), ("about", "whatsNew"), ("about", "credits"), ("about", "reset")];
    text::TABS
        .iter()
        .filter(|(c, id, _)| *c == category && (written.contains(&(*c, *id)) || shown_rows().any(|row| row.category == *c && row.tab == *id)))
        .map(|(_, id, name)| (*id, *name))
        .collect()
}

pub fn categories() -> impl Iterator<Item = &'static (&'static str, &'static str, &'static str)> {
    text::CATEGORIES.iter().filter(|(id, ..)| !tabs(id).is_empty())
}

const NUMERALS: [&str; 7] = ["I", "II", "III", "IV", "V", "VI", "VII"];

/// One control on its line; returns the y below it.
fn control(ui: &mut Ui<Press>, tr: &Tr, x: f32, y: f32, w: f32, row: &'static Row, s: &model::Settings) -> f32 {
    let stacked = w < 520.0 && !matches!(row.kind, Kind::Toggle);
    let room = match row.kind {
        _ if stacked => 0.0,
        Kind::Toggle => page::SWITCH_W + 14.0,
        _ => page::SLIDER_W + 24.0,
    };
    let note = style(Face::BodyItalic, ui.reading(13.5), muted());
    let words = w - room - 4.0;
    let lines = ui.line_count(note, words, tr.t(row.hint)) as f32;
    let words_h = 30.0 + lines * note.size * 1.5;
    let h = words_h + if stacked { 54.0 } else { 14.0 };
    let r = Rect::new(x, y, w, h);
    // A switch is pressed anywhere on its line, as the TypeScript's label is.
    let lit = matches!(row.kind, Kind::Toggle) && ui.press(r, Press::Menu(MenuPress::Toggle(row.key)));
    let name = fitted(ui, style(Face::Title, 20.0, if lit { gold() } else { ink() }), words, tr.t(row.label));
    ui.text(x + 2.0, y + 25.0, name, Align::Left, tr.t(row.label));
    ui.paragraph(x + 2.0, y + 28.0 + note.size, words, note, Align::Left, tr.t(row.hint));
    let cy = if stacked { y + words_h + 26.0 } else { r.cy() };
    match row.kind {
        Kind::Toggle => page::switch(ui, r.right(), cy, is_on(s, row.key), if is_on(s, row.key) { tr.t("On") } else { tr.t("Off") }, lit),
        Kind::Slider { min, max, percent, .. } => {
            let value = number(s, row.key);
            let shown = if percent { format!("{}%", (value * 100.0).round()) } else { format!("{value:.2}x") };
            let width = if stacked { w - 4.0 } else { page::SLIDER_W };
            page::slider(ui, r.right() - 2.0, cy, width, ((value - min) / (max - min)) as f32, &shown, Press::Menu(MenuPress::Slide(row.key)));
        }
        Kind::Choice(_) => {}
    }
    ui.rule(x, r.bottom(), w, soft_line());
    r.bottom() + 1.0
}

/// The line of the keys' page: an action, its key, and the way to change it.
fn key_row(ui: &mut Ui<Press>, tr: &Tr, x: f32, y: f32, w: f32, id: &'static str, name: &str, page: &Settings) -> f32 {
    let r = Rect::new(x, y, w, 58.0);
    let waiting = page.listening == Some(id);
    let code = page.draft.key_bindings.get(id).map_or("", String::as_str);
    ui.text(x + 2.0, y + 25.0, style(Face::Title, 20.0, ink()), Align::Left, tr.t(name));
    let key = if waiting { tr.t(text::KEYS_LISTENING).to_string() } else { key_bindings::key_code_label(code) };
    ui.text(x + 2.0, y + 45.0, style(Face::BodyItalic, ui.reading(13.5), if waiting { gold() } else { muted() }), Align::Left, &key);
    outlined_to(ui, r.right() - 2.0, y + 9.0, 40.0, tr.t(text::KEYS_CHANGE), Some(Press::Menu(MenuPress::Rebind(id))), waiting);
    ui.rule(x, r.bottom(), w, soft_line());
    r.bottom() + 1.0
}

fn chapter(ui: &mut Ui<Press>, tr: &Tr, x: f32, y: f32, w: f32, page: &Settings) -> f32 {
    let mut y = y;
    match (page.category, page.tab) {
        ("controls", "input") => {
            y = heading(ui, x, y, w, tr.t("Input"));
            let pause = page.draft.key_bindings.get("pause").map_or("", String::as_str);
            let pauses = if pause.is_empty() { tr.t("Escape pauses.").to_string() } else { tr.f(text::PAUSES, &[&key_bindings::key_code_label(pause)]) };
            y = prose(ui, x, y, w, &format!("{} {pauses}", tr.t(text::TAP_TWO_CARDS)));
        }
        ("controls", "keys") => {
            y = heading(ui, x, y, w, tr.t(text::KEYS_TITLE));
            y = prose(ui, x, y, w, tr.t(text::KEYS_LEAD));
            // The note stands over the list, where a small window still shows it while a key is chosen.
            if !page.note.is_empty() {
                let s = style(Face::Body, 14.5, gold());
                y = ui.paragraph(x + 2.0, y + 21.0, w - 4.0, s, Align::Left, page.note) - 10.0;
            }
            for (id, name) in shown_key_actions() {
                y = key_row(ui, tr, x, y, w, id, name, page);
            }
            y += 12.0;
            let words = tr.t(text::KEYS_RESET);
            let width = ui.text_width(style(Face::Body, 14.0, ink()), words) + 32.0;
            outlined(ui, Rect::new(x, y, width.min(w), 40.0), words, Some(Press::Menu(MenuPress::ResetKeys)), false);
            y += 48.0;
        }
        ("about", "build") => {
            y = heading(ui, x, y, w, tr.t("Memory Dungeon"));
            y = prose(ui, x, y, w, &format!("{} {}.", tr.t("Version"), page.version));
            y = prose(ui, x, y, w, tr.t(text::NOTHING_IS_SENT));
            y = prose(ui, x, y, w, tr.t(text::SAVES_STAY));
        }
        ("about", "whatsNew") => {
            y = heading(ui, x, y, w, tr.t("What’s new"));
            for (week, items) in text::PATCH_NOTES {
                ui.text(x + 2.0, y + 25.0, style(Face::Title, 20.0, ink()), Align::Left, &tr.f(text::WEEK_OF, &[week]));
                y += 32.0;
                for item in *items {
                    ui.fill(Rect::new(x + 6.0, y + 14.0, 4.0, 4.0), gold());
                    y = prose(ui, x + 18.0, y, w - 18.0, tr.t(item)) - 3.0;
                }
                y += 10.0;
                ui.rule(x, y, w, soft_line());
            }
        }
        ("about", "credits") => {
            y = heading(ui, x, y, w, tr.t("Credits"));
            for (group, lines) in text::CREDITS {
                ui.text(x + 2.0, y + 27.0, style(Face::Title, 20.0, gold()), Align::Left, tr.t(group));
                y += 34.0;
                for (what, who, note) in *lines {
                    let below = ui.paragraph(x + 2.0, y + 16.0, w - 4.0, style(Face::Body, 14.5, ink()), Align::Left, tr.t(what));
                    let by = if note.is_empty() { tr.t(who).to_string() } else { format!("{} · {}", tr.t(who), tr.t(note)) };
                    y = ui.paragraph(x + 2.0, below - 2.0, w - 4.0, style(Face::BodyItalic, ui.reading(13.5), muted()), Align::Left, &by) - 6.0;
                    ui.rule(x, y, w, soft_line());
                    y += 4.0;
                }
            }
        }
        ("about", "reset") => {
            y = heading(ui, x, y, w, tr.t("Reset"));
            y = prose(ui, x, y, w, tr.t(text::RESET_LEAD)) + 12.0;
            let words = tr.t("Reset to defaults");
            let width = ui.text_width(style(Face::Body, 14.0, ink()), words) + 32.0;
            outlined(ui, Rect::new(x, y, width.min(w), 40.0), words, Some(Press::Menu(MenuPress::ResetSettings)), false);
            y += 48.0;
        }
        (category, tab) => {
            if tab == "display" {
                y = heading(ui, x, y, w, tr.t("Language"));
                // A language the loaded faces cannot write is not offered (Chinese has no bundled face yet).
                let written: Vec<_> = LANGUAGES.iter().filter(|(_, name)| name.chars().all(|c| ui.fonts.has(Face::Title, c))).collect();
                let now = written.iter().find(|(id, _)| *id == tr.language).map_or("English", |(_, name)| name);
                let open = page.open == Some(List::Language);
                y = page::select(ui, x, y, w, now, List::Language, open);
                if open {
                    y = page::options(ui, x, y, w, written.into_iter().map(|(id, name)| (name.to_string(), tr.language == *id, Press::Language(id))));
                }
                y += 12.0;
            }
            if tab == "accessibility" {
                y = heading(ui, x, y, w, tr.t("Accessibility"));
                y = prose(ui, x, y, w, tr.t(text::COLOUR_VISION)) + 6.0;
                ui.rule(x, y, w, soft_line());
            }
            let mut named = if tab == "accessibility" { "Accessibility" } else { "" };
            for row in shown_rows().filter(|row| row.category == category && row.tab == tab) {
                if row.heading != named {
                    named = row.heading;
                    y = heading(ui, x, y, w, tr.t(row.heading));
                }
                y = control(ui, tr, x, y, w, row, page.draft);
            }
        }
    }
    y
}

/// Draws the page; returns how far its chapter can scroll.
pub fn draw(ui: &mut Ui<Press>, tr: &Tr, page: &Settings) -> f32 {
    sheet::dim(ui, 255);
    let stacked = ui.w <= 760.0 || (ui.w > ui.h && ui.h <= 860.0 && ui.w <= 960.0);
    let small = ui.short();
    let (title, eyebrow) = if page.in_run { ("Run Settings", "Paused") } else { ("Settings", "Preferences") };
    let entry = categories().find(|(id, ..)| *id == page.category).or_else(|| categories().next()).copied().unwrap_or_default();
    let gutter = if stacked { 12.0 } else { (ui.w * 0.03).clamp(12.0, 40.0) };
    let w = (ui.w - gutter * 2.0).min(1152.0);
    let left = (ui.w - w) / 2.0;
    let foot_top = ui.h - if small { 50.0 } else { 68.0 };

    // The head and the foot are drawn first and laid over what scrolls (`under`).
    let chrome = ui.out.len();
    let (x, mut y, content);
    if stacked {
        (x, content) = (left, w);
        // Back and Save sit at the foot, so the name and the category share the top.
        let half = if small { (w * 0.36).min(300.0) } else { w };
        let name = tr.t(title).to_uppercase();
        let s = fitted(ui, style(Face::Title, if small { 24.0 } else { 30.0 }, ink()), half, &name);
        ui.fill(Rect::new(0.0, 0.0, ui.w, if small { 52.0 } else { 98.0 }), crate::ui::page());
        ui.text(x, if small { 34.0 } else { 38.0 }, s, Align::Left, &name);
        y = if small {
            page::select(ui, x + half + 16.0, 4.0, content - half - 16.0, tr.t(entry.1), List::Section, page.open == Some(List::Section))
        } else {
            page::select(ui, x, 48.0, content, tr.t(entry.1), List::Section, page.open == Some(List::Section))
        };
    } else {
        let rail = 230.0;
        ui.text(left, 34.0, style(Face::Body, 12.0, gold()).spaced(0.3), Align::Left, &tr.t(eyebrow).to_uppercase());
        let name = tr.t(title).to_uppercase();
        let s = fitted(ui, style(Face::Title, 38.0, ink()).spaced(0.03), rail - 12.0, &name);
        ui.text(left, 70.0, s, Align::Left, &name);
        let mut at = 84.0;
        let row_h = ((foot_top - at) / categories().count() as f32).min(46.0);
        for (i, (id, name, _)) in categories().enumerate() {
            let r = Rect::new(left, at, rail - 14.0, row_h);
            let chosen = *id == entry.0;
            let lit = ui.press(r, Press::Menu(MenuPress::Section(id)));
            if chosen || lit {
                ui.fill(r, srgb(225, 173, 102, 18));
            }
            let base = r.cy() + 7.0;
            ui.text(left + 3.0, base, style(Face::Title, 16.0, gold()), Align::Left, NUMERALS[i]);
            let s = fitted(ui, style(Face::Title, 22.0, if chosen || lit { gold() } else { ink() }), rail - 62.0, tr.t(name));
            let used = ui.text(left + 42.0, base, s, Align::Left, tr.t(name));
            let from = left + 54.0 + used;
            ui.rule(from, r.cy() + 1.0, (r.right() - 4.0 - from).max(0.0), if chosen { line() } else { soft_line() });
            ui.rule(left, r.bottom() - 1.0, r.w, hairline());
            at += row_h;
        }
        ui.fill(Rect::new(left + rail + 10.0, 22.0, 1.0, ui.h - 40.0), hairline());
        x = left + rail + 46.0;
        content = left + w - x;
        ui.fill(Rect::new(x - 8.0, 0.0, content + 16.0, 98.0), crate::ui::page());
        ui.text(x, 46.0, style(Face::Title, 33.0, ink()), Align::Left, tr.t(entry.1));
        let note = fitted(ui, style(Face::TitleItalic, 17.0, muted()), content, tr.t(entry.2));
        ui.text(x, 72.0, note, Align::Left, tr.t(entry.2));
        ui.rule(x, 86.0, content, line());
        y = 87.0;
    }
    let shown = tabs(entry.0);
    let tab = shown.iter().map(|t| t.0).find(|id| *id == page.tab).or(shown.first().map(|t| t.0)).unwrap_or("");
    let listing = page.open == Some(List::Section) && stacked;
    if shown.len() > 1 && !listing {
        y = page::tabs(ui, x, y, content, Some(crate::ui::page()), shown.iter().map(|(id, name)| (tr.t(name).to_string(), *id == tab, Press::Menu(MenuPress::Tab(id)))));
    }
    ui.fill(Rect::new(x - 8.0, foot_top, content + 16.0, ui.h - foot_top), crate::ui::page());
    ui.rule(x, foot_top, content, line());
    let (button_y, button_h) = (foot_top + if small { 6.0 } else { 14.0 }, if small { 38.0 } else { 44.0 });
    let next = outlined_to(ui, x + content, button_y, button_h, tr.t("Save"), page.dirty.then_some(Press::Menu(MenuPress::SaveSettings)), true);
    outlined_to(ui, next - 10.0, button_y, button_h, tr.t("Back"), Some(Press::Back), false);

    let body = ui.out.len();
    ui.scrolled(y, foot_top);
    let top = y + 8.0 - page.scroll;
    let end = if listing {
        page::options(ui, x, top, content, categories().map(|(id, name, _)| (tr.t(name).to_string(), *id == entry.0, Press::Menu(MenuPress::Section(id)))))
    } else {
        chapter(ui, tr, x, top, content, &Settings { category: entry.0, tab, ..*page })
    };
    ui.end_scrolled();
    ui.under(chrome, body);
    let hidden = (end + page.scroll + 12.0 - foot_top).max(0.0);
    if page.asking {
        ask(ui, tr);
    }
    hidden
}

/// Leaving with changes not saved.
fn ask(ui: &mut Ui<Press>, tr: &Tr) {
    sheet::dim(ui, 190);
    let r = sheet::panel(ui, 460.0, 320.0).inset(22.0);
    let title = tr.t("Unsaved settings");
    let s = fitted(ui, style(Face::Title, 30.0, ink()), r.w, title);
    ui.text(r.cx(), r.y + 28.0, s, Align::Center, title);
    ui.paragraph(r.x, r.y + 58.0, r.w, style(Face::Body, 14.5, muted()), Align::Center, tr.t(text::FOOTER_HINT));
    let choices = [("Save", MenuPress::SaveSettings), ("Discard", MenuPress::DiscardSettings), ("Cancel", MenuPress::KeepEditing)];
    let mut y = r.bottom() - 3.0 * 54.0 + 8.0;
    for (i, (name, press)) in choices.into_iter().enumerate() {
        outlined(ui, Rect::new(r.x, y, r.w, 46.0), tr.t(name), Some(Press::Menu(press)), i == 0);
        y += 54.0;
    }
}
