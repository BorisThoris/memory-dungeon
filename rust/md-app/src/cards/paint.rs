//! A look as quads: each side of a card is its body and then its marks, laid out in the card's own 0..1.

use super::look::{CardLook, Mark};
use super::{rgba, Suit};
use md_render::cards::sheet::{Entry, Sheet};
use md_render::cards::*;
use std::sync::OnceLock;

static SHEET: OnceLock<Sheet> = OnceLock::new();

/// Keeps the marks sheet's table for every board from now on (the loading screen calls it).
pub fn keep_sheet(sheet: Sheet) {
    let _ = SHEET.set(sheet);
}

pub fn sheet() -> &'static Sheet {
    SHEET.get_or_init(Sheet::default)
}

/// One card, painted: the quads of each side, still without a place on the board.
#[derive(Clone, Debug, Default)]
pub struct Painted {
    pub back: Vec<CardInstance>,
    pub face: Vec<CardInstance>,
}

/// The size of the canvas the status marks are painted on, and how far its plane hangs over the card.
const CANVAS: (f32, f32) = (256.0, 374.0);
const PLANE: (f32, f32) = (1.08, 1.04);

struct Brush<'a> {
    sheet: &'a Sheet,
    out: Vec<CardInstance>,
    /// The light of a charged card.
    light: u32,
}

/// A line round the card, its middle `out` card units outside the edge.
pub fn rim(color: [u8; 4], out: f32, half: f32) -> CardInstance {
    let (px, py) = ((out + half + 0.02).max(0.0) / CARD_W, (out + half + 0.02).max(0.0) / CARD_H);
    CardInstance { kind: KIND_RIM, color, params: [out, half], area: [-px, -py, 1.0 + 2.0 * px, 1.0 + 2.0 * py], ..Default::default() }
}

/// A picture of the sheet where it was painted.
pub fn picture(entry: &Entry, color: [u8; 4]) -> CardInstance {
    CardInstance { kind: KIND_MARK, uv: entry.uv(), area: entry.area, color, ..Default::default() }
}

