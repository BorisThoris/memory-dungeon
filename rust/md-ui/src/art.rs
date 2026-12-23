//! The UI art sheet: one 2048x2048 texture with the menu's backdrop, the relics, the wares and the dock's glyphs.
//! `bake-ui` paints it and the game reads it, both by this layout.

pub const SHEET: u32 = 2048;
/// The backdrop (16:9) fills the top; icons follow in rows of cells with a clear border.
pub const BACKDROP: [u32; 4] = [0, 0, 2048, 1152];
const CELL: u32 = 108;
const INSET: u32 = 4;
const PER_ROW: u32 = SHEET / CELL;

pub const RELICS: &[&str] = &[
    "almanac", "anvil", "bellows", "blood_price", "bone_heart", "cartographers_pin", "chalk_mark", "cinder_heart", "clean_sweep",
    "compass_needle", "conduit_coil", "conduit_lens", "cornerstone", "deep_pockets", "echo_bell", "echo_drum", "flint", "frenzy_dial",
    "fuse_cord", "gamblers_purse", "gilded_chain", "glass_crown", "gleaners_basket", "gravediggers_spade", "heavy_mallet", "hot_streak",
    "interest_coin", "jewelers_loupe", "keystone", "kinship_knot", "lead_apron", "lodestone", "long_look", "masons_square", "mend_thread",
    "minted_halo", "misers_purse", "moss_heart", "pendulum", "plumb_line", "powder_keg", "quench_tongs", "scouts_cord", "scythe",
    "second_wind", "sickle", "spyglass", "stasis_anchor", "stasis_seal", "surveyors_chain", "tallow_candle", "tide_heart", "whisper_coin",
];
pub const WARES: &[&str] = &["bomb", "inscribe", "miss", "peek", "shuffle", "sweep"];
/// The dock's glyphs (`RUN_SHELL_GLYPHS`), white, so the game tints them.
pub const GLYPHS: &[&str] = &[
    "shuffle", "pin", "peek", "bomb", "sweep", "inscribe", "crucible", "storm_glass", "misers_purse", "still_bell", "ignite", "hold",
    "carve", "reprise", "undo", "greet", "fit", "exit",
];
pub const CREST: &str = "crest";

/// The icons in sheet order: `relic/<id>`, `ware/<id>`, `glyph/<id>`, then the crest.
pub fn icons() -> impl Iterator<Item = (&'static str, &'static str)> {
    let kind = |kind: &'static str, ids: &'static [&'static str]| ids.iter().map(move |id| (kind, *id));
    kind("relic", RELICS).chain(kind("ware", WARES)).chain(kind("glyph", GLYPHS)).chain([("ui", CREST)])
}

/// An icon's rectangle in the sheet, in texels.
pub fn icon_rect(kind: &str, id: &str) -> Option<[u32; 4]> {
    let slot = icons().position(|(k, i)| k == kind && i == id)? as u32;
    let size = CELL - 2 * INSET;
    Some([(slot % PER_ROW) * CELL + INSET, BACKDROP[3] + (slot / PER_ROW) * CELL + INSET, size, size])
}

/// A sheet rectangle as texture coordinates.
pub fn uv(rect: [u32; 4]) -> [f32; 4] {
    rect.map(|v| v as f32 / SHEET as f32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_icon_has_its_own_cell_on_the_sheet() {
        let mut seen = std::collections::HashSet::new();
        for (kind, id) in icons() {
            let [x, y, w, h] = icon_rect(kind, id).unwrap();
            assert!(x + w <= SHEET && y + h <= SHEET, "{kind}/{id} runs off the sheet");
            assert!(seen.insert((x, y)), "{kind}/{id} shares a cell");
        }
    }
}
