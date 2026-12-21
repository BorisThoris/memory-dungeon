//! The card atlas: one 2048x2048 RGBA texture holding the card back, the face frame and every face panel the game
//! deals, each in its own cell with a gutter so mips do not bleed. `bake-atlas` writes it from the repo's art
//! (`src/renderer/assets`, read by path); the game loads the PNG and builds the mips at load.
//!
//! Which panel a card shows is the TS game's rule (`weightedFacePanelPool.ts`, `resolveCardIllustrationUrl.ts`):
//! a weighted strip of 200 slots (70% common, 20% uncommon, 10% rare panels), a digit symbol picks slot
//! `(n - 1) % 200`, any other symbol slot `hashPairKey(pairKey) % 200`.

pub const ATLAS_SIZE: u32 = 2048;
/// A cell's stride; its content is inset by `GUTTER` on every side.
pub const CELL_W: u32 = 204;
pub const CELL_H: u32 = 292;
pub const GUTTER: u32 = 8;
pub const CONTENT_W: u32 = CELL_W - 2 * GUTTER;
pub const CONTENT_H: u32 = CELL_H - 2 * GUTTER;
pub const COLUMNS: u32 = ATLAS_SIZE / CELL_W;
pub const ROWS: u32 = ATLAS_SIZE / CELL_H;
/// A face panel keeps its own aspect (520x592) at the top of its cell.
pub const PANEL_W: u32 = CONTENT_W;
pub const PANEL_H: u32 = CONTENT_W * 592 / 520;

pub const CELL_BACK: u32 = 0;
pub const CELL_FRONT: u32 = 1;
pub const CELL_FIRST_PANEL: u32 = 2;

/// Face panels (1-based) the TS game deals to no card (`SPOILED_FACE_PANEL_NUMBERS`).
pub const SPOILED_FACE_PANELS: [u32; 15] = [1, 2, 12, 23, 26, 48, 50, 52, 56, 65, 71, 73, 77, 79, 80];
pub const FACE_PANEL_COUNT: u32 = 80;

/// Repo-relative paths of the art the atlas is baked from.
pub const BACK_ART: &str = "src/renderer/assets/textures/cards/card-back-painted.webp";
pub const FRONT_ART: &str = "src/renderer/assets/textures/cards/front-face.webp";
pub fn face_panel_art(number: u32) -> String {
    format!("src/renderer/assets/cards/illustrations/face-panel-{number:02}.webp")
}

/// The panels dealt to cards, in file order: the atlas holds them from `CELL_FIRST_PANEL` on.
pub fn dealt_panels() -> Vec<u32> {
    (1..=FACE_PANEL_COUNT).filter(|n| !SPOILED_FACE_PANELS.contains(n)).collect()
}

/// `buildWeightedFacePanelFallbackStrip`, as atlas cells.
pub fn weighted_panel_strip() -> Vec<u32> {
    let dealt = |from: u32, to: u32| -> Vec<u32> { (from + 1..=to).filter(|n| !SPOILED_FACE_PANELS.contains(n)).collect() };
    let (common, uncommon, rare) = (dealt(0, 48), dealt(48, 72), dealt(72, 80));
    let order = dealt_panels();
    let cell = |n: u32| CELL_FIRST_PANEL + order.iter().position(|&p| p == n).unwrap() as u32;
    let mut strip = Vec::with_capacity(200);
    strip.extend((0..140).map(|i| cell(common[i % common.len()])));
    strip.extend((0..40).map(|i| cell(uncommon[i % uncommon.len()])));
    strip.extend((0..20).map(|i| cell(rare[i % rare.len()])));
    strip
}

/// `hashPairKey`: `(h * 31 + charCode) | 0` over UTF-16 units, then `Math.abs`.
pub fn hash_pair_key(pair_key: &str) -> u32 {
    let mut h: i32 = 0;
    for unit in pair_key.encode_utf16() {
        h = h.wrapping_mul(31).wrapping_add(unit as i32);
    }
    (h as i64).unsigned_abs() as u32
}