impl Brush<'_> {
    fn stamp(&mut self, name: &str) {
        self.tinted(name, rgba(0xffffff, 1.0));
    }

    fn tinted(&mut self, name: &str, color: [u8; 4]) {
        if let Some(entry) = self.sheet.get(name) {
            self.out.push(picture(entry, color));
        }
    }

    /// A picture painted in the middle, moved to a place in card units from the card's middle (y up).
    fn at(&mut self, name: &str, (x, y): (f32, f32), scale: f32, color: [u8; 4]) {
        if let Some(entry) = self.sheet.get(name) {
            let [ax, ay, aw, ah] = entry.area;
            let place = |a: f32, size: f32, at: f32| (a - 0.5) * scale + 0.5 + at / size;
            let area = [place(ax, CARD_W, x), place(ay, CARD_H, -y), aw * scale, ah * scale];
            self.out.push(CardInstance { area, ..picture(entry, color) });
        }
    }

    /// A number, its middle at a point of the marks' canvas.
    fn count(&mut self, n: u32, (x, y): (f32, f32), scale: f32, color: u32) {
        let digits = n.to_string();
        let step = 27.0 * scale;
        let left = x - step * (digits.len() as f32 - 1.0) / 2.0;
        for (i, d) in digits.chars().enumerate() {
            let at = ((left + i as f32 * step) / CANVAS.0 - 0.5, 0.5 - y / CANVAS.1);
            self.at(&format!("digit-{d}"), (at.0 * PLANE.0 * CARD_W, at.1 * PLANE.1 * CARD_H), scale, rgba(color, 1.0));
        }
    }

    fn mark(&mut self, mark: &Mark, face: bool, still: bool) {
        let side = if face { "face" } else { "back" };
        match mark {
            Mark::Snow => self.stamp("snow"),
            Mark::Veil => self.stamp("veil"),
            Mark::Ice(n) => {
                self.stamp("ice");
                self.count(*n, (CANVAS.0 - 58.0, 48.0), 1.0, 0xd7f6ff);
            }
            Mark::Vines => self.stamp(&format!("vines-{side}")),
            Mark::Band => self.stamp("band"),
            Mark::Fuse(n, beside) => {
                self.stamp(if *beside { "flames-beside-ice" } else { "flames" });
                self.count(*n, (if *beside { 58.0 } else { CANVAS.0 - 58.0 }, 48.0), 1.0, 0xffd098);
            }
            Mark::Lock(word) => {
                self.stamp(&format!("lock-{side}"));
                self.stamp(&format!("word-{word}"));
            }
            Mark::Rime => self.stamp("rime"),
            Mark::Seeds(n, beside) => self.stamp(&format!("seeds-{n}{}", if *beside { "-beside-rime" } else { "" })),
            Mark::Bloom(low) => self.at("bloom", (0.0, if *low { -73.0 / CANVAS.1 * PLANE.1 * CARD_H } else { 0.0 }), 1.0, rgba(0xffffff, 1.0)),
            Mark::Turncoat(suit) => self.stamp(&format!("turncoat-{}", suit.name())),
            Mark::Footprint => self.stamp("footprint"),
            Mark::Three => self.stamp("three"),
            Mark::Sequence(n) => self.stamp(&format!("seq-{}", n.min(&3))),
            Mark::Hourglass(n) => {
                self.stamp("hourglass");
                self.count(*n, (102.0, CANVAS.1 - 59.0), 56.0 / 48.0, 0xffd766);
            }
            Mark::Ring(color) => {
                self.out.push(rim(rgba(0x050409, 0.56), 0.021, 0.0205));
                self.out.push(rim(rgba(*color, 0.74), 0.007, 0.02));
            }
            Mark::Ward => self.at("ward", (-0.36 * CARD_W, 0.4 * CARD_H), 1.0, rgba(0xff7a6a, 0.88)),
            Mark::Bounty => self.at("ring", (0.36 * CARD_W, -0.4 * CARD_H), 1.0, rgba(0x5ee0c8, 0.88)),
            Mark::Sticky => self.at("ring", (0.34 * CARD_W, 0.39 * CARD_H), 1.0, rgba(0xec8048, 0.88)),
            Mark::Anchor => self.at("anchor", (-0.34 * CARD_W, 0.39 * CARD_H), 1.0, rgba(0x5fe0cf, 0.88)),
            Mark::Aimed => self.at("ring", (0.36 * CARD_W, 0.4 * CARD_H), 1.0, rgba(0x59b4d9, 0.88)),
            Mark::SwapFirst => self.at("ring", (0.0, 0.42 * CARD_H), 1.6, rgba(0xf2f9ff, 0.95)),
            Mark::Seen => self.at("seen", (-0.22, 0.285), 1.0, rgba(0xffffff, 1.0)),
            Mark::Pin => self.at("pin", (0.22, 0.285), 1.0, rgba(0xffffff, 1.0)),
            Mark::Trait(kind) => {
                let at = (0.0, if face { -0.345 } else { -0.37 });
                self.at("trait-plate", at, 1.0, rgba(0xffffff, 1.0));
                self.at(&format!("trait-{kind}"), at, 1.0, rgba(super::look::trait_color(kind), 1.0));
            }
            Mark::Pickup(kind) => {
                let color = match kind.as_str() {
                    "score_glint" => 0x87eafa,
                    "meteor_shard" => 0xffb561,
                    _ => 0xc58bff,
                };
                let at = (0.28 * CARD_W, 0.37 * CARD_H);
                self.at(&format!("pickup-{kind}-edge"), at, 1.0, rgba(0xffffff, 1.0));
                self.at(&format!("pickup-{kind}"), at, 1.0, rgba(color, 1.0));
            }
            Mark::Wanderer => self.at("wanderer", (-0.22, 0.36), 1.0, rgba(0xffffff, 1.0)),
            Mark::Sleeper => self.at("sleeper", (-0.22, 0.36), 1.0, rgba(0xffffff, 1.0)),
            Mark::Curse => self.tinted("curse", rgba(0xc49cff, 0.88)),
            Mark::Edition(n) => {
                self.stamp("edition-plate");
                let digits = n.to_string();
                for (i, d) in digits.chars().enumerate() {
                    let x = (i as f32 - (digits.len() as f32 - 1.0) / 2.0) * 0.068;
                    self.at(&format!("edition-{d}"), (x, -0.34 * CARD_H), 1.0, rgba(0xf8e5b7, 1.0));
                }
            }
            Mark::Charge => self.out.push(CardInstance { kind: KIND_CHARGE, color: rgba(self.light, 1.0), params: [if still { 1.0 } else { 0.0 }, 0.0], area: [-0.08, -0.06, 1.16, 1.12], ..Default::default() }),
            Mark::Edge(color) => self.out.push(rim(rgba(*color, 0.8), 0.006, 0.009)),
        }
    }
}

