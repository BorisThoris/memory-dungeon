//! Text: the game's typefaces, rasterised glyph by glyph into one texture as they are first used.
//!
//! No shaping: every language the game ships is written left to right, one glyph a character. Kerning is not applied
//! (the faces keep it in a table fontdue does not read).

use md_render::renderer::{GLYPH_SHEET, GLYPH_SHEET_RESERVED};
use std::collections::HashMap;
use std::hash::{BuildHasher, BuildHasherDefault, DefaultHasher};
use std::rc::Rc;

/// A role in the design, not a file: `bake-ui` says which font files fill it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[repr(u32)]
pub enum Face {
    Title,
    TitleItalic,
    Caps,
    Body,
    BodyItalic,
    Sans,
    SansBold,
}
pub const FACES: usize = 7;
/// The face the shared characters are kept under in the glyph sheet.
const SHARED: Face = Face::Sans;

/// Chinese's own name for itself, compiled in: Settings offers a language whose name can be written, and the rest of the
/// characters load only with it (`fonts/subset-zh.sh`; Noto Sans CJK SC, `fonts/OFL.txt`).
const CHINESE_NAME: &[u8] = include_bytes!("../fonts/noto-sans-sc-name.otf");
/// More than any one page wraps; past it the kept lines are dropped and wrapped again as asked.
const WRAPPED_KEPT: usize = 4096;

#[derive(Clone, Copy, Debug, Default)]
pub struct Glyph {
    /// Texel rectangle in the sheet; zero wide for a space.
    pub rect: [u32; 4],
    /// From the pen on the baseline to the bitmap's top-left, y down.
    pub offset: [f32; 2],
    pub advance: f32,
}

pub struct Fonts {
    /// A face's files in order: the first that has the character draws it (Latin, then Cyrillic).
    faces: [Vec<fontdue::Font>; FACES],
    /// What draws a character none of a face's own files has: one weight for every face, a language's when it is loaded.
    shared: Vec<fontdue::Font>,
    glyphs: HashMap<(Face, char, u32), Glyph>,
    /// Wrapped text by its face, size, width and a hash of it: a page asks for the same lines every frame.
    wrapped: HashMap<(Face, u32, u32, u64), Rc<[String]>>,
    /// The sheet's coverage, one byte a texel.
    pub sheet: Vec<u8>,
    /// Rows changed since they were last uploaded.
    dirty: Option<(u32, u32)>,
    pen: [u32; 2],
    row_height: u32,
    full: bool,
}

/// The pack `bake-ui` writes: a count, then each font as its face, its length and its bytes (all u32 little-endian).
pub fn read_pack(bytes: &[u8]) -> Result<Vec<(u32, &[u8])>, String> {
    let word = |at: usize| Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    let mut at = 4;
    let mut fonts = Vec::new();
    for _ in 0..word(0).ok_or("fonts: empty")? {
        let (face, len) = word(at).zip(word(at + 4)).ok_or("fonts: cut short")?;
        let start = at + 8;
        fonts.push((face, bytes.get(start..start + len as usize).ok_or("fonts: cut short")?));
        at = start + len as usize;
    }
    Ok(fonts)
}

impl Fonts {
    pub fn from_pack(bytes: &[u8]) -> Result<Self, String> {
        let mut faces: [Vec<fontdue::Font>; FACES] = Default::default();
        for (face, data) in read_pack(bytes)? {
            let font = fontdue::Font::from_bytes(data, fontdue::FontSettings::default())?;
            faces.get_mut(face as usize).ok_or("fonts: unknown face")?.push(font);
        }
        if faces.iter().any(Vec::is_empty) {
            return Err("fonts: a face has no font".into());
        }
        Ok(Fonts { faces, ..Self::empty() })
    }

