//! The rooms' art. `bake-rooms` puts the repo's own files (`src/renderer/assets/ui`: each room's painting, lights and
//! flipbooks, the ambient atlas, the fog tile, the coin) into one pack, byte for byte, so the web build fetches one
//! file. The loading screen decodes it and lays each room out in two textures: the painting, and a sheet with its
//! lights (cropped to what is lit), their blurred copies and the flipbook frames.

use super::draw::RectF;
use super::life::RoomId;
use crate::atlas::Image;
use std::cell::RefCell;
use std::collections::HashMap;
use std::io::Cursor;

const MAGIC: &[u8; 8] = b"MDROOMS1";
const BACKGROUNDS: &str = "src/renderer/assets/ui/backgrounds";
const SPRITES: &str = "src/renderer/assets/ui/sprites";
/// Sheets are laid out no wider than this, which every WebGL2 phone the game runs on can hold.
const SHEET_WIDTH: u32 = 4096;

fn base_name(room: RoomId) -> String {
    format!("{}-base", room.name())
}
fn glow_name(room: RoomId, family: &str) -> String {
    format!("{}-glow-{family}", room.name())
}
fn part_name(room: RoomId, part: &str) -> String {
    format!("{}-sprite-{part}", room.name())
}

/// Every file of the pack: its name in it, and its path in the repo.
pub fn files() -> Vec<(String, String)> {
    let mut out = vec![
        ("ambient".into(), format!("{SPRITES}/ambient-v1.webp")),
        ("fog".into(), format!("{SPRITES}/ambient-fog-v1.webp")),
        ("coin".into(), format!("{SPRITES}/gold-coin-v1-sprite-turn.webp")),
    ];
    for room in RoomId::ALL {
        let art = |dir: &str, name: &str| format!("{dir}/bg-gameplay-realm-{}-v1-{}.webp", room.name(), &name[room.name().len() + 1..]);
        let name = base_name(room);
        out.push((name.clone(), art(BACKGROUNDS, &name)));
        for family in room.glows() {
            let name = glow_name(room, family);
            out.push((name.clone(), art(BACKGROUNDS, &name)));
        }
        for part in room.parts() {
            let name = part_name(room, part.id);
            out.push((name.clone(), art(SPRITES, &name)));
        }
    }
    out
}

/// Writes a pack: the magic, the count, each entry's name and size, then the files.
pub fn write(entries: &[(String, Vec<u8>)]) -> Vec<u8> {
    let mut out = MAGIC.to_vec();
    out.extend((entries.len() as u32).to_le_bytes());
    for (name, bytes) in entries {
        out.extend((name.len() as u32).to_le_bytes());
        out.extend(name.as_bytes());
        out.extend((bytes.len() as u32).to_le_bytes());
    }
    for (_, bytes) in entries {
        out.extend(bytes);
    }
    out
}

/// A pack's bytes and where each file is in them.
pub struct Pack {
    bytes: Vec<u8>,
    index: HashMap<String, std::ops::Range<usize>>,
    /// Pictures decoded ahead of the room that will take them (`decode_one`).
    ahead: RefCell<HashMap<String, Image>>,
}

/// Where a picture sits in a texture, in texels.
pub type Texels = [f32; 4];

/// One room, ready to upload. Colours are premultiplied and stay sRGB-encoded: the room blends the way a 2D canvas does.
pub struct RoomArt {
    pub room: RoomId,
    /// The painting and its smaller copies.
    pub base: Vec<Image>,
    pub sheet: Image,
    pub layout: SheetLayout,
}

#[derive(Default)]
pub struct SheetLayout {
    /// Each light: where it is in the sheet and what part of the plate it covers.
    pub glows: HashMap<&'static str, (Texels, RectF)>,
    pub blurred: HashMap<&'static str, Texels>,
    /// Each flipbook's frames.
    pub parts: HashMap<&'static str, Vec<Texels>>,
}

/// What every room shares: the ambient atlas with the coin's turn under it (and smaller copies), and the fog tile.
pub struct SharedArt {
    pub sheet: Vec<Image>,
    pub fog: Image,
}

/// The coin's frames in the shared sheet: 128 texels square, eight to a row, under the 704 texels of the atlas.
pub const COIN_CELL: u32 = 128;
pub const COIN_TOP: u32 = 704;
pub const SHARED_SIZE: (u32, u32) = (1024, 1088);

