//! `bake-cards <repo root> <mark svg dir> <out.pack>`: paints the marks sheet, everything a card wears beyond its own
//! picture: the four elements' backs (from the repo's painted plates) and the layers `bake-marks.mts` wrote.
//! The pack is a table (`sheet.rs` reads it) and a PNG.

use image::{imageops, imageops::FilterType, RgbaImage};
use md_render::cards::sheet::{Entry, SHEET_SIZE};
use resvg::{tiny_skia, usvg};
use std::path::Path;

const GUTTER: u32 = 6;
const BACK: (u32, u32) = (320, 467);
/// `ELEMENT_CARD_BACK_BASE`: the flat body under a plate.
const ELEMENTS: [(&str, [u8; 3]); 4] = [("ember", [0x29, 0x1b, 0x18]), ("tide", [0x15, 0x27, 0x34]), ("moss", [0x1d, 0x2b, 0x20]), ("bone", [0x34, 0x44, 0x4c])];
/// The mark plane hangs over the card's edges by this much (`RealmTileMarks.tsx`).
const MARK_PLANE: (f32, f32) = (1.08, 1.04);

fn svg(path: &Path, scale: f32) -> Result<RgbaImage, String> {
    let say = |e: String| format!("{}: {e}", path.display());
    let text = std::fs::read(path).map_err(|e| say(e.to_string()))?;
    let tree = usvg::Tree::from_data(&text, &usvg::Options::default()).map_err(|e| say(e.to_string()))?;
    let (w, h) = ((tree.size().width() * scale).ceil() as u32, (tree.size().height() * scale).ceil() as u32);
    let mut map = tiny_skia::Pixmap::new(w, h).ok_or("no pixmap")?;
    resvg::render(&tree, tiny_skia::Transform::from_scale(scale, scale), &mut map.as_mut());
    let pixels = map.pixels().iter().flat_map(|p| { let c = p.demultiply(); [c.red(), c.green(), c.blue(), c.alpha()] }).collect();
    RgbaImage::from_raw(w, h, pixels).ok_or_else(|| say("size".into()))
}

/// The box of the pixels that are not clear.
fn drawn_box(img: &RgbaImage) -> Option<(u32, u32, u32, u32)> {
    let (mut x0, mut y0, mut x1, mut y1) = (u32::MAX, u32::MAX, 0, 0);
    for (x, y, p) in img.enumerate_pixels().filter(|(_, _, p)| p[3] > 0) {
        let _ = p;
        (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x + 1), y1.max(y + 1));
    }
    (x1 > x0).then_some((x0, y0, x1 - x0, y1 - y0))
}

/// `paintElement` (`ElementCardBack.tsx`): the plate over the element's flat body, darkened towards the edge, cut to the
/// card's rounded shape, with the rune on it.
fn element_back(root: &Path, marks: &Path, suit: &str, base: [u8; 3]) -> Result<RgbaImage, String> {
    let path = root.join(format!("src/renderer/assets/textures/cards/card-back-element-{suit}.webp"));
    let plate = image::open(&path).map_err(|e| format!("{}: {e}", path.display()))?.to_rgba8();
    let plate = imageops::resize(&plate, BACK.0, BACK.1, FilterType::Lanczos3);
    let rune = svg(&marks.join(format!("rune-{suit}.svg")), 1.0)?;
    let (w, h) = (BACK.0 as f32, BACK.1 as f32);
    Ok(RgbaImage::from_fn(BACK.0, BACK.1, |x, y| {
        let (px, py) = (x as f32 + 0.5 - w / 2.0, y as f32 + 0.5 - h / 2.0);
        let (inner, outer) = (w.min(h) * 0.35, w.max(h) * 0.7);
        let shade = 1.0 - 0.35 * ((px.hypot(py) - inner) / (outer - inner)).clamp(0.0, 1.0);
        let (qx, qy) = (px.abs() - (w / 2.0 - 10.0) + 22.0, py.abs() - (h / 2.0 - 10.0) + 22.0);
        let edge = qx.max(0.0).hypot(qy.max(0.0)) + qx.max(qy).min(0.0) - 22.0;
        let (p, r) = (plate.get_pixel(x, y), rune.get_pixel(x, y));
        let over = |under: f32, top: f32, a: f32| under + (top - under) * a;
        let c = |i: usize| over(over(base[i] as f32, p[i] as f32, p[3] as f32 / 255.0) * shade, r[i] as f32, r[3] as f32 / 255.0).round() as u8;
        image::Rgba([c(0), c(1), c(2), ((0.5 - edge).clamp(0.0, 1.0) * 255.0) as u8])
    }))
}

