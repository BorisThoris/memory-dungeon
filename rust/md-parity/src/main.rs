//! The parity harness (`docs/rust-rewrite/PLAN.md`, section 4): replays traces the TS rules recorded
//! (`rust/parity/record.ts`) through md-core and reports, per action and per feature, where the two agree.
//!
//! Usage: md-parity <corpusDir> [--report <STATUS.md>] [--json <out.json>] [--show <n>]

use std::collections::BTreeMap;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};

use flate2::read::GzDecoder;
use md_core::{apply, create_run, Action, CreateRunOptions, Refusal, RunState};
use serde::Deserialize;
use serde_json::{Map, Value};

/// Fields left out of every comparison: the journals are not recorded at all (see record.ts); nothing else is ignored.
const IGNORED_KEYS: [&str; 2] = ["gameplayEventJournal", "gameplayCommandJournal"];

#[derive(Deserialize)]
struct Header {
    trace: String,
    kind: String,
    initial: Value,
    #[serde(default)]
    seed: Option<f64>,
    #[serde(default)]
    player: Option<String>,
    /// The `createNewRun` options a soak trace started from (record.ts writes them from 2026-12-20).
    #[serde(default)]
    create: Option<Value>,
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
    seed: Option<f64>,
    player: Option<String>,
    create: Option<Value>,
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
    Ok(Trace { name: header.trace, kind: header.kind, initial: header.initial, seed: header.seed, player: header.player, create: header.create, steps })
}

