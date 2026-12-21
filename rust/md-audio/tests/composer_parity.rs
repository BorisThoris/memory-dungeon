//! The day's music, Rust against TS: every piece in the TS-recorded corpus (`rust/parity/record-daily-music.ts`)
//! composed again by `md_audio::composer`, every field and every note compared on its f64 bits.
//!
//! Record first: `rust/parity/audio.sh` (or set `MD_AUDIO_DAILY_MUSIC_CORPUS`). A missing or empty corpus fails.

use std::io::{BufRead, BufReader};

use md_audio::composer::{compose_daily_piece, Piece};

fn corpus_path() -> std::path::PathBuf {
    std::env::var_os("MD_AUDIO_DAILY_MUSIC_CORPUS")
        .map(Into::into)
        .unwrap_or_else(|| std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../target/audio/parity/daily-music.jsonl.gz"))
}

fn hex_f64(v: &serde_json::Value) -> f64 {
    f64::from_bits(u64::from_str_radix(v.as_str().expect("hex bits"), 16).expect("hex bits"))
}

fn same(a: f64, b: f64) -> bool {
    a.to_bits() == b.to_bits()
}

/// The first difference between the recorded piece and the port, or None.
fn first_difference(rec: &serde_json::Value, piece: &Piece) -> Option<String> {
    if !same(hex_f64(&rec["bpm"]), piece.bpm) {
        return Some(format!("bpm {} vs {}", hex_f64(&rec["bpm"]), piece.bpm));
    }
    if rec["mode"] != piece.mode || rec["timbre"] != piece.timbre {
        return Some(format!("mode/timbre {} {} vs {} {}", rec["mode"], rec["timbre"], piece.mode, piece.timbre));
    }
    if !same(hex_f64(&rec["loopBeats"]), piece.loop_beats) {
        return Some("loopBeats".into());
    }
    let progression: Vec<f64> = rec["progression"].as_array().unwrap().iter().map(hex_f64).collect();
    if progression.iter().map(|p| p.to_bits()).ne(piece.progression.iter().map(|&p| (p as f64).to_bits())) {
        return Some(format!("progression {progression:?} vs {:?}", piece.progression));
    }
    let notes = rec["notes"].as_array().unwrap();
    if notes.len() != piece.notes.len() {
        return Some(format!("{} notes vs {}", notes.len(), piece.notes.len()));
    }
    for (i, (n, p)) in notes.iter().zip(&piece.notes).enumerate() {
        let f = |k: usize| hex_f64(&n[k]);
        if !(same(f(0), p.beat) && same(f(1), p.length) && same(f(2), p.pitch) && same(f(3), p.velocity) && n[4] == p.voice.as_str()) {
            return Some(format!("note {i}: TS [{} {} {} {} {}] vs Rust {p:?}", f(0), f(1), f(2), f(3), n[4]));
        }
    }
    None
}

#[test]
fn every_recorded_piece_has_the_same_notes() {
    let path = corpus_path();
    let file = std::fs::File::open(&path).unwrap_or_else(|e| panic!("no daily-music corpus at {} ({e}): run rust/parity/audio.sh", path.display()));
    let reader = BufReader::new(flate2::read::GzDecoder::new(file));
    let (mut pieces, mut notes, mut differed) = (0usize, 0usize, Vec::new());
    let mut salts = std::collections::BTreeSet::new();
    for line in reader.lines() {
        let line = line.expect("corpus line");
        if line.is_empty() {
            continue;
        }
        let rec: serde_json::Value = serde_json::from_str(&line).expect("corpus json");
        let salt = rec["salt"].as_str().unwrap();
        let realm = rec["realm"].as_str().unwrap();
        let piece = compose_daily_piece(salt, realm);
        pieces += 1;
        notes += piece.notes.len();
        salts.insert(salt.to_string());
        if let Some(why) = first_difference(&rec, &piece) {
            differed.push(format!("{salt:?} {realm}: {why}"));
        }
    }
    eprintln!("daily music parity: {pieces} pieces ({} salts), {notes} notes, {} differ", salts.len(), differed.len());
    assert!(pieces > 0, "the corpus at {} is empty", path.display());
    assert!(differed.is_empty(), "{} of {pieces} pieces differ; first: {:#?}", differed.len(), &differed[..differed.len().min(5)]);
}
