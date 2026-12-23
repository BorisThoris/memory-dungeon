//! What the sheets share: a dimmed page and a panel in the middle of it.

use super::Press;
use crate::ui::{line, page, Rect, Ui};
use md_render::srgb;

/// Dims what is behind and stops presses reaching it.
pub fn dim(ui: &mut Ui<Press>, alpha: u8) {
    let [r, g, b, _] = page();
    let all = Rect::new(0.0, 0.0, ui.w, ui.h);
    ui.fill(all, [r, g, b, alpha]);
    ui.hits.clear();
    ui.hits.push(crate::ui::Hit { ground: true, ..crate::ui::Hit::new(all, Press::Nothing) });
}

/// A centred panel no larger than the window.
pub fn panel(ui: &mut Ui<Press>, w: f32, h: f32) -> Rect {
    let (w, h) = (w.min(ui.w - 24.0), h.min(ui.h - 24.0));
    let r = Rect::new((ui.w - w) / 2.0, (ui.h - h) / 2.0, w, h);
    ui.round(r, 8.0, srgb(20, 22, 28, 250));
    ui.stroke(r, 8.0, 1.0, line());
    r
}
