//! The parity harness (`docs/rust-rewrite/PLAN.md`, section 4): replays traces the TS rules recorded
//! (`rust/parity/record.ts`) through md-core and reports, per action and per feature, where the two agree.
//!
//! Usage: md-parity <corpusDir> [--report <STATUS.md>] [--json <out.json>] [--show <n>]

use std::collections::BTreeMap;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};

use flate2::read::GzDecoder;
use md_core::{apply, Action, Refusal, RunState};
use serde::Deserialize;
use serde_json::{Map, Value};

/// Fields left out of every comparison: the journals are not recorded at all (see record.ts); nothing else is ignored.
const IGNORED_KEYS: [&str; 2] = ["gameplayEventJournal", "gameplayCommandJournal"];

#[derive(Deserialize)]
struct Header {
    trace: String,
    kind: String,
    initial: Value,
}

#[derive(Deserialize)]
struct StepLine {
    action: Value,
    set: Map<String, Value>,
    del: Vec<String>,
}

struct Trace {
    name: String,
    kind: String,
    initial: Value,
    steps: Vec<(Value, Value)>, // (action, state after)
}

fn read_trace(path: &Path) -> Result<Trace, String> {
    let file = fs::File::open(path).map_err(|e| e.to_string())?;
    let mut lines = BufReader::new(GzDecoder::new(file)).lines();
    let header: Header = serde_json::from_str(&lines.next().ok_or("empty trace")?.map_err(|e| e.to_string())?)
        .map_err(|e| format!("{}: header: {e}", path.display()))?;
    let mut state = header.initial.clone();
    let mut steps = Vec::new();
    for line in lines {
        let line = line.map_err(|e| e.to_string())?;
        if line.trim().is_empty() {
            continue;
        }
        let step: StepLine = serde_json::from_str(&line).map_err(|e| e.to_string())?;
        let object = state.as_object_mut().ok_or("state is not an object")?;
        for (key, value) in step.set {
            object.insert(key, value);
        }
        for key in step.del {
            object.shift_remove(&key);
        }
        steps.push((step.action, state.clone()));
    }
    Ok(Trace { name: header.trace, kind: header.kind, initial: header.initial, steps })
}