/// `resolveCardIllustrationUrl` with the game's registry (no per-symbol art), as an atlas cell.
pub fn panel_cell_for(symbol: &str, pair_key: &str, strip: &[u32]) -> u32 {
    let sym = symbol.trim();
    let len = strip.len() as i64;
    if (1..=4).contains(&sym.len()) && sym.bytes().all(|b| b.is_ascii_digit()) {
        let n: i64 = sym.parse().unwrap_or(0);
        return strip[((n - 1) % len + len) as usize % strip.len()];
    }
    strip[hash_pair_key(pair_key) as usize % strip.len()]
}

/// The top-left texel of a cell's content.
pub fn cell_origin(cell: u32) -> (u32, u32) {
    ((cell % COLUMNS) * CELL_W + GUTTER, (cell / COLUMNS) * CELL_H + GUTTER)
}

/// A decoded RGBA8 image (the atlas, level 0).
pub struct Image {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

/// Decodes the baked atlas PNG (RGBA8 or RGB8).
pub fn decode_png(bytes: &[u8]) -> Result<Image, String> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::EXPAND);
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let mut buf = vec![0; reader.output_buffer_size().ok_or("png: no size")?];
    let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
    buf.truncate(info.buffer_size());
    let rgba = match info.color_type {
        png::ColorType::Rgba => buf,
        png::ColorType::Rgb => buf.chunks_exact(3).flat_map(|p| [p[0], p[1], p[2], 255]).collect(),
        other => return Err(format!("png: colour type {other:?}")),
    };
    Ok(Image { width: info.width, height: info.height, rgba })
}

/// The mip chain below level 0, by a 2x2 box filter (sRGB treated as linear: cheap and close enough for card art).
pub fn mip_chain(base: &Image) -> Vec<Image> {
    let mut levels = Vec::new();
    let (mut w, mut h) = (base.width, base.height);
    let mut prev: &[u8] = &base.rgba;
    let mut owned: Vec<u8>;
    while w > 1 || h > 1 {
        let (nw, nh) = ((w / 2).max(1), (h / 2).max(1));
        owned = vec![0u8; (nw * nh * 4) as usize];
        for y in 0..nh {
            for x in 0..nw {
                for c in 0..4 {
                    let at = |xx: u32, yy: u32| prev[((yy.min(h - 1) * w + xx.min(w - 1)) * 4 + c) as usize] as u32;
                    let sum = at(2 * x, 2 * y) + at(2 * x + 1, 2 * y) + at(2 * x, 2 * y + 1) + at(2 * x + 1, 2 * y + 1);
                    owned[((y * nw + x) * 4 + c) as usize] = ((sum + 2) / 4) as u8;
                }
            }
        }
        levels.push(Image { width: nw, height: nh, rgba: owned });
        prev = &levels.last().unwrap().rgba;
        w = nw;
        h = nh;
    }
    levels
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_atlas_holds_every_dealt_panel() {
        assert_eq!(dealt_panels().len(), 65);
        assert!(CELL_FIRST_PANEL + 65 <= COLUMNS * ROWS, "{} cells", COLUMNS * ROWS);
        assert!(PANEL_H <= CONTENT_H);
    }

    #[test]
    fn hash_pair_key_matches_the_ts_hash() {
        // Values from `hashPairKey` in Node.
        assert_eq!(hash_pair_key(""), 0);
        assert_eq!(hash_pair_key("1-0"), 48_532);
        assert_eq!(hash_pair_key("a"), 97);
        assert_eq!(hash_pair_key("a-very-long-pair-key-xx"), 313_421_573);
    }

    #[test]
    fn digits_pick_their_slot() {
        let strip = weighted_panel_strip();
        assert_eq!(strip.len(), 200);
        assert_eq!(panel_cell_for("01", "x", &strip), strip[0]);
        assert_eq!(panel_cell_for("201", "x", &strip), strip[0]);
        assert_eq!(panel_cell_for("A", "1-0", &strip), strip[48_532 % 200]);
    }
}