impl Pack {
    pub fn read(bytes: Vec<u8>) -> Result<Pack, String> {
        fn u32_at(bytes: &[u8], at: &mut usize) -> Result<usize, String> {
            let raw = bytes.get(*at..*at + 4).ok_or("rooms pack: cut short")?;
            *at += 4;
            Ok(u32::from_le_bytes(raw.try_into().unwrap()) as usize)
        }
        if bytes.get(..8) != Some(MAGIC) {
            return Err("rooms pack: not a pack".into());
        }
        let mut at = 8;
        let count = u32_at(&bytes, &mut at)?;
        let mut sizes = Vec::new();
        for _ in 0..count {
            let length = u32_at(&bytes, &mut at)?;
            let name = bytes.get(at..at + length).ok_or("rooms pack: cut short")?;
            let name = String::from_utf8(name.to_vec()).map_err(|e| e.to_string())?;
            at += length;
            sizes.push((name, u32_at(&bytes, &mut at)?));
        }
        let mut index = HashMap::new();
        for (name, size) in sizes {
            index.insert(name, at..at + size);
            at += size;
        }
        if at != bytes.len() {
            return Err(format!("rooms pack: {} bytes, its index says {at}", bytes.len()));
        }
        Ok(Pack { bytes, index, ahead: Default::default() })
    }

    /// Decodes one more of a room's pictures and keeps it for `room`; false when all of them are ready. A room is about
    /// 0.3 s of decoding in a browser, too long to do in one frame behind a menu.
    pub fn decode_one(&self, room: RoomId) -> Result<bool, String> {
        let mut names = vec![base_name(room)];
        names.extend(room.glows().iter().map(|family| glow_name(room, family)));
        names.extend(room.parts().iter().map(|part| part_name(room, part.id)));
        let Some(name) = names.into_iter().find(|name| !self.ahead.borrow().contains_key(name)) else { return Ok(false) };
        let image = self.image(&name)?;
        self.ahead.borrow_mut().insert(name, image);
        Ok(true)
    }

    /// A file as premultiplied RGBA.
    fn image(&self, name: &str) -> Result<Image, String> {
        if let Some(image) = self.ahead.borrow_mut().remove(name) {
            return Ok(image);
        }
        let range = self.index.get(name).ok_or_else(|| format!("rooms pack: no {name}"))?.clone();
        let err = |e: image_webp::DecodingError| format!("{name}: {e}");
        let mut decoder = image_webp::WebPDecoder::new(Cursor::new(&self.bytes[range])).map_err(err)?;
        let (width, height) = decoder.dimensions();
        let mut raw = vec![0; decoder.output_buffer_size().ok_or_else(|| format!("{name}: too large"))?];
        decoder.read_image(&mut raw).map_err(err)?;
        let rgba = if decoder.has_alpha() {
            for p in raw.chunks_exact_mut(4) {
                let a = p[3] as u32;
                for c in &mut p[..3] {
                    *c = ((*c as u32 * a + 127) / 255) as u8;
                }
            }
            raw
        } else {
            raw.chunks_exact(3).flat_map(|p| [p[0], p[1], p[2], 255]).collect()
        };
        Ok(Image { width, height, rgba })
    }

    pub fn shared(&self) -> Result<SharedArt, String> {
        let mut sheet = blank(SHARED_SIZE.0, SHARED_SIZE.1);
        blit(&mut sheet, &self.image("ambient")?, [0, 0, 1024, 704], (0, 0));
        let coin = self.image("coin")?;
        for frame in 0..super::gold::COIN_FRAMES {
            let [x, y] = coin_cell(frame);
            blit(&mut sheet, &coin, [frame * COIN_CELL, 0, COIN_CELL, COIN_CELL], (x, y));
        }
        Ok(SharedArt { sheet: with_mips(sheet, 6), fog: self.image("fog")? })
    }

