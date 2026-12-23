//! `bake-rooms <repo root> <out>`: packs the painted rooms' art (read only, by path) into one file, unchanged, for
//! `md_render::rooms::pack` to decode on the loading screen.

use md_render::rooms::pack;
use std::path::Path;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let [_, root, out] = args.as_slice() else {
        eprintln!("usage: bake-rooms <repo root> <out>");
        std::process::exit(2);
    };
    let entries: Vec<(String, Vec<u8>)> = pack::files()
        .into_iter()
        .map(|(name, path)| (name, std::fs::read(Path::new(root).join(&path)).unwrap_or_else(|e| panic!("{path}: {e}"))))
        .collect();
    let bytes = pack::write(&entries);
    std::fs::write(out, &bytes).unwrap_or_else(|e| panic!("{out}: {e}"));
    eprintln!("bake-rooms: {} files, {} bytes -> {out}", entries.len(), bytes.len());
}
