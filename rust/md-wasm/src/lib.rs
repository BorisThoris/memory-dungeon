//! md-core for JavaScript (PLAN.md Phase 2): the rules behind a JSON-string boundary, so the soak, the lab and the
//! hall can play a run on the Rust core in Node with the TS run beside it as the oracle. Every call answers a JSON
//! string: `{"ok": <run>}`, or `{"refused": "<feature>"}` where md-core fails closed (`Refusal::Unsupported`), or
//! `{"error": "<what>"}` for input it cannot read.

use md_core::{Action, CreateRunOptions, Refusal, RunState};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

fn answer(step: Result<RunState, Refusal>) -> String {
    match step {
        Ok(run) => match serde_json::to_value(&run) {
            Ok(run) => json!({ "ok": run }).to_string(),
            Err(e) => json!({ "error": format!("state.write ({e})") }).to_string(),
        },
        Err(Refusal::Unsupported(feature)) => json!({ "refused": feature }).to_string(),
    }
}

fn error(what: String) -> String {
    json!({ "error": what }).to_string()
}

/// `createNewRun` / `createWildRun` with TS's option names (`CreateRunOptions::from_json`).
#[wasm_bindgen(js_name = createRun)]
pub fn create_run(options: &str) -> String {
    let options: Value = match serde_json::from_str(options) {
        Ok(options) => options,
        Err(e) => return error(format!("options.read ({e})")),
    };
    match CreateRunOptions::from_json(&options) {
        Ok(options) => answer(md_core::create_run(&options)),
        Err(e) => error(e),
    }
}

/// One action (`md_core::Action`, as the parity traces write it) on a run.
#[wasm_bindgen]
pub fn apply(run: &str, action: &str) -> String {
    let run: RunState = match serde_json::from_str(run) {
        Ok(run) => run,
        Err(e) => return error(format!("state.read ({e})")),
    };
    let action: Action = match serde_json::from_str(action) {
        Ok(Action::Other) | Err(_) => return json!({ "refused": "action.unknown" }).to_string(),
        Ok(action) => action,
    };
    answer(md_core::apply(&run, &action))
}

/// The rules version md-core plays.
#[wasm_bindgen(js_name = rulesVersion)]
pub fn rules_version() -> f64 {
    md_core::run_creation_rules::GAME_RULES_VERSION
}

/// One gameplay command (`reduceGameplayCommand`) on a run: `{"ok": {run, command, events, accepted}}`.
#[wasm_bindgen(js_name = reduceCommand)]
pub fn reduce_command(run: &str, command: &str) -> String {
    let run: RunState = match serde_json::from_str(run) {
        Ok(run) => run,
        Err(e) => return error(format!("state.read ({e})")),
    };
    let command: Value = match serde_json::from_str(command) {
        Ok(command) => command,
        Err(e) => return error(format!("command.read ({e})")),
    };
    match md_core::gameplay_core::reduce_gameplay_command(&run, &command) {
        Ok(result) => match serde_json::to_value(&result.run) {
            Ok(run) => json!({ "ok": { "run": run, "command": result.command, "events": result.events, "accepted": result.accepted } }).to_string(),
            Err(e) => error(format!("state.write ({e})")),
        },
        Err(Refusal::Unsupported(feature)) => json!({ "refused": feature }).to_string(),
    }
}

/// `storeOffer`: `{"ok": {"rows": [...], "reroll": n}}`.
#[wasm_bindgen(js_name = storeOffer)]
pub fn store_offer(run: &str) -> String {
    let run: RunState = match serde_json::from_str(run) {
        Ok(run) => run,
        Err(e) => return error(format!("state.read ({e})")),
    };
    match md_core::store_offer_rules::store_offer(&run) {
        Ok(rows) => {
            let rows: Vec<Value> = rows.iter().map(|row| row.to_json()).collect();
            json!({ "ok": { "rows": rows, "reroll": md_core::store_offer_rules::stop_reroll_price(&run) } }).to_string()
        }
        Err(feature) => json!({ "refused": feature }).to_string(),
    }
}

/// `applyResolvedRun`: `{"ok": {save, run, unlocked}}`. `moment` is `{nowMs, nowIso, session, assisted}`.
#[wasm_bindgen(js_name = recordStep)]
pub fn record_step(save: &str, before: Option<String>, run: &str, moment: &str) -> String {
    let read = |text: &str| md_platform::js::parse_json_text(text).map_err(|e| error(format!("read ({e})")));
    let (save, moment) = match (read(save), read(moment)) {
        (Ok(save), Ok(moment)) => (save, moment),
        (Err(e), _) | (_, Err(e)) => return e,
    };
    let run: RunState = match serde_json::from_str(run) {
        Ok(run) => run,
        Err(e) => return error(format!("state.read ({e})")),
    };
    let text = |key: &str| moment.get(key).and_then(Value::as_str).unwrap_or_default();
    let at = md_platform::progress::Moment {
        now_ms: moment.get("nowMs").and_then(Value::as_f64).unwrap_or(0.0),
        now_iso: text("nowIso"),
        session: text("session"),
        assisted: moment.get("assisted") == Some(&Value::Bool(true)),
    };
    match md_platform::progress::record_step(&save, before.as_deref(), &run, &at) {
        Ok(done) => match serde_json::to_value(&done.run) {
            Ok(run) => json!({ "ok": { "save": done.save, "run": run, "unlocked": done.unlocked } }).to_string(),
            Err(e) => error(format!("state.write ({e})")),
        },
        Err(feature) => json!({ "refused": feature }).to_string(),
    }
}
