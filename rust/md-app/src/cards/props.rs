//! What lies on the board and is no card: the Fold's wall, the edge of a card below, the Spiral's sealed cells, the
//! seeds the Hold keeps, and the Colossus over the grid.

use super::{paint, rgba, Suit};
use md_core::RunState;
use md_render::cards::{CardInstance, CARD_H, CARD_W, KIND_BOX, KIND_DIAMOND, KIND_LIGHT};
use md_render::layout::{Grid, TILE_SPACING};
use serde_json::Value;

/// Rows kept free over the grid for the Colossus.
pub const COLOSSUS_ROWS: u32 = 2;
const FLASH_MS: f32 = 350.0;
const FALL_MS: f32 = 900.0;
const SETTLE_MS: f32 = 500.0;

#[derive(Default)]
pub struct Props {
    under: Vec<CardInstance>,
    over: Vec<CardInstance>,
    /// The seeds held: their glow follows a clock.
    seeds: Vec<(f32, f32)>,
    colossus: Option<Colossus>,
    flash: f32,
    fall: f32,
    settle: f32,
    sealed: usize,
    clock: f32,
    unit: f32,
}

#[derive(Clone, Copy, PartialEq)]
struct Colossus {
    suit: Suit,
    hits: u32,
    most: u32,
    turns: u32,
    center: (f32, f32),
    size: (f32, f32),
    seed: u32,
}

/// The rows the board keeps free above it: the Colossus's, for as long as the floor has one.
pub fn rows_above(run: &RunState) -> u32 {
    if run.board.as_ref().is_some_and(|b| b.rest.get("colossus").is_some_and(|c| !c.is_null())) { COLOSSUS_ROWS } else { 0 }
}

/// A box in card units round a point on screen.
fn slab(center: (f32, f32), unit: f32, (w, h): (f32, f32), radius: f32, color: [u8; 4]) -> CardInstance {
    let (aw, ah) = (w / CARD_W, h / CARD_H);
    CardInstance {
        kind: KIND_BOX,
        center: [center.0, center.1],
        size: [CARD_W * unit, CARD_H * unit],
        area: [0.5 - aw / 2.0, 0.5 - ah / 2.0, aw, ah],
        params: [radius, 0.0],
        color,
        ..Default::default()
    }
}

fn diamond(center: (f32, f32), size: f32, color: [u8; 4]) -> CardInstance {
    CardInstance { kind: KIND_DIAMOND, center: [center.0, center.1], size: [size, size * 1.3], color, ..Default::default() }
}

