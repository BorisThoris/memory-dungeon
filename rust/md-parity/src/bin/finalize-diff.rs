//! The floor clear's differential check: `finalize-diff <clears.jsonl.gz>`. Each line is one `finalizeLevel` call the
//! TS rules made while replaying the parity corpus (`{trace, i, run, board, out}`, journals stripped), written by a
//! tsx capture of `createResolveBoardTurnTransition`. md-core's `finalize_level` runs on the same input; the report
//! counts matched, differed and unsupported calls, and the fields that differ.

use std::collections::BTreeMap;
use std::fs;
use std::io::{BufRead, BufReader};

use flate2::read::GzDecoder;
use md_core::floor_clear_transition::finalize_level;
use md_core::state::{Board, RunState};
use serde_json::Value;

const IGNORED_KEYS: [&str; 2] = ["gameplayEventJournal", "gameplayCommandJournal"];

fn diff(path: &str, a: &Value, b: &Value, out: &mut Vec<String>) {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            if x.as_f64() != y.as_f64() {
                out.push(format!("{path}: rust {x} ts {y}"));
            }
        }
        (Value::Object(x), Value::Object(y)) => {
            for (key, value) in x {
                if path.is_empty() && IGNORED_KEYS.contains(&key.as_str()) {
                    continue;
                }
                match y.get(key) {
                    Some(other) => diff(&format!("{path}.{key}"), value, other, out),
                    None => out.push(format!("{path}.{key}: only in rust ({value})")),
                }
            }
            for (key, value) in y {
                if !x.contains_key(key) && !(path.is_empty() && IGNORED_KEYS.contains(&key.as_str())) {
                    out.push(format!("{path}.{key}: only in ts ({value})"));
                }
            }
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() {
                out.push(format!("{path}: length rust {} ts {} (rust {a} ts {b})", x.len(), y.len()));
                return;
            }
            for (i, (p, q)) in x.iter().zip(y).enumerate() {
                diff(&format!("{path}[{i}]"), p, q, out);
            }
        }
        _ => {
            if a != b {
                out.push(format!("{path}: rust {a} ts {b}"));
            }
        }
    }
}

fn main() {
    let path = std::env::args().nth(1).expect("usage: finalize-diff <clears.jsonl.gz> [--show n]");
    let show: usize = std::env::args().nth(3).and_then(|s| s.parse().ok()).unwrap_or(3);
    let reader = BufReader::new(GzDecoder::new(fs::File::open(&path).expect("open")));
    let (mut matched, mut differed, mut unsupported) = (0, 0, 0);
    let mut by_feature: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_field: BTreeMap<String, usize> = BTreeMap::new();
    let mut shown = 0;
    for line in reader.lines() {
        let line = line.expect("line");
        if line.trim().is_empty() {
            continue;
        }
        let case: Value = serde_json::from_str(&line).expect("json");
        let run: RunState = serde_json::from_value(case["run"].clone()).expect("run");
        let board: Board = serde_json::from_value(case["board"].clone()).expect("board");
        match finalize_level(&run, &board) {
            Err(feature) => {
                unsupported += 1;
                *by_feature.entry(feature).or_default() += 1;
            }
            Ok(next) => {
                let got = serde_json::to_value(&next).expect("serializes");
                let mut out = Vec::new();
                diff("", &got, &case["out"], &mut out);
                if out.is_empty() {
                    matched += 1;
                } else {
                    differed += 1;
                    for d in &out {
                        *by_field.entry(d.split(':').next().unwrap_or("").to_string()).or_default() += 1;
                    }
                    if shown < show {
                        shown += 1;
                        println!("-- {} step {}", case["trace"], case["i"]);
                        for d in out.iter().take(12) {
                            println!("   {d}");
                        }
                    }
                }
            }
        }
    }
    println!("matched {matched} differed {differed} unsupported {unsupported}");
    for (feature, n) in by_feature {
        println!("  unsupported {feature}: {n}");
    }
    for (field, n) in by_field {
        println!("  differs {field}: {n}");
    }
}
