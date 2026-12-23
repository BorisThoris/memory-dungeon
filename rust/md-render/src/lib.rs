//! Memory Dungeon's renderer (`docs/rust-rewrite/PLAN.md` 2.3): wgpu, the board as one instanced draw over a card
//! atlas, the HUD as quads and 8x8 glyphs. It knows nothing of the rules: `md-app` turns md-core's run into
//! `CardInstance`s and `UiInstance`s.

pub mod atlas;
pub mod cards;
pub mod layout;
pub mod renderer;
pub mod rooms;

pub use cards::CardInstance;
pub use renderer::{Renderer, UiInstance, UI_GLYPH, UI_IMAGE, UI_SOLID};

/// An sRGB colour (as designers write it) as the linear unorm bytes the shaders blend in.
pub fn srgb(r: u8, g: u8, b: u8, a: u8) -> [u8; 4] {
    let lin = |c: u8| {
        let c = c as f32 / 255.0;
        let l = if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) };
        (l * 255.0 + 0.5) as u8
    };
    [lin(r), lin(g), lin(b), a]
}

/// HUD drawing helpers: rectangles and lines of 8x8 text, appended to a quad list.
pub mod hud {
    use crate::renderer::{cell_uv, glyph_uv, UiInstance, UI_GLYPH, UI_IMAGE, UI_SOLID};

    pub fn rect(out: &mut Vec<UiInstance>, x: f32, y: f32, w: f32, h: f32, color: [u8; 4]) {
        out.push(UiInstance { rect: [x, y, w, h], uv: [0.0; 4], color, kind: UI_SOLID });
    }

    pub fn image(out: &mut Vec<UiInstance>, x: f32, y: f32, w: f32, h: f32, cell: u32, color: [u8; 4]) {
        out.push(UiInstance { rect: [x, y, w, h], uv: cell_uv(cell), color, kind: UI_IMAGE });
    }

    /// The width of `text` at glyph size `px`.
    pub fn text_width(text: &str, px: f32) -> f32 {
        text.chars().count() as f32 * px
    }

    /// One line of text with its top-left at (x, y); glyphs are `px` square, snapped to whole pixels.
    pub fn text(out: &mut Vec<UiInstance>, x: f32, y: f32, px: f32, color: [u8; 4], text: &str) {
        let px = px.round().max(8.0);
        let (x, y) = (x.round(), y.round());
        for (i, c) in text.chars().enumerate() {
            if c != ' ' {
                out.push(UiInstance { rect: [x + i as f32 * px, y, px, px], uv: glyph_uv(c), color, kind: UI_GLYPH });
            }
        }
    }

    /// Text centred on `cx`, with a one-pixel-per-glyph-pixel drop shadow.
    pub fn text_centered(out: &mut Vec<UiInstance>, cx: f32, y: f32, px: f32, color: [u8; 4], s: &str) {
        let px = px.round().max(8.0);
        let x = cx - text_width(s, px) / 2.0;
        let shadow = (px / 8.0).max(1.0);
        text(out, x + shadow, y + shadow, px, [0, 0, 0, color[3]], s);
        text(out, x, y, px, color, s);
    }
}