    /// No typefaces yet: enough for a shell that draws nothing (the tests').
    pub fn empty() -> Self {
        let size = GLYPH_SHEET as usize;
        let name = fontdue::Font::from_bytes(CHINESE_NAME, fontdue::FontSettings::default());
        Fonts { shared: name.into_iter().collect(), faces: Default::default(), glyphs: HashMap::new(), wrapped: HashMap::new(), sheet: vec![0; size * size], dirty: None, pen: [0, GLYPH_SHEET_RESERVED + 1], row_height: 0, full: false }
    }

    /// Adds a language's characters, for every face.
    pub fn add_shared(&mut self, bytes: &[u8]) -> Result<(), String> {
        // The latest first: it has all the others were for.
        self.shared.insert(0, fontdue::Font::from_bytes(bytes, fontdue::FontSettings::default())?);
        // What was drawn as missing is drawn again.
        self.full = true;
        self.wrapped.clear();
        Ok(())
    }

    /// The rows to upload, once.
    pub fn take_dirty(&mut self) -> Option<(u32, u32)> {
        self.dirty.take()
    }

    /// Called between frames: when the sheet has filled up, every glyph is dropped and drawn again as it is needed.
    pub fn begin_frame(&mut self) {
        if self.full {
            self.full = false;
            self.glyphs.clear();
            let keep = (GLYPH_SHEET * GLYPH_SHEET_RESERVED) as usize;
            self.sheet[keep..].fill(0);
            self.pen = [0, GLYPH_SHEET_RESERVED + 1];
            self.row_height = 0;
            self.dirty = Some((GLYPH_SHEET_RESERVED, GLYPH_SHEET));
        }
    }

    pub fn has(&self, face: Face, c: char) -> bool {
        self.faces[face as usize].iter().chain(&self.shared).any(|f| f.lookup_glyph_index(c) != 0)
    }

    pub fn glyph(&mut self, face: Face, c: char, px: u32) -> Glyph {
        if let Some(glyph) = self.glyphs.get(&(face, c, px)) {
            return *glyph;
        }
        let has = |f: &&fontdue::Font| f.lookup_glyph_index(c) != 0;
        let own = self.faces[face as usize].iter().find(has);
        let shared = self.shared.iter().find(has).filter(|_| own.is_none());
        // A shared character is drawn once for all the faces.
        if let Some(glyph) = shared.and_then(|_| self.glyphs.get(&(SHARED, c, px)).copied()) {
            self.glyphs.insert((face, c, px), glyph);
            return glyph;
        }
        let Some(font) = own.or(shared).or(self.faces[face as usize].first()) else { return Glyph::default() };
        let (metrics, coverage) = font.rasterize(c, px as f32);
        let shared = shared.is_some();
        let (w, h) = (metrics.width as u32, metrics.height as u32);
        if self.pen[0] + w + 1 > GLYPH_SHEET {
            self.pen = [0, self.pen[1] + self.row_height + 1];
            self.row_height = 0;
        }
        let mut glyph = Glyph {
            rect: [0; 4],
            offset: [metrics.xmin as f32, -(metrics.ymin as f32) - h as f32],
            advance: metrics.advance_width,
        };
        if w > 0 && h > 0 {
            if self.pen[1] + h > GLYPH_SHEET {
                // Shown blank for this frame; the next one starts an empty sheet.
                self.full = true;
                return glyph;
            }
            let [x, y] = self.pen;
            for (row, line) in coverage.chunks_exact(w as usize).enumerate() {
                let start = ((y + row as u32) * GLYPH_SHEET + x) as usize;
                self.sheet[start..start + w as usize].copy_from_slice(line);
            }
            glyph.rect = [x, y, w, h];
            self.pen[0] += w + 1;
            self.row_height = self.row_height.max(h);
            let (from, to) = self.dirty.unwrap_or((y, y + h));
            self.dirty = Some((from.min(y), to.max(y + h)));
        }
        if shared {
            self.glyphs.insert((SHARED, c, px), glyph);
        }
        self.glyphs.insert((face, c, px), glyph);
        glyph
    }