    /// Decodes and lays out one room. On a device whose textures stop at `max_texture`, everything is halved to fit.
    pub fn room(&self, room: RoomId, max_texture: u32) -> Result<RoomArt, String> {
        let load = |name: &str| self.image(name);
        let mut base = load(&base_name(room))?;
        let small = max_texture < base.width.max(SHEET_WIDTH);
        if small {
            base = halve(&base);
        }
        let mut pieces: Vec<Image> = Vec::new();
        let mut layout = SheetLayout::default();
        // What each piece is, to hand its place back below.
        enum What {
            Glow(&'static str, RectF),
            Blurred(&'static str),
            Frame(&'static str),
        }
        let mut what: Vec<What> = Vec::new();
        for family in room.glows() {
            let mut glow = load(&glow_name(room, family))?;
            if small {
                glow = halve(&glow);
            }
            pieces.push(blurred_quarter(&glow, if small { 2 } else { 4 }));
            what.push(What::Blurred(family));
            let [x, y, w, h] = lit_box(&glow);
            let (gw, gh) = (glow.width as f64, glow.height as f64);
            pieces.push(cut(&glow, [x, y, w, h]));
            what.push(What::Glow(family, RectF { x: x as f64 / gw, y: y as f64 / gh, w: w as f64 / gw, h: h as f64 / gh }));
        }
        for part in room.parts() {
            let strip = load(&part_name(room, part.id))?;
            let w = strip.width / part.frames;
            for frame in 0..part.frames {
                pieces.push(cut(&strip, [frame * w, 0, w, strip.height]));
                what.push(What::Frame(part.id));
            }
        }
        let (sheet, places) = lay_out(&pieces, SHEET_WIDTH.min(max_texture));
        if sheet.height > max_texture {
            return Err(format!("{}: its sheet is {} texels tall, the device stops at {max_texture}", room.name(), sheet.height));
        }
        for (what, place) in what.into_iter().zip(places) {
            match what {
                What::Glow(family, rect) => drop(layout.glows.insert(family, (place, rect))),
                What::Blurred(family) => drop(layout.blurred.insert(family, place)),
                What::Frame(part) => layout.parts.entry(part).or_default().push(place),
            }
        }
        Ok(RoomArt { room, base: with_mips(base, 3), sheet, layout })
    }
}

/// The top-left texel of a coin frame in the shared sheet.
pub fn coin_cell(frame: u32) -> [u32; 2] {
    [frame % 8 * COIN_CELL, COIN_TOP + frame / 8 * COIN_CELL]
}

fn blank(width: u32, height: u32) -> Image {
    Image { width, height, rgba: vec![0; (width * height * 4) as usize] }
}

/// Copies `[x, y, w, h]` of `from` to `to` at `at`.
fn blit(to: &mut Image, from: &Image, [x, y, w, h]: [u32; 4], at: (u32, u32)) {
    for row in 0..h {
        let s = (((y + row) * from.width + x) * 4) as usize;
        let d = (((at.1 + row) * to.width + at.0) * 4) as usize;
        let n = (w * 4) as usize;
        to.rgba[d..d + n].copy_from_slice(&from.rgba[s..s + n]);
    }
}

fn cut(from: &Image, rect: [u32; 4]) -> Image {
    let mut out = blank(rect[2], rect[3]);
    blit(&mut out, from, rect, (0, 0));
    out
}

fn halve(image: &Image) -> Image {
    let (w, h) = ((image.width / 2).max(1), (image.height / 2).max(1));
    let stride = image.width as usize * 4;
    let mut rgba = Vec::with_capacity((w * h * 4) as usize);
    for y in 0..h as usize {
        let top = &image.rgba[y * 2 * stride..][..stride];
        // A picture one texel tall or wide pairs each texel with itself.
        let low = &image.rgba[(y * 2 + 1).min(image.height as usize - 1) * stride..][..stride];
        for x in 0..w as usize {
            let (a, b) = (x * 8, (x * 8 + 4).min(stride - 4));
            for c in 0..4 {
                let sum = top[a + c] as u32 + top[b + c] as u32 + low[a + c] as u32 + low[b + c] as u32;
                rgba.push(((sum + 2) / 4) as u8);
            }
        }
    }
    Image { width: w, height: h, rgba }
}

/// An image and up to `levels` halvings of it.
fn with_mips(image: Image, levels: usize) -> Vec<Image> {
    let mut out = vec![image];
    for _ in 0..levels {
        out.push(halve(out.last().unwrap()));
    }
    out
}

/// The part of a light that is lit, a texel wider all round: the rest would be drawn for nothing.
fn lit_box(image: &Image) -> [u32; 4] {
    let (mut x0, mut y0, mut x1, mut y1) = (image.width, image.height, 0, 0);
    for (i, p) in image.rgba.chunks_exact(4).enumerate() {
        if p[3] > 0 {
            let (x, y) = (i as u32 % image.width, i as u32 / image.width);
            (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x + 1), y1.max(y + 1));
        }
    }
    if x1 == 0 {
        return [0, 0, 1, 1];
    }
    let (x0, y0) = (x0.saturating_sub(1), y0.saturating_sub(1));
    [x0, y0, (x1 + 1).min(image.width) - x0, (y1 + 1).min(image.height) - y0]
}

/// CSS `blur(4px)` of a light at a quarter of the painting's size: a box average of `cell` texels, then a small
/// Gaussian that brings the whole to the blur's width.
fn blurred_quarter(image: &Image, cell: u32) -> Image {
    const KERNEL: [f32; 3] = [0.459, 0.2387, 0.0318];
    let mut small = cut(image, [0, 0, image.width, image.height]);
    for _ in 0..cell.ilog2() {
        small = halve(&small);
    }
    let (w, h) = (small.width as i64, small.height as i64);
    let mut from: Vec<f32> = small.rgba.iter().map(|c| *c as f32).collect();
    for (dx, dy) in [(1, 0), (0, 1)] {
        let mut to = vec![0.0; from.len()];
        for y in 0..h {
            for x in 0..w {
                for k in -2i64..=2 {
                    // Past the edge is transparent, as the canvas has it.
                    let (sx, sy) = (x + k * dx, y + k * dy);
                    if (0..w).contains(&sx) && (0..h).contains(&sy) {
                        for c in 0..4 {
                            to[((y * w + x) * 4 + c) as usize] += from[((sy * w + sx) * 4 + c) as usize] * KERNEL[k.unsigned_abs() as usize];
                        }
                    }
                }
            }
        }
        from = to;
    }
    small.rgba = from.iter().map(|c| (c + 0.5) as u8).collect();
    small
}

/// Lays pieces out in rows, tallest first. The shader holds each sample inside its own piece, so they may touch.
fn lay_out(pieces: &[Image], width: u32) -> (Image, Vec<Texels>) {
    let mut order: Vec<usize> = (0..pieces.len()).collect();
    order.sort_by_key(|&i| std::cmp::Reverse(pieces[i].height));
    let mut at = vec![(0, 0); pieces.len()];
    let (mut x, mut y, mut row) = (0, 0, 0);
    for i in order {
        let (w, h) = (pieces[i].width, pieces[i].height);
        if x + w > width {
            (x, y, row) = (0, y + row, 0);
        }
        at[i] = (x, y);
        x += w;
        row = row.max(h);
    }
    let mut sheet = blank(width, (y + row).max(1));
    for (piece, at) in pieces.iter().zip(&at) {
        blit(&mut sheet, piece, [0, 0, piece.width, piece.height], *at);
    }
    let places = pieces.iter().zip(at).map(|(p, (x, y))| [x as f32, y as f32, p.width as f32, p.height as f32]).collect();
    (sheet, places)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pack_reads_back_what_was_written_and_refuses_a_damaged_one() {
        let entries = vec![("a".to_string(), vec![1, 2, 3]), ("bc".to_string(), vec![4])];
        let bytes = write(&entries);
        let pack = Pack::read(bytes.clone()).unwrap();
        for (name, data) in &entries {
            assert_eq!(&pack.bytes[pack.index[name].clone()], &data[..]);
        }
        assert!(Pack::read(bytes[..bytes.len() - 1].to_vec()).is_err());
        assert!(Pack::read(bytes[..10].to_vec()).is_err());
        assert!(Pack::read(b"not a pack at all".to_vec()).is_err());
    }

    #[test]
    fn pieces_never_overlap_and_stay_on_the_sheet() {
        let pieces: Vec<Image> = [(300, 40), (500, 90), (700, 90), (64, 200), (1000, 3)].iter().map(|&(w, h)| blank(w, h)).collect();
        let (sheet, places) = lay_out(&pieces, 1024);
        for (i, a) in places.iter().enumerate() {
            assert!(a[0] + a[2] <= sheet.width as f32 && a[1] + a[3] <= sheet.height as f32);
            for b in &places[i + 1..] {
                assert!(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1]);
            }
        }
    }

    #[test]
    fn a_light_is_cropped_to_what_is_lit() {
        let mut image = blank(10, 8);
        image.rgba[((3 * 10 + 4) * 4 + 3) as usize] = 200;
        assert_eq!(lit_box(&image), [3, 2, 3, 3]);
    }
}
