//! The board's cards: one instanced draw of quads, in the order they lie on each other. A card is its body (its back
//! or its face) and a quad for each mark it wears; every quad of a card carries the card's own place and turn, so the
//! marks bend and fly with it. What a card shows is decided by the caller; here it is only drawn.

pub mod gpu;
pub mod sheet;

use bytemuck::{Pod, Zeroable};

/// The painted back, from the card atlas.
pub const KIND_BACK: u32 = 0;
/// An element's back, from the marks sheet, inked its own way by `params.x` (`ink_seed`). `params.y`
/// cracks it (0..1), for the Colossus.
pub const KIND_ELEMENT_BACK: u32 = 1;
/// The face: the frame, and the panel named by `with_panel`.
pub const KIND_FACE: u32 = 2;
/// A picture from the marks sheet, times `color`.
pub const KIND_MARK: u32 = 3;
/// A line round the card in `color`: `params` is how far outside the card's edge its middle runs, and its half width,
/// in card units (a card is 0.74 x 1.08).
pub const KIND_RIM: u32 = 4;
/// The light round a charged card, in `color`; it breathes unless `params.x` is 1.
pub const KIND_CHARGE: u32 = 5;
/// A flat box in `color`: `params` is its corner radius and how soft its edge is, in card units.
pub const KIND_BOX: u32 = 6;
/// A flat diamond in `color`.
pub const KIND_DIAMOND: u32 = 7;
/// Fire round the card, from `color` to `glow`: `params` is how much of it (0..1) and its own clock.
pub const KIND_FIRE: u32 = 8;
/// A soft round light in `color`, added to what is under it.
pub const KIND_LIGHT: u32 = 9;
const KIND_MASK: u32 = 0xff;
const SUIT_SHIFT: u32 = 8;
/// A numbered card's picture sits on a dark panel.
const PANELLED: u32 = 1 << 11;
const CELL_SHIFT: u32 = 16;

pub const CARD_W: f32 = 0.74;
pub const CARD_H: f32 = 1.08;

/// One quad of a card.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct CardInstance {
    /// The card's centre and size, in pixels.
    pub center: [f32; 2],
    pub size: [f32; 2],
    /// 0 = face down .. 1 = face up.
    pub turn: f32,
    /// Its lean in the board's plane, in radians.
    pub tilt: f32,
    /// How far it is raised: 0.1 draws it a tenth larger.
    pub lift: f32,
    /// Its lean away from the player (top edge back), in radians.
    pub pitch: f32,
    /// The part of the card the quad covers: x, y, width, height, the card being 0..1.
    pub area: [f32; 4],
    /// The part of its texture, 65535 being the whole.
    pub uv: [u16; 4],
    pub params: [f32; 2],
    /// sRGB, as a designer writes it.
    pub color: [u8; 4],
    /// A second colour: a body's element rim.
    pub glow: [u8; 4],
    pub kind: u32,
}

impl Default for CardInstance {
    fn default() -> Self {
        CardInstance {
            center: [0.0; 2],
            size: [0.0; 2],
            turn: 0.0,
            tilt: 0.0,
            lift: 0.0,
            pitch: 0.0,
            area: [0.0, 0.0, 1.0, 1.0],
            uv: [0, 0, 65535, 65535],
            params: [0.0; 2],
            color: [255; 4],
            glow: [0; 4],
            kind: KIND_BACK,
        }
    }
}

impl CardInstance {
    pub fn kind(&self) -> u32 {
        self.kind & KIND_MASK
    }

    /// The element whose colours the shader inks with: 1 ember, 2 tide, 3 moss, 4 bone, 0 none.
    pub fn with_suit(mut self, suit: u32) -> Self {
        self.kind |= suit << SUIT_SHIFT;
        self
    }

    /// The face's picture (an atlas cell), and whether it sits on the dark panel.
    pub fn with_panel(mut self, cell: u32, panelled: bool) -> Self {
        self.kind |= cell << CELL_SHIFT | if panelled { PANELLED } else { 0 };
        self
    }
}

/// How a card's back is inked (`cardBackInkSeed`), packed in one number: its petals, its hatching's angle, its phase.
pub fn ink_seed(layout_seed: u32) -> f32 {
    let petals = layout_seed % 4;
    let phase = (layout_seed >> 3) % 360;
    let hatch = (layout_seed >> 12) % 4;
    (petals + 4 * hatch) as f32 + phase as f32 / 360.0
}