/// Where two JSON values differ: paths, numbers compared as f64 (JS has one number type).
fn diff(path: &str, a: &Value, b: &Value, out: &mut Vec<String>) {
    // Equal subtrees (nearly all of a deep board) are passed over without building a path for every node beneath.
    if out.len() >= 8 || a == b {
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
    let run: RunState = match RunState::deserialize(before) {
        Ok(run) => run,
        Err(e) => return Verdict::Unsupported(format!("state.read ({e})")),
    };
    let parsed: Action = match Action::deserialize(action) {
        Ok(Action::Other) | Err(_) => return Verdict::Unsupported(format!("action.{}", action_kind(action))),
        Ok(parsed) => parsed,
    };
    let played = if std::env::var_os("PARITY_ANY_RULES").is_some() { md_core::apply_any_rules(&run, &parsed) } else { apply(&run, &parsed) };
    match played {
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

/// The options a soak trace's run was created with: the header's `create`, or, for traces recorded before it was
/// written, what `soakRun` passes a plain player (`run-soak.ts`: waitOnMiss for the careful player only,
/// `runsFinished = seed % 12`, Depth 0, no camp preference, no kit, no bans).
fn create_options(trace: &Trace) -> Result<CreateRunOptions, String> {
    let seed = trace.seed.ok_or("create.no_seed")?;
    let player = trace.player.clone().unwrap_or_default();
    let create = trace.create.clone().unwrap_or(Value::Null);
    // A trace recorded before the header carried a player's bans, kit and Wild setup can only be created for the plain players.
    if trace.create.is_none() && !matches!(player.as_str(), "careful" | "average" | "sloppy") {
        return Err(format!("create.player.{player}"));
    }
    let num = |key: &str| create.get(key).and_then(Value::as_f64);
    Ok(CreateRunOptions {
        run_seed: seed,
        game_mode: Some("endless".into()),
        echo_feedback_enabled: Some(false),
        wait_on_miss: create.get("waitOnMiss").and_then(Value::as_bool).unwrap_or(player == "careful"),
        runs_finished: num("runsFinished").unwrap_or(seed % 12.0),
        depth: num("depth").unwrap_or(0.0),
        camp_preference: create.get("campPreference").and_then(Value::as_str).map(str::to_string),
        best_score: 0.0,
        wild: create.get("wild").and_then(Value::as_bool).unwrap_or(false),
        relic_bans: create.get("relicBans").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect()).unwrap_or_default(),
        starting_kit: create.get("startingKit").and_then(Value::as_str).map(String::from),
        ..Default::default()
    })
}

/// md-core's own run for a soak trace, compared with the run TS created (`initial`).
fn create_verdict(trace: &Trace) -> (Verdict, Option<Value>) {
    let options = match create_options(trace) {
        Ok(options) => options,
        Err(feature) => return (Verdict::Unsupported(feature), None),
    };
    match create_run(&options) {
        Err(Refusal::Unsupported(feature)) => (Verdict::Unsupported(feature), None),
        Ok(run) => {
            let mut got = serde_json::to_value(&run).expect("serializes");
            // The banker's soak turns cash-in on over the run it created (`run-soak.ts`: `comboCashIn: true`).
            if trace.create.as_ref().and_then(|c| c.get("comboCashIn")).and_then(Value::as_bool) == Some(true) {
                got["comboCashIn"] = Value::Bool(true);
            }
            let mut out = Vec::new();
            diff("", &got, &trace.initial, &mut out);
            if out.is_empty() { (Verdict::Matched, Some(got)) } else { (Verdict::Differed(out), None) }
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
    /// md-core's `create_run` against each soak trace's first state.
    create: Tally,
    unsupported: BTreeMap<String, u64>,
    differed_fields: BTreeMap<String, u64>,
    examples: BTreeMap<String, String>,
    free_run: BTreeMap<String, (u64, u64, u64)>, // kind -> (traces played to the end, actions matched in a row, actions)
    free_run_stops: BTreeMap<String, u64>,
    /// A two-card resolve's refusals, by feature: what the match and miss paths still lack.
    resolve_unsupported: BTreeMap<String, u64>,
    /// Matched resolves by what the turn was: a match, a miss, a match that cleared the floor.
    resolve_outcomes: BTreeMap<String, u64>,
    /// Step-wise, by corpus and rules version.
    by_rules: BTreeMap<String, Tally>,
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
        // Why the free run would stop at each step (None: it goes on), from the same verdicts.
        let mut stops: Vec<Option<String>> = Vec::with_capacity(trace.steps.len());
        for (index, (action, after)) in trace.steps.iter().enumerate() {
            let verdict = step(&before, action, after);
            stops.push(match &verdict {
                Verdict::Matched => None,
                Verdict::Differed(_) => Some(format!("differed on {}", action_kind(action))),
                Verdict::Unsupported(feature) => Some(format!("unsupported {feature}")),
            });
            let name = action_kind(action);
            report.by_kind.entry(kind.clone()).or_default().add(&verdict);
            report.by_action.entry(name.clone()).or_default().add(&verdict);
            let rules = before.get("runRulesVersion").and_then(Value::as_f64).unwrap_or(0.0);
            report.by_rules.entry(format!("{kind} {rules:03}")).or_default().add(&verdict);
            match &verdict {
                Verdict::Unsupported(feature) => {
                    *report.unsupported.entry(feature.clone()).or_default() += 1;
                    if name == "resolve" {
                        *report.resolve_unsupported.entry(feature.clone()).or_default() += 1;
                    }
                }
                Verdict::Differed(paths) => {
                    let mut fields: Vec<String> = paths.iter().map(|p| field_of(p)).collect();
                    fields.dedup();
                    for field in fields {
                        let key = format!("{name} {field}");
                        *report.differed_fields.entry(key.clone()).or_default() += 1;
                        report.examples.entry(key).or_insert_with(|| format!("{} step {index}: {}", trace.name, paths.join("; ")));
                    }
                }
                Verdict::Matched => {
                    if name == "resolve" {
                        let stat = |run: &Value, key: &str| run.get("stats").and_then(|s| s.get(key)).and_then(Value::as_f64).unwrap_or(0.0);
                        let outcome = if after.get("status").and_then(Value::as_str) == Some("levelComplete") {
                            "match that cleared the floor"
                        } else if stat(after, "matchesFound") > stat(&before, "matchesFound") {
                            "match"
                        } else {
                            "miss"
                        };
                        *report.resolve_outcomes.entry(outcome.to_string()).or_default() += 1;
                    }
                }
            }
            before = after.clone();
        }

        // Free run: md-core carries its own state from the start; stops at the first action that is not equal.
        // (The start itself is the TS-created run until md-core creates runs from a seed: see STATUS.md.)
        // A soak trace starts from md-core's own created run; a hall room's run is built by the room (not ported).
        let mut own = trace.initial.clone();
        let mut in_a_row = 0u64;
        let mut stop = None;
        if kind == "soak" {
            let (verdict, created) = create_verdict(&trace);
            report.create.add(&verdict);
            match verdict {
                Verdict::Matched => own = created.expect("matched carries the run"),
                Verdict::Differed(paths) => {
                    let mut fields: Vec<String> = paths.iter().map(|p| field_of(p)).collect();
                    fields.dedup();
                    for field in fields {
                        let key = format!("create {field}");
                        *report.differed_fields.entry(key.clone()).or_default() += 1;
                        report.examples.entry(key).or_insert_with(|| format!("{}: {}", trace.name, paths.join("; ")));
                    }
                    stop = Some("differed on create".to_string());
                }
                Verdict::Unsupported(feature) => {
                    *report.unsupported.entry(feature.clone()).or_default() += 1;
                    stop = Some(format!("unsupported {feature}"));
                }
            }
        }
        // After a match the free run goes on from TS's state after it, which is the step-wise run's next input: only its
        // first step (from md-core's own created run) is new; every later one is the step-wise verdict.
        if stop.is_none() {
            if let Some((action, after)) = trace.steps.first() {
                let first = if own == trace.initial { stops[0].clone() } else {
                    match step(&own, action, after) {
                        Verdict::Matched => None,
                        Verdict::Differed(_) => Some(format!("differed on {}", action_kind(action))),
                        Verdict::Unsupported(feature) => Some(format!("unsupported {feature}")),
                    }
                };
                match first {
                    Some(reason) => stop = Some(reason),
                    None => {
                        in_a_row = 1;
                        for reason in &stops[1..] {
                            match reason {
                                None => in_a_row += 1,
                                Some(reason) => {
                                    stop = Some(reason.clone());
                                    break;
                                }
                            }
                        }
                    }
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
    s.push_str("\n\n## Step-wise, by rules version\n\n| Corpus, rules | Actions | Matched | Differed | Unsupported |\n|---|---|---|---|---|\n");
    for (key, tally) in &report.by_rules {
        s.push_str(&tally.row(&format!("`{key}`")));
        s.push('\n');
    }
    s.push_str("\n\n## Step-wise, by action\n\n| Action | Actions | Matched | Differed | Unsupported |\n|---|---|---|---|---|\n");
    let mut actions: Vec<_> = report.by_action.iter().collect();
    actions.sort_by(|a, b| b.1.total.cmp(&a.1.total).then(a.0.cmp(b.0)));
    for (name, tally) in actions {
        s.push_str(&tally.row(&format!("`{name}`")));
        s.push('\n');
    }
    s.push_str("\n### Two-card resolves\n\nMatched, by what the turn was:\n\n| Turn | Matched |\n|---|---|\n");
    for (outcome, count) in &report.resolve_outcomes {
        s.push_str(&format!("| {outcome} | {count} |\n"));
    }
    s.push_str("\nRefused, by feature:\n\n| Feature | Resolves |\n|---|---|\n");
    for (feature, count) in top(&report.resolve_unsupported, 25) {
        s.push_str(&format!("| `{feature}` | {count} |\n"));
    }
    s.push_str("\n## Run creation\n\nmd-core's `create_run` from each soak trace's seed and options, against the run TS created (its first state).\n\n| Created | Runs | Matched | Differed | Unsupported |\n|---|---|---|---|---|\n");
    s.push_str(&report.create.row("`create`"));
    s.push('\n');
    s.push_str("\n## Free run\n\nmd-core plays each trace on its own state from the start (a soak trace from the run md-core created) and stops at the first action that is not equal.\n\n| Corpus | Traces played to the end | Actions matched before the stop | Actions |\n|---|---|---|---|\n");
    for (kind, (ended, matched, total)) in &report.free_run {
        s.push_str(&format!("| {kind} | {ended} | {matched} | {total} |\n"));
    }
    s.push_str("\nWhere free runs stopped:\n\n| Stop | Traces |\n|---|---|\n");
    for (reason, count) in top(&report.free_run_stops, 80) {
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
