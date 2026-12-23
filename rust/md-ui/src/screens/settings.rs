//! Settings: the language and Reduce Motion, the two md-ui and the renderer read so far.

use super::{sheet, Press};
use crate::i18n::LANGUAGES;
use crate::text::Face;
use crate::ui::{gold, ink, line, style, Align, Rect, Ui};
use crate::Tr;

pub struct Settings {
    pub reduce_motion: bool,
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, settings: &Settings) {
    sheet::dim(ui, 235);
    // A language the loaded faces cannot write is not offered (Chinese has no bundled face yet).
    let languages: Vec<_> = LANGUAGES.iter().filter(|(_, name)| name.chars().all(|c| ui.fonts.has(Face::Body, c))).collect();
    let columns = if ui.narrow() { 2 } else { 3 };
    let rows = languages.len().div_ceil(columns);
    let r = sheet::panel(ui, 620.0, 270.0 + rows as f32 * 52.0).inset(24.0);
    let mut y = r.y + 26.0;
    ui.text(r.x, y, style(Face::Title, 32.0, ink()), Align::Left, tr.t("Settings"));
    y += 20.0;
    ui.rule(r.x, y, r.w, line());
    y += 32.0;
    ui.text(r.x, y, style(Face::Body, 13.0, gold()).spaced(0.16), Align::Left, &tr.t("Language").to_uppercase());
    y += 14.0;
    let w = (r.w - 10.0 * (columns as f32 - 1.0)) / columns as f32;
    for (i, (id, name)) in languages.iter().enumerate() {
        let cell = Rect::new(r.x + (i % columns) as f32 * (w + 10.0), y + (i / columns) as f32 * 52.0, w, 44.0);
        let chosen = tr.language == *id;
        let lit = ui.press(cell, Press::Language(id));
        ui.stroke(cell, 4.0, 1.0, if chosen { gold() } else { line() });
        ui.label(cell.inset(8.0), style(Face::Body, 15.0, if chosen || lit { gold() } else { ink() }), name);
    }
    y += rows as f32 * 52.0 + 24.0;
    ui.rule(r.x, y - 10.0, r.w, line());
    ui.text(r.x, y + 25.0, style(Face::Title, 21.0, ink()), Align::Left, tr.t("Reduce Motion"));
    let toggle = Rect::new(r.right() - 96.0, y, 96.0, 40.0);
    ui.button(toggle, if settings.reduce_motion { tr.t("On") } else { tr.t("Off") }, Some(Press::ReduceMotion(!settings.reduce_motion)));
    let back = Rect::new(r.right() - 120.0, r.bottom() - 40.0, 120.0, 40.0);
    ui.button(back, tr.t("Back"), Some(Press::Back));
}