impl Props {
    /// Reads the run onto the grid. `fresh` is a new floor: nothing on it has just happened.
    pub fn read(&mut self, run: &RunState, grid: &Grid, fresh: bool) {
        self.under.clear();
        self.over.clear();
        self.seeds.clear();
        let unit = grid.scale;
        self.unit = unit;
        let Some(board) = run.board.as_ref() else {
            self.colossus = None;
            return;
        };
        let shift = |(x, y): (f32, f32), dx: f32, dy: f32| (x + dx * unit, y + dy * unit);
        let charted = run.status == "memorize" && board.str("floorArchetypeId") == Some("cartographer_hall");
        for (i, card) in board.rest.get("beneath").and_then(Value::as_array).into_iter().flatten().enumerate().filter(|(_, c)| !c.is_null()) {
            // Only that a card waits there; its element too while the Cartographer charts it.
            let suit = card.get("suit").and_then(Value::as_str).and_then(Suit::from_name).filter(|_| charted);
            let at = shift(grid.cell(i), 0.06, 0.06);
            self.under.push(slab(at, unit, (CARD_W * 0.97, CARD_H * 0.97), 0.09, rgba(suit.map_or(0xd9c79c, Suit::hue), 1.0)));
            self.under.push(slab(at, unit, (CARD_W * 0.93, CARD_H * 0.94), 0.08, rgba(0x1b2228, 1.0)));
        }
        let mut sealed = 0;
        for (i, _) in board.tiles.iter().enumerate().filter(|(_, t)| t.truthy("sealed")) {
            sealed += 1;
            let at = grid.cell(i);
            self.under.push(slab(at, unit, (CARD_W * 0.98, CARD_H * 0.98), 0.09, rgba(0x8a7d63, 1.0)));
            self.under.push(slab(at, unit, (CARD_W * 0.9, CARD_H * 0.92), 0.08, rgba(0x22201c, 1.0)));
            for y in [-0.12, 0.2] {
                self.under.push(slab(shift(at, 0.0, y * CARD_H), unit, (CARD_W * 0.9, CARD_H * 0.04), 0.0, rgba(0x4a4338, 1.0)));
            }
        }
        if sealed > self.sealed && !fresh {
            self.settle = SETTLE_MS;
        }
        self.sealed = sealed;
        for id in md_core::spiral_rules::held_seed_ids(run) {
            let Some(i) = board.tile_index(&id) else { continue };
            let at = grid.cell(i);
            self.over.push(slab(at, unit, (CARD_W * 0.96, CARD_H * 0.96), 0.09, rgba(0xd9792e, 1.0)));
            self.over.push(slab(at, unit, (CARD_W * 0.86, CARD_H * 0.88), 0.07, rgba(0x140d08, 0.95)));
            self.seeds.push(at);
        }
        if let Some(fold) = md_core::board_fold_rules::board_fold(board) {
            let x = fold.after_column as f32 + 0.5;
            let open = |row: i32| fold.door_rows.contains(&(row as f64));
            for row in 0..grid.rows as i32 {
                let at = grid.at(x, row as f32);
                if !open(row) {
                    self.over.push(slab(at, unit, (0.07, TILE_SPACING), 0.0, rgba(0xc9a86a, 0.85)));
                } else {
                    for (side, y) in [(row - 1, -0.5), (row + 1, 0.5)] {
                        if !open(side) {
                            self.over.push(slab(shift(at, 0.0, y * TILE_SPACING), unit, (0.12, 0.12), 0.06, rgba(0xf1d79a, 1.0)));
                        }
                    }
                }
            }
        }
        self.read_colossus(board, grid, fresh);
    }

    fn read_colossus(&mut self, board: &md_core::state::Board, grid: &Grid, fresh: bool) {
        let Some(state) = board.rest.get("colossus").filter(|c| !c.is_null()) else {
            self.colossus = None;
            return;
        };
        let n = |key: &str| md_core::state::nni_value(state.get(key));
        let cycle: Vec<Suit> = state.get("cycle").and_then(Value::as_array).into_iter().flatten().filter_map(|s| Suit::from_name(s.as_str()?)).collect();
        let Some(&suit) = cycle.get(n("step") as usize % cycle.len().max(1)) else { return };
        let (_, top) = grid.at(0.0, 0.0);
        let (left, _) = grid.at((grid.columns as f32 - 1.0) / 2.0, 0.0);
        let now = Colossus {
            suit,
            hits: n("hits") as u32,
            most: n("hitsMax").max(1.0) as u32,
            turns: n("turnsLeft") as u32,
            center: (left, top - 1.5 * TILE_SPACING * grid.scale),
            size: ((grid.column_spacing() + CARD_W) * grid.scale, (TILE_SPACING + CARD_H) * grid.scale),
            seed: board.level as u32 * 7919,
        };
        if state.get("status").and_then(Value::as_str) == Some("standing") {
            if !fresh && self.colossus.is_some_and(|was| now.hits < was.hits) {
                self.flash = FLASH_MS;
            }
            self.fall = 0.0;
        } else if fresh || self.colossus.is_none() {
            self.colossus = None;
            return;
        } else if self.fall <= 0.0 {
            self.fall = FALL_MS;
            self.flash = FLASH_MS;
        }
        self.colossus = Some(now);
    }

    pub fn step(&mut self, dt: f32) {
        self.clock += dt / 1000.0;
        self.flash = (self.flash - dt).max(0.0);
        self.settle = (self.settle - dt).max(0.0);
        if self.fall > 0.0 {
            self.fall -= dt;
            if self.fall <= 0.0 {
                self.colossus = None;
            }
        }
    }

