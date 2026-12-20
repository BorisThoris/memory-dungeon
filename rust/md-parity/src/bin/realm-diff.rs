//! Differential check of md-core's `resolve_realm_turn` against TS `resolveRealmTurn`, case by case.
//!
//! Input: a `.jsonl.gz` of `{ label, run, input, output }` lines, where `output` is what TS returned for `input`
//! (written by a tsx dump that reads the parity corpus's resolve steps). Prints matched / differed / unsupported
//! per label and the first differences found.

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader};

use flate2::read::GzDecoder;
use md_core::realm_weather_rules::{resolve_realm_turn, Outcome, RealmTurnInput};
use md_core::state::{Board, RunState, Tile};
use serde_json::{json, Value};

fn diff(path: &str, a: &Value, b: &Value, out: &mut Vec<String>) {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) if x.as_f64() == y.as_f64() => {}
        (Value::Object(x), Value::Object(y)) => {
            for (k, v) in x {
                match y.get(k) {
                    Some(w) => diff(&format!("{path}.{k}"), v, w, out),
                    None => out.push(format!("{path}.{k}: only in md-core ({v})")),
                }
            }
            for k in y.keys() {
                if !x.contains_key(k) {
                    out.push(format!("{path}.{k}: only in TS ({})", y[k]));
                }
            }
        }
        (Value::Array(x), Value::Array(y)) if x.len() == y.len() => {
            for (i, (v, w)) in x.iter().zip(y).enumerate() {
                diff(&format!("{path}[{i}]"), v, w, out);
            }
        }
        _ if a == b => {}
        _ => {
            let s = |v: &Value| {
                let t = v.to_string();
                if t.len() > 300 { format!("{}…", &t[..300]) } else { t }
            };
            out.push(format!("{path}: md-core {} / TS {}", s(a), s(b)));
        }
    }
}

fn strings(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default()
}

fn main() {
    let path = std::env::args().nth(1).expect("usage: realm-diff <dump.jsonl.gz> [examples]");
    let show: usize = std::env::args().nth(2).and_then(|s| s.parse().ok()).unwrap_or(5);
    let reader = BufReader::new(GzDecoder::new(std::fs::File::open(path).expect("open dump")));
    let mut rows: BTreeMap<String, [usize; 3]> = BTreeMap::new();
    let mut unsupported: BTreeMap<String, usize> = BTreeMap::new();
    let mut fields: BTreeMap<String, usize> = BTreeMap::new();
    let mut shown = 0;
    for line in reader.lines() {
        let line = line.unwrap();
        let rec: Value = serde_json::from_str(&line).unwrap();
        let label = rec["label"].as_str().unwrap_or("?").to_string();
        let row = rows.entry(label.clone()).or_default();
        let run: RunState = serde_json::from_value(rec["run"].clone()).expect("run");
        let input = &rec["input"];
        let board: Board = serde_json::from_value(input["board"].clone()).expect("board");
        let source_tiles: Vec<Tile> = serde_json::from_value(input["sourceTiles"].clone()).expect("tiles");
        let pairs_by_suit: Vec<(String, f64)> = input["pairsBySuit"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| (e[0].as_str().unwrap().to_string(), e[1].as_f64().unwrap()))
            .collect();
        let result = resolve_realm_turn(RealmTurnInput {
            run: &run,
            board,
            outcome: if input["outcome"] == "match" { Outcome::Match } else { Outcome::Miss },
            tile_ids: strings(&input["tileIds"]),
            source_tiles,
            turns_this_floor: input["turnsThisFloor"].as_f64().unwrap_or(0.0),
            pinned_tile_ids: strings(&input["pinnedTileIds"]),
            pairs_by_suit,
            group_tile_ids: strings(&input["groupTileIds"]),
        });
        let r = match result {
            Ok(r) => r,
            Err(feature) => {
                row[2] += 1;
                *unsupported.entry(format!("{label}: {feature}")).or_default() += 1;
                continue;
            }
        };
        let mine = json!({
            "board": serde_json::to_value(&r.board).unwrap(), "realmId": r.realm_id, "goldDelta": r.gold_delta,
            "litTileIds": r.lit_tile_ids, "events": r.events, "weather": r.weather, "peaks": r.peaks, "secondaryId": r.secondary_id,
            "reactions": r.reactions, "doused": r.doused, "burnouts": r.burnouts, "vinesCut": r.vines_cut, "frozen": r.frozen,
            "backlashes": r.backlashes, "sway": r.sway, "tips": r.tips, "casts": r.casts, "empowered": r.empowered,
            "neutralized": r.neutralized, "resonance": r.resonance, "streak": r.streak, "scoreDelta": r.score_delta,
            "elementReactions": r.element_reactions, "stillTurns": r.still_turns
        });
        let mut out = Vec::new();
        diff("", &mine, &rec["output"], &mut out);
        if out.is_empty() {
            row[0] += 1;
        } else {
            row[1] += 1;
            for d in &out {
                let field: String = d.split(':').next().unwrap_or("").chars().filter(|c| !c.is_ascii_digit()).collect();
                *fields.entry(format!("{label}: {field}")).or_default() += 1;
            }
            if shown < show {
                shown += 1;
                println!("-- {label} differs ({} paths):", out.len());
                for d in out.iter().take(12) {
                    println!("   {d}");
                }
            }
        }
    }
    println!("\n| case | matched | differed | unsupported |\n|---|---|---|---|");
    let mut total = [0usize; 3];
    for (label, [m, d, u]) in &rows {
        println!("| {label} | {m} | {d} | {u} |");
        total[0] += m;
        total[1] += d;
        total[2] += u;
    }
    println!("| all | {} | {} | {} |", total[0], total[1], total[2]);
    for (k, n) in &unsupported {
        println!("unsupported {k}: {n}");
    }
    let mut f: Vec<_> = fields.into_iter().collect();
    f.sort_by(|a, b| b.1.cmp(&a.1));
    for (k, n) in f.iter().take(25) {
        println!("differs at {k}: {n}");
    }
}