/// Where two JSON values differ: paths, numbers compared as f64 (JS has one number type).
fn diff(path: &str, a: &Value, b: &Value, out: &mut Vec<String>) {
    if out.len() >= 8 {
        return;
    }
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
                    None => out.push(format!("{path}.{key}: only in rust")),
                }
            }
            for key in y.keys() {
                if !x.contains_key(key) && !(path.is_empty() && IGNORED_KEYS.contains(&key.as_str())) {
                    out.push(format!("{path}.{key}: only in ts"));
                }
            }
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() {
                out.push(format!("{path}: length rust {} ts {}", x.len(), y.len()));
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

/// `.board.tiles[3].state` -> `.board.tiles[].state`, so differences group by field.
fn field_of(path: &str) -> String {
    let mut out = String::new();
    let mut skipping = false;
    for c in path.split(':').next().unwrap_or("").chars() {
        match c {
            '[' => {
                skipping = true;
                out.push_str("[]");
            }
            ']' => skipping = false,
            _ if !skipping => out.push(c),
            _ => {}
        }
    }
    out
}

enum Verdict {
    Matched,
    Differed(Vec<String>),
    Unsupported(String),
}

fn action_kind(action: &Value) -> String {
    action.get("do").and_then(Value::as_str).unwrap_or("?").to_string()
}

fn step(before: &Value, action: &Value, after: &Value) -> Verdict {
    let run: RunState = match serde_json::from_value(before.clone()) {
        Ok(run) => run,
        Err(e) => return Verdict::Unsupported(format!("state.read ({e})")),
    };
    let parsed: Action = match serde_json::from_value(action.clone()) {
        Ok(Action::Other) | Err(_) => return Verdict::Unsupported(format!("action.{}", action_kind(action))),
        Ok(parsed) => parsed,
    };
    match apply(&run, &parsed) {
        Err(Refusal::Unsupported(feature)) => Verdict::Unsupported(feature),
        Ok(next) => {
            let got = serde_json::to_value(&next).expect("serializes");
            let mut out = Vec::new();
            diff("", &got, after, &mut out);
            if out.is_empty() {
                Verdict::Matched
            } else {
                Verdict::Differed(out)
            }
        }
    }
}

#[derive(Default, Clone, Copy)]
struct Tally {
    total: u64,
    matched: u64,
    differed: u64,
    unsupported: u64,
}

impl Tally {
    fn add(&mut self, verdict: &Verdict) {
        self.total += 1;
        match verdict {
            Verdict::Matched => self.matched += 1,
            Verdict::Differed(_) => self.differed += 1,
            Verdict::Unsupported(_) => self.unsupported += 1,
        }
    }
    fn row(&self, name: &str) -> String {
        let pct = |n: u64| if self.total == 0 { 0.0 } else { 100.0 * n as f64 / self.total as f64 };
        format!(
            "| {name} | {} | {} ({:.1}%) | {} | {} |",
            self.total,
            self.matched,
            pct(self.matched),
            self.differed,
            self.unsupported
        )
    }
}

#[derive(Default)]
struct Report {
    traces: u64,
    by_kind: BTreeMap<String, Tally>,
    by_action: BTreeMap<String, Tally>,
    unsupported: BTreeMap<String, u64>,
    differed_fields: BTreeMap<String, u64>,
    examples: BTreeMap<String, String>,
    free_run: BTreeMap<String, (u64, u64, u64)>, // kind -> (traces played to the end, actions matched in a row, actions)
    free_run_stops: BTreeMap<String, u64>,
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let corpus = PathBuf::from(args.get(1).expect("usage: md-parity <corpusDir> [--report <md>] [--json <out>]"));
    let flag = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();

    let mut files: Vec<PathBuf> = fs::read_dir(&corpus)
        .expect("corpus dir")
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.to_string_lossy().ends_with(".jsonl.gz"))
        .collect();
    files.sort();

    let mut report = Report::default();
    for file in &files {
        let trace = match read_trace(file) {
            Ok(trace) => trace,
            Err(e) => {
                eprintln!("skip {}: {e}", file.display());
                continue;
            }
        };
        report.traces += 1;
        let kind = trace.kind.clone();

        // Step-wise: each action from the TS state before it.
        let mut before = trace.initial.clone();
        for (action, after) in &trace.steps {
            let verdict = step(&before, action, after);
            let name = action_kind(action);
            report.by_kind.entry(kind.clone()).or_default().add(&verdict);
            report.by_action.entry(name.clone()).or_default().add(&verdict);
            match &verdict {
                Verdict::Unsupported(feature) => *report.unsupported.entry(feature.clone()).or_default() += 1,
                Verdict::Differed(paths) => {
                    let mut fields: Vec<String> = paths.iter().map(|p| field_of(p)).collect();
                    fields.dedup();
                    for field in fields {
                        let key = format!("{name} {field}");
                        *report.differed_fields.entry(key.clone()).or_default() += 1;
                        report.examples.entry(key).or_insert_with(|| format!("{}: {}", trace.name, paths.join("; ")));
                    }
                }
                Verdict::Matched => {}
            }
            before = after.clone();
        }

        // Free run: md-core carries its own state from the start; stops at the first action that is not equal.
        // (The start itself is the TS-created run until md-core creates runs from a seed: see STATUS.md.)
        let mut own = trace.initial.clone();
        let mut in_a_row = 0u64;
        let mut stop = None;
        for (action, after) in &trace.steps {
            match step(&own, action, after) {
                Verdict::Matched => {
                    in_a_row += 1;
                    own = after.clone();
                }
                Verdict::Differed(_) => {
                    stop = Some(format!("differed on {}", action_kind(action)));
                    break;
                }
                Verdict::Unsupported(feature) => {
                    stop = Some(format!("unsupported {feature}"));
                    break;
                }
            }
        }
        let entry = report.free_run.entry(kind.clone()).or_default();
        entry.1 += in_a_row;
        entry.2 += trace.steps.len() as u64;
        match stop {
            None => entry.0 += 1,
            Some(reason) => *report.free_run_stops.entry(format!("{kind}: {reason}")).or_default() += 1,
        }
    }

    let markdown = render(&report);
    println!("{markdown}");
    if let Some(path) = flag("--report") {
        fs::write(&path, &markdown).expect("write report");
    }
    if let Some(path) = flag("--json") {
        let total: Tally = report.by_kind.values().fold(Tally::default(), |mut t, k| {
            t.total += k.total;
            t.matched += k.matched;
            t.differed += k.differed;
            t.unsupported += k.unsupported;
            t
        });
        let json = serde_json::json!({
            "traces": report.traces, "actions": total.total, "matched": total.matched,
            "differed": total.differed, "unsupported": total.unsupported,
        });
        fs::write(&path, json.to_string()).expect("write json");
    }
}

