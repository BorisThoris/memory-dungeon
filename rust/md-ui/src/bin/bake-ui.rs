//! `bake-ui <repo root> <glyph svg dir> <out dir>`: writes `ui-art.png` (the UI art sheet, `art.rs`) and `ui-fonts.bin`
//! (the typefaces, unpacked from the repo's OFL WOFF files), both read by md-app's loading screen.
//! The glyph SVGs are the game's own dock icons, written by `bake-glyphs.mts`.

use image::{imageops, imageops::FilterType, RgbaImage};
use md_ui::art;
use md_ui::Face;
use std::path::Path;

/// (face, package, files): the first file that has a character draws it.
const FONTS: &[(Face, &str, &[&str])] = &[
    (Face::Title, "cormorant-garamond", &["latin-600-normal", "latin-ext-600-normal", "cyrillic-600-normal"]),
    (Face::TitleItalic, "cormorant-garamond", &["latin-500-italic", "latin-ext-500-italic", "cyrillic-500-italic"]),
    (Face::Caps, "cinzel", &["latin-500-normal", "latin-ext-500-normal"]),
    (Face::Caps, "cormorant-garamond", &["cyrillic-600-normal"]),
    (Face::Body, "lora", &["latin-400-normal", "latin-ext-400-normal", "cyrillic-400-normal"]),
    (Face::BodyItalic, "lora", &["latin-400-italic", "latin-ext-400-italic", "cyrillic-400-italic"]),
    (Face::Sans, "source-sans-3", &["latin-400-normal", "latin-ext-400-normal", "cyrillic-400-normal"]),
    (Face::SansBold, "source-sans-3", &["latin-700-normal", "latin-ext-700-normal", "cyrillic-700-normal"]),
];

/// WOFF 1.0 to the OpenType file inside it: the same tables, each deflated on its own.
fn unwoff(woff: &[u8]) -> Result<Vec<u8>, String> {
    let u16_at = |at: usize| u16::from_be_bytes([woff[at], woff[at + 1]]) as usize;
    let u32_at = |at: usize| u32::from_be_bytes([woff[at], woff[at + 1], woff[at + 2], woff[at + 3]]) as usize;
    if woff.len() < 44 || &woff[..4] != b"wOFF" {
        return Err("not a WOFF file".into());
    }
    let count = u16_at(12);
    let log = (count as f32).log2().floor() as u16;
    let range = 16 * (1u16 << log);
    let mut out = woff[4..8].to_vec();
    for field in [count as u16, range, log, count as u16 * 16 - range] {
        out.extend(field.to_be_bytes());
    }
    let mut tables = Vec::new();
    let mut offset = 12 + 16 * count;
    for i in 0..count {
        let entry = 44 + 20 * i;
        let (start, packed, full) = (u32_at(entry + 4), u32_at(entry + 8), u32_at(entry + 12));
        let raw = &woff[start..start + packed];
        let data = if packed == full { raw.to_vec() } else { miniz_oxide::inflate::decompress_to_vec_zlib(raw).map_err(|e| format!("{e:?}"))? };
        if data.len() != full {
            return Err("a table has the wrong length".into());
        }
        out.extend(&woff[entry..entry + 4]);
        out.extend(&woff[entry + 16..entry + 20]);
        out.extend((offset as u32).to_be_bytes());
        out.extend((full as u32).to_be_bytes());
        offset += full.next_multiple_of(4);
        tables.push(data);
    }
    for mut table in tables {
        table.resize(table.len().next_multiple_of(4), 0);
        out.extend(table);
    }
    Ok(out)
}

fn svg(path: &Path, size: u32) -> Result<RgbaImage, String> {
    use resvg::{tiny_skia, usvg};
    let text = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let tree = usvg::Tree::from_data(&text, &usvg::Options::default()).map_err(|e| format!("{}: {e}", path.display()))?;
    let scale = size as f32 / tree.size().width().max(tree.size().height());
    let mut map = tiny_skia::Pixmap::new(size, size).ok_or("no pixmap")?;
    resvg::render(&tree, tiny_skia::Transform::from_scale(scale, scale), &mut map.as_mut());
    let pixels = map.pixels().iter().flat_map(|p| { let c = p.demultiply(); [c.red(), c.green(), c.blue(), c.alpha()] }).collect();
    RgbaImage::from_raw(size, size, pixels).ok_or_else(|| "size".into())
}

fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [root, glyphs, out] = &args[..] else { return Err("usage: bake-ui <repo root> <glyph svg dir> <out dir>".into()) };
    let (root, glyphs, out) = (Path::new(root), Path::new(glyphs), Path::new(out));
    let ui = root.join("src/renderer/assets/ui");
    let open = |path: std::path::PathBuf| image::open(&path).map(|i| i.to_rgba8()).map_err(|e| format!("{}: {e}", path.display()));

    let mut sheet = RgbaImage::new(art::SHEET, art::SHEET);
    let [x, y, w, h] = art::BACKDROP;
    let nave = open(ui.join("backgrounds/bg-main-menu-cathedral-v2-base.webp"))?;
    imageops::replace(&mut sheet, &imageops::resize(&nave, w, h, FilterType::Lanczos3), x as i64, y as i64);
    for (kind, id) in art::icons() {
        let [x, y, size, _] = art::icon_rect(kind, id).expect("an icon of the sheet");
        let picture = match kind {
            "relic" => open(ui.join(format!("relics/relic-{}.webp", id.replace('_', "-"))))?,
            "ware" => open(ui.join(format!("wares/ware-{id}.webp")))?,
            "glyph" => svg(&glyphs.join(format!("{id}.svg")), size)?,
            _ => svg(&ui.join("brand-crest.svg"), size)?,
        };
        let picture = if picture.width() == size { picture } else { imageops::resize(&picture, size, size, FilterType::Lanczos3) };
        imageops::replace(&mut sheet, &picture, x as i64, y as i64);
    }
    sheet.save(out.join("ui-art.png")).map_err(|e| e.to_string())?;

    let mut fonts = Vec::new();
    for (face, package, files) in FONTS {
        for file in *files {
            let path = root.join(format!("node_modules/@fontsource/{package}/files/{package}-{file}.woff"));
            let woff = std::fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
            fonts.push((*face as u32, unwoff(&woff).map_err(|e| format!("{}: {e}", path.display()))?));
        }
    }
    let mut pack = (fonts.len() as u32).to_le_bytes().to_vec();
    for (face, data) in &fonts {
        pack.extend(face.to_le_bytes());
        pack.extend((data.len() as u32).to_le_bytes());
        pack.extend(data);
    }
    md_ui::Fonts::from_pack(&pack)?;
    std::fs::write(out.join("ui-fonts.bin"), &pack).map_err(|e| e.to_string())?;
    eprintln!("bake-ui: {} icons, {} fonts ({} KB)", art::icons().count(), fonts.len(), pack.len() / 1024);
    Ok(())
}

fn main() {
    if let Err(e) = run() {
        eprintln!("bake-ui: {e}");
        std::process::exit(1);
    }
}