    /// The width of one line, with `spacing` px after each letter.
    pub fn width(&mut self, face: Face, px: u32, spacing: f32, text: &str) -> f32 {
        let letters = text.chars().map(|c| self.glyph(face, c, px).advance + spacing).sum::<f32>();
        if text.is_empty() { 0.0 } else { letters - spacing }
    }

    /// Breaks text into lines no wider than `max`: at spaces, and between any two characters of Chinese.
    pub fn wrap(&mut self, face: Face, px: u32, max: f32, text: &str) -> Rc<[String]> {
        let key = (face, px, max.to_bits(), BuildHasherDefault::<DefaultHasher>::default().hash_one(text));
        if let Some(lines) = self.wrapped.get(&key) {
            return lines.clone();
        }
        if self.wrapped.len() >= WRAPPED_KEPT {
            self.wrapped.clear();
        }
        let lines: Rc<[String]> = self.break_lines(face, px, max, text).into();
        self.wrapped.insert(key, lines.clone());
        lines
    }

    fn break_lines(&mut self, face: Face, px: u32, max: f32, text: &str) -> Vec<String> {
        let mut lines = Vec::new();
        for paragraph in text.split('\n') {
            let mut line = String::new();
            for piece in pieces(paragraph) {
                let joined = format!("{line}{piece}");
                if !line.is_empty() && self.width(face, px, 0.0, joined.trim_end()) > max {
                    lines.push(line.trim_end().to_string());
                    line = piece.trim_start().to_string();
                } else {
                    line = joined;
                }
            }
            lines.push(line.trim_end().to_string());
        }
        lines
    }
}

fn is_ideograph(c: char) -> bool {
    matches!(c, '\u{3000}'..='\u{9fff}' | '\u{ff00}'..='\u{ffef}')
}

/// A paragraph as the pieces a line may break between: words with their space, and single ideographs.
fn pieces(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut open = false;
    for c in text.chars() {
        // A closing mark never starts a line.
        let clings = matches!(c, '，' | '。' | '、' | '；' | '：' | '！' | '？' | '）' | '”' | '》' | '」' | '』' | '…');
        let starts = !open || (is_ideograph(c) && !clings);
        match out.last_mut() {
            Some(last) if !starts || (c == ' ' && !last.ends_with(' ')) || clings => last.push(c),
            _ => out.push(c.to_string()),
        }
        open = c != ' ' && !is_ideograph(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_keep_their_space_and_ideographs_break_alone() {
        assert_eq!(pieces("Test your mind."), ["Test ", "your ", "mind."]);
        assert_eq!(pieces("开始 吧。"), ["开", "始 ", "吧。"]);
    }

    #[test]
    fn chinese_can_be_written() {
        let mut fonts = Fonts::empty();
        assert!("简体中文".chars().all(|c| fonts.has(Face::Body, c)));
        fonts.add_shared(include_bytes!("../fonts/noto-sans-sc.otf")).unwrap();
        let catalog: HashMap<String, String> = serde_json::from_slice(include_bytes!("../../../src/locales/zh-Hans.json")).unwrap();
        let mut missing: Vec<char> = catalog.values().flat_map(|text| text.chars()).filter(|&c| c > '~' && !fonts.has(Face::Body, c)).collect();
        missing.sort_unstable();
        missing.dedup();
        assert!(missing.is_empty(), "run md-ui/fonts/subset-zh.sh: {missing:?}");
        let (title, body) = (fonts.glyph(Face::Title, '始', 20), fonts.glyph(Face::Body, '始', 20));
        assert!(title.rect == body.rect && title.rect[2] > 10, "{title:?}");
    }

    #[test]
    fn a_cut_pack_is_an_error() {
        assert!(read_pack(&[1, 0, 0, 0, 0, 0]).is_err());
        assert_eq!(read_pack(&[1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 9]).unwrap(), [(2, &[9u8][..])]);
    }
}
