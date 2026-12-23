//! Pass and Play on the screen: the seats in the run's bar, the word to pass the device, and the final scores
//! (`passAndPlay.ts`, `resolvePassAndPlayOutcome`). A seat is named by its place; its label in the run is English.

use super::{page, Press};
use crate::text::Face;
use crate::ui::{gold, ink, line, muted, style, Align, Rect, Style, Ui};
use crate::Tr;
use md_core::state::nni_value;
use md_core::RunState;
use md_render::srgb;
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seat {
    /// 1 for the first player.
    pub place: usize,
    pub score: f64,
    pub best_chain: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Table {
    pub seats: Vec<Seat>,
    /// Whose turn it is, by the seat's place in `seats`.
    pub active: usize,
    /// The device is on its way to them.
    pub handoff: bool,
}

pub struct Standing {
    pub seat: Seat,
    /// The same for everyone on the same score.
    pub rank: usize,
    pub winner: bool,
}

fn name(tr: &Tr, seat: &Seat) -> String {
    tr.f("Player {0}", &[&seat.place.to_string()])
}

impl Table {
    /// None for a run played alone.
    pub fn read(run: &RunState) -> Option<Table> {
        let table = run.get("passAndPlay").filter(|_| md_core::pass_and_play_rules::is_shared_table(run))?;
        let seats = table["seats"].as_array()?.iter().enumerate();
        let seats = seats.map(|(i, seat)| Seat { place: i + 1, score: seat["score"].as_f64().unwrap_or(0.0), best_chain: nni_value(seat.get("bestChain")) as u32 });
        Some(Table { seats: seats.collect(), active: nni_value(table.get("activeSeatIndex")) as usize, handoff: table["handoffPending"] == Value::Bool(true) })
    }

    /// The best score first; seats on the same score stay in the order they sit.
    pub fn standings(&self) -> Vec<Standing> {
        let ahead = |seat: &Seat| self.seats.iter().filter(|other| other.score > seat.score).count();
        let mut rows: Vec<Standing> = self.seats.iter().map(|seat| Standing { seat: *seat, rank: ahead(seat) + 1, winner: ahead(seat) == 0 }).collect();
        rows.sort_by_key(|row| row.rank);
        rows
    }

    /// Who won, or that nobody did alone.
    pub fn verdict(&self, tr: &Tr) -> String {
        let rows = self.standings();
        match rows.iter().filter(|row| row.winner).count() {
            1 => tr.f("{0} wins", &[&name(tr, &rows[0].seat)]),
            _ => tr.t("A draw").into(),
        }
    }
}

fn points(tr: &Tr, score: f64) -> String {
    format!("{}{}", if score < 0.0 { "-" } else { "" }, tr.number(score.abs()))
}

/// The seats and their scores on one line between `x` and `right`, whoever is to play in gold.
pub fn draw_seats(ui: &mut Ui<Press>, tr: &Tr, table: &Table, x: f32, right: f32, y: f32) {
    let room = right - x;
    let long: Vec<(String, String)> = table.seats.iter().map(|seat| (name(tr, seat), points(tr, seat.score))).collect();
    let short: Vec<(String, String)> = table.seats.iter().map(|seat| (format!("P{}", seat.place), points(tr, seat.score))).collect();
    let gap = 18.0;
    let of = |size: f32| (style(Face::Body, size, muted()), style(Face::SansBold, size + 2.0, ink()));
    let mut width = |words: &[(String, String)], size: f32| {
        let (label, score) = of(size);
        words.iter().map(|(a, b)| ui.text_width(label, a) + 6.0 + ui.text_width(score, b)).sum::<f32>() + gap * (words.len() as f32 - 1.0)
    };
    let (words, wide) = if width(&long, 13.0) <= room { (&long, width(&long, 13.0)) } else { (&short, width(&short, 13.0)) };
    let size = 13.0 * (room / wide).min(1.0);
    let (label, score) = of(size);
    let mut at = right - wide.min(room);
    for (i, (who, what)) in words.iter().enumerate() {
        let from = at;
        let here = |s: Style| if i == table.active { Style { color: gold(), ..s } } else { s };
        at += ui.text(at, y, here(label), Align::Left, who) + 6.0;
        at += ui.text(at, y, here(score), Align::Left, what);
        if i == table.active {
            ui.rule(from, y + 5.0, at - from, gold());
        }
        at += gap;
    }
}

/// The word to pass the device, over the board. It stops no press: the next card turned puts it away.
pub fn draw_handoff(ui: &mut Ui<Press>, tr: &Tr, table: &Table, board: Rect) {
    let Some(seat) = table.seats.get(table.active).filter(|_| table.handoff) else { return };
    let title = tr.f("Pass to {0}", &[&name(tr, seat)]);
    let words = tr.t("The board is face down. Flip any tile when you are ready.");
    let w = (ui.w - 32.0).min(440.0);
    let s = style(Face::BodyItalic, 15.0, ink());
    let h = 62.0 + ui.line_count(s, w - 32.0, words) as f32 * 22.0;
    let r = Rect::new((ui.w - w) / 2.0, board.cy() - h / 2.0, w, h);
    ui.round(r, 6.0, srgb(16, 16, 20, 238));
    ui.stroke(r, 6.0, 1.5, gold());
    ui.label(Rect::new(r.x + 12.0, r.y + 10.0, w - 24.0, 34.0), style(Face::Title, 30.0, gold()), &title);
    ui.paragraph(r.x + 16.0, r.y + 64.0, w - 32.0, s, Align::Center, words);
}

/// The final scores; returns the y below them.
pub fn draw_standings(ui: &mut Ui<Press>, tr: &Tr, table: &Table, x: f32, y: f32, w: f32) -> f32 {
    let mut y = page::heading(ui, x, y, w, tr.t("Final scores"));
    for row in table.standings() {
        let color = if row.winner { gold() } else { ink() };
        ui.text(x + 4.0, y + 28.0, style(Face::Title, 18.0, gold()), Align::Left, &row.rank.to_string());
        let used = ui.text(x + 34.0, y + 28.0, style(Face::Title, 22.0, color), Align::Left, &name(tr, &row.seat));
        let score = ui.text(x + w - 4.0, y + 28.0, style(Face::SansBold, 19.0, color), Align::Right, &points(tr, row.seat.score));
        if row.seat.best_chain > 0 {
            let words = tr.f("best chain ×{0}", &[&row.seat.best_chain.to_string()]);
            let s = page::fitted(ui, style(Face::BodyItalic, 14.0, muted()), w - used - score - 62.0, &words);
            ui.text(x + 46.0 + used, y + 28.0, s, Align::Left, &words);
        }
        y += 40.0;
        ui.rule(x, y, w, line());
    }
    let words = tr.t("A shared game is not recorded to this profile: no personal best, no run history.");
    page::prose(ui, x, y, w, words)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn table(scores: &[f64]) -> Table {
        Table { seats: scores.iter().enumerate().map(|(i, score)| Seat { place: i + 1, score: *score, best_chain: 0 }).collect(), active: 0, handoff: false }
    }

    #[test]
    fn a_shared_top_score_is_a_draw_and_not_the_first_seats() {
        let order = |t: &Table| t.standings().iter().map(|row| (row.seat.place, row.rank, row.winner)).collect::<Vec<_>>();
        assert_eq!(order(&table(&[10.0, 30.0, 20.0])), [(2, 1, true), (3, 2, false), (1, 3, false)]);
        assert_eq!(order(&table(&[30.0, 10.0, 30.0, 10.0])), [(1, 1, true), (3, 1, true), (2, 3, false), (4, 3, false)]);
        let tr = Tr::english();
        assert_eq!(table(&[10.0, 30.0]).verdict(&tr), "Player 2 wins");
        assert_eq!(table(&[30.0, 30.0]).verdict(&tr), "A draw");
    }
}
