//! The end of a run (`RunEndCinematic.tsx`): what it came to and what next.

use super::{sheet, Press};
use crate::text::Face;
use crate::ui::{danger, gold, ink, muted, style, Align, Rect, Ui};
use crate::Tr;

pub struct Results {
    pub score: f64,
    pub floor: u32,
    pub best_chain: u32,
    /// The run ended on an empty miss bank, not by the player's choice.
    pub out_of_misses: bool,
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, results: &Results) {
    sheet::dim(ui, 242);
    let cx = ui.w / 2.0;
    ui.text(cx, 34.0, style(Face::Body, 13.0, muted()).spaced(0.24), Align::Center, &tr.t("Expedition over").to_uppercase());
    let mut y = (ui.h * 0.34).max(90.0);
    let w = (ui.w - 32.0).min(560.0);
    ui.label(Rect::new(cx - w / 2.0, y - 26.0, w, 36.0), style(Face::TitleItalic, 40.0, danger()), tr.t("JOURNEY OVER"));
    y += 42.0;
    let floor = tr.f("Floor {0}", &[&results.floor.to_string()]);
    ui.text(cx, y, style(Face::Title, 25.0, gold()).spaced(0.06), Align::Center, &format!("{} · {floor}", tr.number(results.score)));
    y += 32.0;
    if results.out_of_misses {
        let why = tr.f("You ran out of misses on floor {0}.", &[&results.floor.to_string()]);
        y = ui.paragraph(cx - w / 2.0, y, w, style(Face::Sans, 16.0, ink()), Align::Center, &why);
    }
    let chain = format!("{} {}", tr.t("Best chain"), results.best_chain);
    y = ui.paragraph(cx - w / 2.0, y, w, style(Face::Sans, 16.0, muted()), Align::Center, &chain);
    y += 18.0;
    for (i, (name, press)) in [(tr.t("Play Again"), Press::PlayAgain), (tr.t("Main Menu"), Press::MainMenu)].into_iter().enumerate() {
        let r = Rect::new(cx - w / 2.0, y, w, if i == 0 { 62.0 } else { 48.0 });
        let lit = ui.press(r, press);
        let size = if i == 0 { 46.0 } else { 30.0 };
        ui.label(r, style(Face::TitleItalic, size, if lit { gold() } else { ink() }), &name.to_uppercase());
        y = r.bottom() + 6.0;
    }
}