/// Gives the clear pixels next to a drawing its colour, so a filtered edge does not darken.
fn bleed(sheet: &mut RgbaImage) {
    for _ in 0..GUTTER / 2 {
        let from = sheet.clone();
        for (x, y, p) in sheet.enumerate_pixels_mut().filter(|(_, _, p)| p.0 == [0; 4]) {
            let near = [(1i64, 0i64), (-1, 0), (0, 1), (0, -1)].iter().filter_map(|(dx, dy)| {
                let q = from.get_pixel_checked((x as i64 + dx).try_into().ok()?, (y as i64 + dy).try_into().ok()?)?;
                (q.0 != [0; 4]).then_some(q.0)
            });
            if let Some(q) = near.max_by_key(|q| q[3]) {
                *p = image::Rgba([q[0], q[1], q[2], 0]);
            }
        }
    }
}

fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [root, marks, out] = &args[..] else { return Err("usage: bake-cards <repo root> <mark svg dir> <out.pack>".into()) };
    let (root, marks) = (Path::new(root), Path::new(marks));
    let mut pictures: Vec<(String, RgbaImage, [f32; 4])> = Vec::new();
    for (suit, base) in ELEMENTS {
        pictures.push((format!("back-{suit}"), element_back(root, marks, suit, base)?, [0.0, 0.0, 1.0, 1.0]));
    }
    let layers = std::fs::read_to_string(marks.join("layers.txt")).map_err(|e| format!("layers.txt: {e}"))?;
    for line in layers.lines() {
        let [name, place, scale] = line.split(' ').collect::<Vec<_>>()[..] else { return Err(format!("layers.txt: {line}")) };
        let scale: f32 = scale.parse().map_err(|_| format!("layers.txt: {line}"))?;
        let full = svg(&marks.join(format!("{name}.svg")), scale)?;
        let (x, y, w, h) = drawn_box(&full).ok_or_else(|| format!("{name}: an empty picture"))?;
        let plane = if place == "mark" { MARK_PLANE } else { (1.0, 1.0) };
        let (fw, fh) = (256.0 * scale, 374.0 * scale);
        let area = [
            (x as f32 / fw - 0.5) * plane.0 + 0.5,
            (y as f32 / fh - 0.5) * plane.1 + 0.5,
            w as f32 / fw * plane.0,
            h as f32 / fh * plane.1,
        ];
        pictures.push((name.to_string(), imageops::crop_imm(&full, x, y, w, h).to_image(), area));
    }

    // Shelves, tallest first.
    pictures.sort_by_key(|(_, img, _)| std::cmp::Reverse(img.height()));
    let mut sheet = RgbaImage::new(SHEET_SIZE, SHEET_SIZE);
    let mut table = String::new();
    let (mut x, mut y, mut shelf) = (GUTTER, GUTTER, 0);
    for (name, img, area) in &pictures {
        let (w, h) = img.dimensions();
        if x + w + GUTTER > SHEET_SIZE {
            (x, y, shelf) = (GUTTER, y + shelf + GUTTER, 0);
        }
        if y + h + GUTTER > SHEET_SIZE {
            return Err(format!("the sheet is full at {name}"));
        }
        imageops::replace(&mut sheet, img, x as i64, y as i64);
        table.push_str(&Entry { px: [x, y, w, h], area: *area }.line(name));
        x += w + GUTTER;
        shelf = shelf.max(h);
    }
    bleed(&mut sheet);
    let mut png = std::io::Cursor::new(Vec::new());
    sheet.write_to(&mut png, image::ImageFormat::Png).map_err(|e| e.to_string())?;
    let mut pack = (table.len() as u32).to_le_bytes().to_vec();
    pack.extend(table.as_bytes());
    pack.extend(png.into_inner());
    std::fs::write(out, &pack).map_err(|e| format!("{out}: {e}"))?;
    eprintln!("bake-cards: {} pictures, {} rows used, {} KB -> {out}", pictures.len(), y + shelf, pack.len() / 1024);
    Ok(())
}

fn main() {
    if let Err(e) = run() {
        eprintln!("bake-cards: {e}");
        std::process::exit(1);
    }
}
