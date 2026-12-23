//! The marks sheet `bake-cards` writes: a table of what is where, and the picture.

use crate::atlas::{decode_png, Image};
use std::collections::HashMap;

pub const SHEET_SIZE: u32 = 2048;

/// One picture of the sheet: its texels, and the part of a card it covers (x, y, width, height; the card is 0..1).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Entry {
    pub px: [u32; 4],
    pub area: [f32; 4],
}

impl Entry {
    pub fn line(&self, name: &str) -> String {
        let [x, y, w, h] = self.px;
        let [ax, ay, aw, ah] = self.area;
        format!("{name} {x} {y} {w} {h} {ax} {ay} {aw} {ah}\n")
    }

    fn parse(line: &str) -> Option<(String, Entry)> {
        let mut words = line.split(' ');
        let name = words.next()?.to_string();
        let n: Vec<f32> = words.map(|w| w.parse().ok()).collect::<Option<_>>()?;
        let [x, y, w, h, ax, ay, aw, ah] = n[..] else { return None };
        Some((name, Entry { px: [x, y, w, h].map(|v| v as u32), area: [ax, ay, aw, ah] }))
    }

    /// Its place in the texture, 65535 being the whole sheet.
    pub fn uv(&self) -> [u16; 4] {
        self.px.map(|v| (v as f32 / SHEET_SIZE as f32 * 65535.0).round() as u16)
    }
}

/// Where every mark is. Empty until the sheet has been read, which only tests ever see.
#[derive(Clone, Debug, Default)]
pub struct Sheet {
    entries: HashMap<String, Entry>,
}

impl Sheet {
    pub fn read(pack: &[u8]) -> Result<(Sheet, Image), String> {
        let len = pack.first_chunk::<4>().map(|b| u32::from_le_bytes(*b) as usize).ok_or("marks: too short")?;
        let table = pack.get(4..4 + len).and_then(|b| std::str::from_utf8(b).ok()).ok_or("marks: no table")?;
        let entries = table.lines().map(Entry::parse).collect::<Option<HashMap<_, _>>>().ok_or("marks: a bad table")?;
        Ok((Sheet { entries }, decode_png(&pack[4 + len..])?))
    }

    pub fn get(&self, name: &str) -> Option<&Entry> {
        self.entries.get(name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_table_line_reads_back_as_it_was_written() {
        let entry = Entry { px: [6, 480, 256, 374], area: [-0.04, -0.02, 1.08, 1.04] };
        assert_eq!(Entry::parse(entry.line("ice").trim_end()), Some(("ice".to_string(), entry)));
        assert_eq!(Entry::parse("ice 1 2 3"), None);
    }
}
