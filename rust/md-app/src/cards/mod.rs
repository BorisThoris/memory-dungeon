//! The board as the player sees it. `visible` is what a face-down card may tell, `look` what a card shows (pure, tested
//! without a GPU), `paint` turns a look into quads, `motion` moves them, `props` draws what is not a card, `fire` is the
//! combo's, `gallery` lays out one card per marking for pictures.

pub mod fire;
pub mod gallery;
pub mod look;
pub mod motion;
pub mod paint;
pub mod props;
pub mod visible;

/// An sRGB colour `0xrrggbb` with an alpha of 0..1.
pub fn rgba(hex: u32, alpha: f32) -> [u8; 4] {
    [(hex >> 16) as u8, (hex >> 8) as u8, hex as u8, (alpha.clamp(0.0, 1.0) * 255.0).round() as u8]
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Suit {
    Ember,
    Tide,
    Moss,
    Bone,
}

impl Suit {
    pub const ALL: [Suit; 4] = [Suit::Ember, Suit::Tide, Suit::Moss, Suit::Bone];

    pub fn from_name(name: &str) -> Option<Suit> {
        Suit::ALL.into_iter().find(|s| s.name() == name)
    }
    pub fn name(self) -> &'static str {
        ["ember", "tide", "moss", "bone"][self as usize]
    }
    /// The shader's number for it.
    pub fn code(self) -> u32 {
        self as u32 + 1
    }
    /// `TILE_SUIT_CATALOG`'s hue.
    pub fn hue(self) -> u32 {
        [0xe0713c, 0x3f9fd8, 0x6fb64a, 0xd8cfb4][self as usize]
    }
    /// The quiet line round its cards (`ElementCardMaterial.tsx`).
    pub fn rim(self) -> u32 {
        [0xff8a2a, 0x5fb8f2, 0x7fcf52, 0xcfeeff][self as usize]
    }
}