    pub fn draw_under(&self, out: &mut Vec<CardInstance>) {
        let start = out.len();
        out.extend_from_slice(&self.under);
        if self.settle > 0.0 {
            // The slabs drop into place.
            let lift = 0.18 * (self.settle / SETTLE_MS).powi(2);
            out[start..].iter_mut().for_each(|q| q.lift = lift);
        }
    }

    pub fn draw_over(&self, out: &mut Vec<CardInstance>, still: bool) {
        out.extend_from_slice(&self.over);
        let pairs = (self.seeds.len() / 2) as f32;
        let bright = 1.0 - 0.6 / (1.0 + (1.0 + pairs).log2());
        let glow = bright * if still { 1.0 } else { 0.75 + 0.25 * (self.clock * 2.4).sin() };
        for &at in &self.seeds {
            let light = CardInstance { kind: KIND_LIGHT, center: [at.0, at.1], size: [self.unit, self.unit], color: rgba(0xffcf6a, 0.7 * glow), ..Default::default() };
            out.push(light);
            out.push(diamond(at, 0.22 * self.unit, rgba(0xffcf6a, 0.5 + 0.5 * glow)));
        }
        if let Some(c) = &self.colossus {
            self.draw_colossus(c, out, still);
        }
    }

    fn draw_colossus(&self, c: &Colossus, out: &mut Vec<CardInstance>, still: bool) {
        let gone = if self.fall > 0.0 { 1.0 - self.fall / FALL_MS } else { 0.0 };
        let alpha = 1.0 - gone * gone;
        let drop = if still { 0.0 } else { gone * gone * 0.12 * c.size.1 };
        let center = [c.center.0, c.center.1 + drop];
        let mut body = paint::element_back(paint::sheet(), c.suit, c.seed);
        body.center = center;
        body.size = [c.size.0, c.size.1];
        body.params[1] = (0.15 + 0.85 * (1.0 - c.hits as f32 / c.most as f32)).min(1.0);
        body.color = rgba(0xffffff, alpha);
        body.glow = rgba(c.suit.rim(), 0.9);
        body.tilt = if still { 0.0 } else { gone * 0.12 };
        out.push(CardInstance { ..body });
        if self.flash > 0.0 && !still {
            let light = CardInstance { kind: KIND_LIGHT, center, size: [c.size.0 * 1.8, c.size.1 * 1.6], color: rgba(c.suit.rim(), 0.8 * self.flash / FLASH_MS), ..Default::default() };
            out.push(light);
        }
        if gone > 0.0 {
            return;
        }
        // The hits it still takes, lit, and those it has taken.
        let pip = (c.size.0 / (c.most as f32 + 1.0)).min(0.2 * self.unit);
        let row = c.center.1 + 0.36 * c.size.1;
        out.push(slab((c.center.0, row), self.unit, ((c.most as f32 + 0.6) * pip / self.unit, 0.28), 0.1, rgba(0x07060b, 0.8)));
        for i in 0..c.most {
            let at = (c.center.0 + (i as f32 - (c.most as f32 - 1.0) / 2.0) * pip, row);
            out.push(diamond(at, pip * 0.7, if i < c.hits { rgba(c.suit.rim(), 1.0) } else { rgba(0x4a4338, 1.0) }));
        }
        // The turns before it breaks.
        let at = (c.center.0, c.center.1 - 0.36 * c.size.1);
        out.push(slab(at, self.unit, (0.42, 0.28), 0.1, rgba(0x07060b, 0.85)));
        let card = [CARD_W * self.unit * 1.4, CARD_H * self.unit * 1.4];
        let digits = c.turns.to_string();
        for (i, d) in digits.chars().enumerate() {
            if let Some(entry) = paint::sheet().get(&format!("digit-{d}")) {
                let x = at.0 + (i as f32 - (digits.len() as f32 - 1.0) / 2.0) * 0.115 * self.unit;
                out.push(CardInstance { center: [x, at.1 + 0.002 * card[1]], size: card, ..paint::picture(entry, rgba(0xffd098, 1.0)) });
            }
        }
    }
}