fn top<'a>(map: &'a BTreeMap<String, u64>, n: usize) -> Vec<(&'a String, &'a u64)> {
    let mut items: Vec<_> = map.iter().collect();
    items.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
    items.truncate(n);
    items
}

fn render(report: &Report) -> String {
    let mut s = String::new();
    s.push_str("# Rust rewrite: parity status\n\n");
    s.push_str("Regenerated by `rust/parity/run.sh --report` (`docs/rust-rewrite/PLAN.md`, section 4). Step-wise: each action is\n");
    s.push_str("played by md-core from the TS state before it and compared with the TS state after it, whole, minus the\n");
    s.push_str("journals. Unsupported: md-core refused the action because it reads a rule not ported yet; never counted as matched.\n\n");
    s.push_str(&format!("Traces: {}.\n\n## Step-wise, by corpus\n\n| Corpus | Actions | Matched | Differed | Unsupported |\n|---|---|---|---|---|\n", report.traces));
    let mut all = Tally::default();
    for (kind, tally) in &report.by_kind {
        s.push_str(&tally.row(kind));
        s.push('\n');
        all.total += tally.total;
        all.matched += tally.matched;
        all.differed += tally.differed;
        all.unsupported += tally.unsupported;
    }
    s.push_str(&all.row("**all**"));
    s.push_str("\n\n## Step-wise, by action\n\n| Action | Actions | Matched | Differed | Unsupported |\n|---|---|---|---|---|\n");
    let mut actions: Vec<_> = report.by_action.iter().collect();
    actions.sort_by(|a, b| b.1.total.cmp(&a.1.total).then(a.0.cmp(b.0)));
    for (name, tally) in actions {
        s.push_str(&tally.row(&format!("`{name}`")));
        s.push('\n');
    }
    s.push_str("\n## Free run\n\nmd-core plays each trace on its own state from the start and stops at the first action that is not equal.\n\n| Corpus | Traces played to the end | Actions matched before the stop | Actions |\n|---|---|---|---|\n");
    for (kind, (ended, matched, total)) in &report.free_run {
        s.push_str(&format!("| {kind} | {ended} | {matched} | {total} |\n"));
    }
    s.push_str("\nWhere free runs stopped:\n\n| Stop | Traces |\n|---|---|\n");
    for (reason, count) in top(&report.free_run_stops, 25) {
        s.push_str(&format!("| {reason} | {count} |\n"));
    }
    s.push_str("\n## Not ported yet (unsupported, by feature)\n\n| Feature | Actions |\n|---|---|\n");
    for (feature, count) in top(&report.unsupported, 40) {
        s.push_str(&format!("| `{feature}` | {count} |\n"));
    }
    s.push_str("\n## Differences (by action and field)\n\n| Action, field | Actions | First example |\n|---|---|---|\n");
    if report.differed_fields.is_empty() {
        s.push_str("| none | 0 | |\n");
    }
    for (key, count) in top(&report.differed_fields, 30) {
        let example = report.examples.get(key).map(|e| e.chars().take(220).collect::<String>()).unwrap_or_default();
        s.push_str(&format!("| `{key}` | {count} | {} |\n", example.replace('|', "\\|")));
    }
    s
}
