//! `tile-symbol-catalog.ts`: the faces a floor's pairs are drawn from (English labels, as the soak runs).

use crate::state::nni;

pub struct SymbolEntry {
    pub symbol: String,
    pub label: String,
}

const LETTERS: [&str; 30] = [
    "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X",
    "Y", "Z", "1", "2", "3", "4",
];

const CALLSIGNS: [(&str, &str); 30] = [
    ("AL", "Alder"), ("BR", "Briar"), ("CR", "Crown"), ("DK", "Dusk"), ("EL", "Ember"), ("FL", "Flare"), ("GL", "Gale"),
    ("HR", "Harbor"), ("IV", "Ivory"), ("JN", "Juniper"), ("KT", "Kestrel"), ("LN", "Lantern"), ("MR", "Meteor"),
    ("NV", "Nova"), ("OR", "Oracle"), ("PR", "Prism"), ("QT", "Quartz"), ("RV", "Raven"), ("SL", "Signal"),
    ("TR", "Torrent"), ("UL", "Umber"), ("VL", "Velvet"), ("WR", "Whisper"), ("XR", "Xylo"), ("YS", "Yonder"),
    ("ZT", "Zephyr"), ("C1", "Cipher"), ("D2", "Drift"), ("E3", "Echo"), ("F4", "Fathom"),
];

pub const SYMBOL_BAND_LAST_LEVEL_NUMERIC: f64 = 8.0;
pub const SYMBOL_BAND_LAST_LEVEL_LETTER: f64 = 16.0;

pub fn get_symbol_set_index_for_level(level: f64) -> usize {
    let l = nni(level).max(1.0);
    if l <= SYMBOL_BAND_LAST_LEVEL_NUMERIC {
        0
    } else if l <= SYMBOL_BAND_LAST_LEVEL_LETTER {
        1
    } else {
        2
    }
}

/// `getSymbolSetForLevel`.
pub fn get_symbol_set_for_level(level: f64) -> Vec<SymbolEntry> {
    match get_symbol_set_index_for_level(level) {
        0 => (1..=30).map(|n| SymbolEntry { symbol: format!("{n:02}"), label: format!("{n:02}") }).collect(),
        1 => LETTERS.iter().map(|s| SymbolEntry { symbol: s.to_string(), label: s.to_string() }).collect(),
        _ => CALLSIGNS.iter().map(|(s, l)| SymbolEntry { symbol: s.to_string(), label: l.to_string() }).collect(),
    }
}

/// `ALL_TILE_SYMBOLS_FOR_GALLERY`: letters, numbers, callsigns.
pub fn all_tile_symbols_for_gallery() -> Vec<SymbolEntry> {
    let mut all = get_symbol_set_for_level(SYMBOL_BAND_LAST_LEVEL_LETTER);
    all.extend(get_symbol_set_for_level(1.0));
    all.extend(get_symbol_set_for_level(SYMBOL_BAND_LAST_LEVEL_LETTER + 1.0));
    all
}
