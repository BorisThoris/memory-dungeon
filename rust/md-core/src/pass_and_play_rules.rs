//! `pass-and-play-rules.ts`: two to four people, one device, one board. The board plays as it always does; a turn's facts
//! say whose score it is and whether the device moves on.

use serde_json::{json, Value};

use crate::state::{nni_value, RunState};

/// How many floors a table plays.
pub const PASS_AND_PLAY_FLOORS: f64 = 3.0;
pub const MIN_SEATS: f64 = 2.0;
pub const MAX_SEATS: f64 = 4.0;

/// `createPassAndPlayState`. The labels are English; a screen names a seat by its place.
pub fn create_pass_and_play(seats: f64) -> Value {
    let count = if seats.is_finite() { seats.trunc().clamp(MIN_SEATS, MAX_SEATS) } else { MIN_SEATS } as usize;
    let seat = |n: usize| {
        json!({
            "id": format!("seat-{n}"), "label": format!("Player {n}"),
            "matches": 0, "score": 0, "turns": 0, "chunkPairs": 0, "bestChain": 0, "chain": 0
        })
    };
    json!({ "activeSeatIndex": 0, "handoffPending": false, "handoffChainLost": 0, "seats": (1..=count).map(seat).collect::<Vec<_>>() })
}

/// `isPassAndPlayRun`.
pub fn is_shared_table(run: &RunState) -> bool {
    run.get("passAndPlay").and_then(|t| t.get("seats")).and_then(Value::as_array).is_some_and(|s| s.len() >= MIN_SEATS as usize)
}

/// `projectPassAndPlayTurn` (`passAndPlayProjection.ts`): the turn credited to whoever took it, from the
/// `board.turn_resolved` event among these; a miss moves the device on.
pub fn credit_turn(run: &mut RunState, events: &[Value]) {
    let Some(turn) = events.iter().rev().find(|e| e["type"] == "board.turn_resolved") else { return };
    let Some(mut table) = run.get("passAndPlay").filter(|t| !t.is_null()).cloned() else { return };
    let matched = matches!(turn["outcome"].as_str(), Some("match" | "gambit_match"));
    let number = |value: &Value| value.as_f64().unwrap_or(0.0);
    let facts = &turn["announcement"];
    let active = nni_value(table.get("activeSeatIndex")) as usize;
    let seats = table["seats"].as_array().map_or(0, Vec::len);
    let mut chain_lost = 0.0;
    if let Some(seat) = table["seats"].get_mut(active) {
        let had = |key: &str| nni_value(seat.get(key));
        chain_lost = had("chain");
        let chain = if matched { nni_value(facts.get("chainAfter")) } else { 0.0 };
        let broken = if matched { (number(&facts["chunkPairsBrokenAfter"]) - number(&facts["chunkPairsBrokenBefore"])).max(0.0) } else { 0.0 };
        let credited = [
            ("matches", had("matches") + if matched { 1.0 } else { 0.0 }),
            ("score", number(&seat["score"]) + (number(&turn["totalScoreAfter"]) - number(&turn["totalScoreBefore"])).trunc()),
            ("turns", had("turns") + 1.0),
            ("chunkPairs", had("chunkPairs") + broken),
            ("bestChain", had("bestChain").max(chain)),
            ("chain", chain),
        ];
        for (key, value) in credited {
            seat[key] = json!(value);
        }
    }
    if !matched {
        table["activeSeatIndex"] = json!((active + 1) % seats.max(1));
    }
    table["handoffPending"] = json!(!matched);
    table["handoffChainLost"] = json!(if matched { 0.0 } else { chain_lost });
    run.set("passAndPlay", table);
}

/// `acknowledgePassAndPlayHandoff`: the next player has acted. None: nobody was waiting.
pub fn acknowledge_handoff(run: &RunState) -> Option<RunState> {
    let mut table = run.get("passAndPlay").filter(|t| t["handoffPending"] == true)?.clone();
    table["handoffPending"] = false.into();
    let mut next = run.clone();
    next.set("passAndPlay", table);
    Some(next)
}

/// `routePassAndPlayFinalFloorToGameOver`: the table's last floor is cleared, and the standings decide it.
pub fn end_after_final_floor(run: &RunState) -> Option<RunState> {
    let cleared = run.last_level_result.as_ref().and_then(|r| r.get("level")).and_then(Value::as_f64).or(run.board.as_ref().map(|b| b.level));
    if run.status != "levelComplete" || !is_shared_table(run) || cleared.unwrap_or(0.0) < PASS_AND_PLAY_FLOORS {
        return None;
    }
    let mut next = run.clone();
    next.status = "gameOver".into();
    next.set("runEndReason", "pass_and_play_final_floor".into());
    Some(next)
}
