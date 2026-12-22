//! `bake-atlas <repo root> <out.png>`: bakes the card atlas from the repo's art (read only, by path): the painted
//! back, the face frame and the 65 face panels the game deals, each resized into its cell with a gutter filled by
//! its own edge texels, so the mips the game builds do not bleed between cells.

use image::{imageops, imageops::FilterType, RgbaImage};
use md_render::atlas::*;
use std::path::Path;

fn load(root: &Path, rel: &str) -> RgbaImage {
    image::open(root.join(rel)).unwrap_or_else(|e| panic!("{rel}: {e}")).to_rgba8()
}

/// Puts `img` (already sized) at the cell's content origin and extends its edges into the gutter.
fn place(atlas: &mut RgbaImage, cell: u32, img: &RgbaImage) {
    let (ox, oy) = cell_origin(cell);
    imageops::replace(atlas, img, ox as i64, oy as i64);
    let (w, h) = img.dimensions();
    for y in 0..h + 2 * GUTTER {
        for x in 0..w + 2 * GUTTER {
            let (sx, sy) = (x.saturating_sub(GUTTER).min(w - 1), y.saturating_sub(GUTTER).min(h - 1));
            let inside = x >= GUTTER && x < w + GUTTER && y >= GUTTER && y < h + GUTTER;
            if !inside {
                atlas.put_pixel(ox - GUTTER + x, oy - GUTTER + y, *img.get_pixel(sx, sy));
            }
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (root, out) = match args.as_slice() {
        [_, root, out] => (Path::new(root).to_path_buf(), out.clone()),
        _ => {
            eprintln!("usage: bake-atlas <repo root> <out.png>");
            std::process::exit(2);
        }
    };
    let mut atlas = RgbaImage::new(ATLAS_SIZE, ATLAS_SIZE);
    for (cell, rel) in [(CELL_BACK, BACK_ART), (CELL_FRONT, FRONT_ART)] {
        let img = imageops::resize(&load(&root, rel), CONTENT_W, CONTENT_H, FilterType::Lanczos3);
        place(&mut atlas, cell, &img);
    }
    for (i, number) in dealt_panels().into_iter().enumerate() {
        let img = imageops::resize(&load(&root, &face_panel_art(number)), PANEL_W, PANEL_H, FilterType::Lanczos3);
        place(&mut atlas, CELL_FIRST_PANEL + i as u32, &img);
    }
    atlas.save(&out).unwrap_or_else(|e| panic!("{out}: {e}"));
    eprintln!("bake-atlas: {} cells -> {out}", CELL_FIRST_PANEL as usize + dealt_panels().len());
}