/// An element's back, whole.
pub fn element_back(sheet: &Sheet, suit: Suit, seed: u32) -> CardInstance {
    let uv = sheet.get(&format!("back-{}", suit.name())).map_or([0; 4], Entry::uv);
    CardInstance { kind: KIND_ELEMENT_BACK, uv, params: [ink_seed(seed), 0.0], ..Default::default() }.with_suit(suit.code())
}

pub fn paint(look: &CardLook, sheet: &Sheet, seed: u32, still: bool) -> Painted {
    let glow = look.suit.map_or([0; 4], |suit| rgba(suit.rim(), 0.8));
    let side = |body: CardInstance, marks: &[Mark], tint: u32, face: bool| {
        let mut brush = Brush { sheet, out: vec![CardInstance { color: rgba(tint, 1.0), glow, ..body }], light: look.suit.map_or(0xffd166, Suit::rim) };
        for mark in marks {
            brush.mark(mark, face, still);
        }
        brush.out
    };
    let back = look.suit.map_or(CardInstance { kind: KIND_BACK, ..Default::default() }, |suit| element_back(sheet, suit, seed));
    let panel = sheet.get("face-panel").map_or([0; 4], Entry::uv);
    let face = CardInstance { kind: KIND_FACE, uv: panel, ..Default::default() }.with_panel(look.cell, look.panelled);
    Painted { back: side(back, &look.back, look.back_tint, false), face: side(face, &look.face, look.face_tint, true) }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Needs the baked sheet (`web/build.sh`); without it there is nothing to check.
    #[test]
    fn every_mark_has_its_picture() {
        let Ok(pack) = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/web/assets/card-marks.pack")) else {
            eprintln!("skipped: card-marks.pack is not baked");
            return;
        };
        let (sheet, _) = Sheet::read(&pack).unwrap();
        let word = |s: &str| s.to_string();
        let mut marks = vec![
            (Mark::Snow, 1), (Mark::Veil, 1), (Mark::Ice(2), 2), (Mark::Vines, 1), (Mark::Band, 1), (Mark::Fuse(3, false), 2), (Mark::Fuse(12, true), 3),
            (Mark::Lock("bound"), 2), (Mark::Lock("frozen"), 2), (Mark::Lock("wait"), 2), (Mark::Rime, 1), (Mark::Bloom(true), 1), (Mark::Footprint, 1),
            (Mark::Three, 1), (Mark::Hourglass(4), 2), (Mark::Ward, 1), (Mark::Bounty, 1), (Mark::Sticky, 1), (Mark::Anchor, 1), (Mark::Aimed, 1),
            (Mark::SwapFirst, 1), (Mark::Seen, 1), (Mark::Pin, 1), (Mark::Wanderer, 1), (Mark::Sleeper, 1), (Mark::Curse, 1), (Mark::Edition(12), 3),
        ];
        marks.extend(["echo", "heavy", "conduit", "stasis"].map(|k| (Mark::Trait(word(k)), 2)));
        marks.extend(["score_glint", "meteor_shard", "curio"].map(|k| (Mark::Pickup(word(k)), 2)));
        marks.extend(Suit::ALL.map(|s| (Mark::Turncoat(s), 1)));
        marks.extend([1, 2, 3].map(|n| (Mark::Sequence(n), 1)));
        marks.extend([1, 2].into_iter().flat_map(|n| [false, true].map(|b| (Mark::Seeds(n, b), 1))));
        for (mark, quads) in marks {
            for face in [false, true] {
                let mut brush = Brush { sheet: &sheet, out: Vec::new(), light: 0 };
                brush.mark(&mark, face, false);
                assert_eq!(brush.out.len(), quads, "{mark:?}");
            }
        }
        for suit in Suit::ALL {
            assert_ne!(element_back(&sheet, suit, 1).uv, [0; 4]);
        }
    }
}
