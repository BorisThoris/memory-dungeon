//! `gameplay-core.ts`: the command reducer. A command is one thing the player (or the app's clock) does; the reducer plays
//! it through the same rules as `apply` and answers the run after it with the events the HUD, the journal and the screen
//! reader are written from. A command the rules do not allow leaves the run as it was and says why.

use serde_json::{json, Map, Value};

use crate::board_turn_event_facts::{board_turn_announcement_facts, safe_board_columns};
use crate::gameplay_commands::{parse_command, SCHEMA_VERSION};
use crate::i18n_en::{js_num, plural};
use crate::resolve::{resolve_board_turn_in, TurnContext, WildMatch};
use crate::session_stats_rules::normalize_session_stats;
use crate::state::{nni, nni_value, string_array, RunState};
use crate::tile_identity::WILD_PAIR_KEY;
use crate::{powers, Refusal};

/// `GameplayCommandResult`.
#[derive(Clone, Debug)]
pub struct CommandResult {
    pub run: RunState,
    /// The command as the schema read it; None when it refused it.
    pub command: Option<Map<String, Value>>,
    pub events: Vec<Value>,
    pub accepted: bool,
}

/// `GAMEPLAY_CONTENT_DEFINITIONS`: what the effects engine still resolves.
struct Definition {
    id: &'static str,
    version: f64,
    source: Source,
}
const DEFINITIONS: [Definition; 2] = [
    Definition { id: "trait.conduit_echo_peek", version: 1.0, source: ("trait", "conduit_echo_peek") },
    Definition { id: "findable.score_glint", version: 1.0, source: ("findable", "score_glint") },
];
const SCORE_GLINT_SCORE: f64 = 25.0;

type Source = (&'static str, &'static str);
const SYSTEM: Source = ("system", "gameplay-core");

/// `makeGameplayEventWriter`.
struct Events<'a> {
    command_id: &'a str,
    list: Vec<Value>,
}

impl Events<'_> {
    fn write(&mut self, source: Source, kind: &str, payload: Value) {
        let sequence = self.list.len();
        let mut event = Map::new();
        event.insert("type".into(), kind.into());
        if let Value::Object(fields) = payload {
            event.extend(fields);
        }
        event.insert("schemaVersion".into(), json!(SCHEMA_VERSION));
        event.insert("eventId".into(), format!("{}:{sequence}", self.command_id).into());
        event.insert("commandId".into(), self.command_id.into());
        event.insert("sequence".into(), json!(sequence));
        event.insert("source".into(), json!({ "kind": source.0, "id": source.1 }));
        self.list.push(Value::Object(event));
    }
    fn say(&mut self, source: Source, cue: &str, tone: &str, message: String) {
        self.write(source, "feedback.requested", json!({ "cue": cue, "message": message, "tone": tone }));
    }
    /// An `inventory.changed` for one charge spent.
    fn spent(&mut self, source: Source, item: &str, before: f64, after: f64) {
        self.write(
            source,
            "inventory.changed",
            json!({ "itemId": item, "operation": "consume", "requested": 1, "applied": after - before, "before": before, "after": after }),
        );
    }
}

/// What a command comes to: the run after it, or why it is refused.
type Outcome = Result<Result<RunState, String>, Refusal>;

fn refuse(reason: &str) -> Outcome {
    Ok(Err(reason.to_string()))
}

/// The rules hand an unplayed run back unchanged; TS tells it by identity.
fn changed(run: &RunState, next: RunState) -> Option<RunState> {
    (next != *run).then_some(next)
}

/// `tilePlace`: a face-down card by its place, so a line never says what is under it.
fn tile_place(run: &RunState, id: &str) -> String {
    match run.board.as_ref().and_then(|b| b.tile_index(id).map(|index| (index, safe_board_columns(b)))) {
        Some((index, columns)) => format!("row {}, column {}", index / columns + 1, index % columns + 1),
        None => "a tile".into(),
    }
}

fn label(run: &RunState, id: &str) -> Option<String> {
    run.board.as_ref()?.tile(id)?.rest.get("label")?.as_str().map(str::to_string)
}

/// `chargesLeft`.
fn charges_left(count: f64, noun: &str) -> String {
    if count == 1.0 { format!("1 {noun} remains") } else { format!("{} {noun}s remain", js_num(count)) }
}

fn trait_label(kind: &str) -> &str {
    match kind {
        "echo" => "Echo",
        "heavy" => "Heavy",
        "conduit" => "Conduit",
        "stasis" => "Stasis",
        other => other,
    }
}

fn element_name(suit: &str) -> &str {
    match suit {
        "ember" => "Fire",
        "tide" => "Water",
        "bone" => "Frost",
        "moss" => "Grove",
        other => other,
    }
}

fn misses_left(run: &RunState) -> f64 {
    crate::miss_bank::read_miss_bank(run)
        .map_or(0.0, |bank| crate::miss_bank::sum_misses(&crate::miss_bank::normalize_miss_bank(&bank)))
}

fn event_tile_ids(event: &Value) -> Vec<String> {
    string_array(event.get("tileIds"))
}

/// `getGameplayFeedbackCriticalSnapshot`: what the HUD shows that a flip may move.
fn feedback_critical(run: &RunState) -> Vec<f64> {
    let stats = normalize_session_stats(&run.stats);
    let mut facts: Vec<f64> = ["currentStreak", "currentLevelScore", "totalScore", "tries", "mismatches"].iter().map(|k| nni_value(stats.get(*k))).collect();
    facts.extend(
        ["shuffleCharges", "regionShuffleCharges", "peekCharges", "flashPairCharges", "recallMatchesThisFloor", "recallMistakesThisFloor", "recallBonusScoreThisFloor"]
            .iter()
            .map(|k| run.nni(k)),
    );
    facts.push(nni(run.recall_focus));
    facts.extend(["pinnedTileIds", "forgottenTileIdsThisFloor"].iter().map(|k| run.get(k).and_then(Value::as_array).map_or(0, Vec::len) as f64));
    facts
}

/// `consumeBoardTurnWildMatch`'s events, and `applyWildMatchConsumeCommand`'s.
fn write_wild_match(run: &RunState, spent: &WildMatch, events: &mut Events) {
    let source = ("system", "wild_joker");
    let (before, after) = (spent.tokens_before, spent.tokens_before - 1.0);
    events.spent(source, "wild_match_token", before, after);
    events.write(
        source,
        "wild_match.consumed",
        json!({ "wildTileId": spent.wild_tile_id, "pairedTileId": spent.paired_tile_id, "tokensBefore": before, "tokensAfter": after }),
    );
    let bridged = label(run, &spent.paired_tile_id).unwrap_or_else(|| "a pair".into());
    let left = plural(after, "{0} wildcard token", "{0} wildcard tokens");
    events.say(source, "wild_joker.match_consumed", "reward", format!("Wild Joker bridged {bridged}; {left} remain."));
}

/// The `findable.score_glint` definition's effects.
fn write_score_glint(events: &mut Events) {
    let source = DEFINITIONS[1].source;
    events.write(source, "score.requested", json!({ "reason": "findable_match", "amount": SCORE_GLINT_SCORE }));
    events.say(source, "build.score_glint.matched", "reward", "Score Glint claimed: +25 score.".into());
}

/// The `trait.conduit_echo_peek` definition's effects.
fn write_conduit_echo_peek(before: f64, events: &mut Events) {
    let source = DEFINITIONS[0].source;
    events.write(
        source,
        "inventory.changed",
        json!({ "itemId": "peek_charge", "operation": "grant", "requested": 1, "applied": 1, "before": before, "after": before + 1.0 }),
    );
    events.say(source, "build.conduit_echo_peek.triggered", "reward", "Conduit relayed the Echo beside it into one peek charge.".into());
}

/// `effects.apply`. A failed condition is reported under the definition's own source, so it answers the events itself.
fn apply_effects(run: &RunState, command: &Map<String, Value>, events: &mut Events) -> Outcome {
    let id = command["definitionId"].as_str().unwrap_or_default();
    let version = command["definitionVersion"].as_f64().unwrap_or_default();
    let Some(definition) = DEFINITIONS.iter().find(|d| d.id == id) else {
        return refuse(&format!("Unknown gameplay definition {id}."));
    };
    if definition.version != version {
        return refuse(&format!("Definition version mismatch for {id}: command {}, current {}.", js_num(version), js_num(definition.version)));
    }
    let has = |list: &str, item: &str| string_array(command["facts"].get(list)).iter().any(|v| v == item);
    let failure = if id == DEFINITIONS[0].id {
        if !has("matchedTraits", "conduit") {
            Some("conduit was not matched")
        } else if !has("adjacentTraits", "echo") {
            Some("echo was not adjacent")
        } else {
            None
        }
    } else if !has("matchedFindables", "score_glint") {
        Some("score_glint was not matched")
    } else {
        None
    };
    if let Some(failure) = failure {
        events.write(definition.source, "command.rejected", json!({ "reason": format!("Condition failed: {failure}.") }));
        return refuse("");
    }
    if id == DEFINITIONS[1].id {
        write_score_glint(events);
        return Ok(Ok(run.clone()));
    }
    let before = run.nni("peekCharges");
    write_conduit_echo_peek(before, events);
    let mut next = run.clone();
    next.set("peekCharges", json!(before + 1.0));
    Ok(Ok(next))
}

/// `applyBoardTurnResolveCommand`.
fn resolve_turn(run: &RunState, command: &Map<String, Value>, events: &mut Events) -> Outcome {
    let Some(board) = run.board.as_ref().filter(|_| run.status == "resolving") else {
        return refuse("Board turn is not ready to resolve.");
    };
    let flipped = board.flipped_tile_ids.clone();
    if flipped.len() != 2 && flipped.len() != 3 {
        return refuse("Board turn requires exactly two or three flipped tiles.");
    }
    let mut turn = TurnContext { encore_pair_keys: string_array(command.get("encorePairKeys")), ..Default::default() };
    let Some(next) = changed(run, resolve_board_turn_in(run, &mut turn)?) else {
        return refuse("Board turn produced no transition.");
    };
    for _ in &turn.findables {
        write_score_glint(events);
    }
    if let Some(before) = turn.conduit_echo_peek {
        write_conduit_echo_peek(before, events);
    }
    if let Some(spent) = &turn.wild_match {
        write_wild_match(run, spent, events);
    }
    let (old, new) = (normalize_session_stats(&run.stats), normalize_session_stats(&next.stats));
    let stat = |stats: &Map<String, Value>, key: &str| nni_value(stats.get(key));
    let is_match = stat(&new, "matchesFound") > stat(&old, "matchesFound");
    let matched = flipped
        .iter()
        .filter_map(|id| next.board.as_ref()?.tile(id))
        .find(|t| is_match && t.state == "matched" && t.pair_key != WILD_PAIR_KEY);
    // Read from the board before the turn: a match consumes the findable.
    let findable = matched.and_then(|t| board.tile(&t.id)).and_then(|t| t.rest.get("findableKind")).cloned().unwrap_or(Value::Null);
    let outcome = match (flipped.len(), is_match) {
        (3, true) => "gambit_match",
        (3, false) => "gambit_mismatch",
        (_, true) => "match",
        (_, false) => "mismatch",
    };
    let announcement = board_turn_announcement_facts(run, &next);
    let mut payload = json!({
        "outcome": outcome,
        "flippedTileIds": flipped,
        "matchedPairKey": matched.map(|t| t.pair_key.clone()),
        "boardComplete": next.board.as_ref().is_some_and(crate::resolve::is_board_complete),
        "statusBefore": run.status,
        "statusAfter": next.status,
        "totalScoreBefore": stat(&old, "totalScore"),
        "totalScoreAfter": stat(&new, "totalScore"),
        "triesBefore": stat(&old, "tries"),
        "triesAfter": stat(&new, "tries"),
        "matchesBefore": stat(&old, "matchesFound"),
        "matchesAfter": stat(&new, "matchesFound"),
        "currentStreakAfter": stat(&new, "currentStreak"),
        "comboMultiplierAfter": crate::combo_pay_rules::run_combo_multiplier(&next),
        "comboGoldPaid": (next.nni("comboRungGold") - run.nni("comboRungGold")).max(0.0),
        "matchedFindableKind": findable,
        "floaterTileIds": announcement["anchorTileIds"],
        "traitInteractionTags": turn.trait_interaction_tags,
    });
    for key in ["findablesClaimedBefore", "findablesClaimedAfter", "findablesTotalBefore", "findablesTotalAfter"] {
        payload[key] = announcement[key].clone();
    }
    payload["announcement"] = Value::Object(announcement);
    events.write(("system", "board_turn"), "board.turn_resolved", payload);
    Ok(Ok(next))
}

/// `applyFloorAdvanceCommand`.
fn advance_floor(run: &RunState, events: &mut Events) -> Outcome {
    let Some(from) = run.board.as_ref().filter(|_| run.status == "levelComplete").map(|b| b.level) else {
        return refuse("Floor advancement requires a cleared floor.");
    };
    let next = crate::next_floor_transition_rules::advance_to_next_level(run)?;
    let over = next.status == "gameOver";
    let board = next.board.as_ref().filter(|_| next.status == "memorize");
    let field = |key: &str| board.and_then(|b| b.rest.get(key)).cloned().unwrap_or(Value::Null);
    let pairs = board.map_or(json!(0), |_| field("pairCount"));
    let source = ("system", "floor_advance");
    events.write(
        source,
        "floor.advanced",
        json!({
            "fromFloor": from,
            "toFloor": from + 1.0,
            "outcome": if over { "game_over" } else { "memorize" },
            "nextFloorTag": field("floorTag"),
            "nextFloorArchetypeId": field("floorArchetypeId"),
            "nextFeaturedObjectiveId": field("featuredObjectiveId"),
            "boardPairCount": pairs,
            "boardTileCount": board.map_or(0, |b| b.tiles.len()),
            "memorizeRemainingMs": board.and(next.timer_state.memorize_remaining_ms),
        }),
    );
    if over {
        events.say(source, "floor.advance.defeated", "warning", "Score Parasite ended the run before the next floor could be prepared.".into());
    } else {
        let line = format!("Floor {} is ready to memorize ({} pairs).", js_num(from + 1.0), js_num(nni_value(Some(&pairs))));
        events.say(source, "floor.advance.ready", "information", line);
    }
    Ok(Ok(next))
}

/// Every command but `effects.apply`, the turn and the floor's end.
fn play(run: &RunState, command: &Map<String, Value>, events: &mut Events) -> Outcome {
    let field = |key: &str| command.get(key).and_then(Value::as_str).unwrap_or_default();
    let target = field("targetTileId");
    let tiles = run.board.as_ref().map(|b| b.tiles.as_slice()).unwrap_or_default();
    match field("type") {
        "effects.apply" => apply_effects(run, command, events),
        "board.turn_resolve" => resolve_turn(run, command, events),
        "floor.advance" => advance_floor(run, events),
        "board.final_pair_reveal" => {
            let Some(next) = crate::final_pair_rules::reveal_final_pair(run) else { return refuse("No final pair is ready.") };
            let mut up = tiles.iter().filter(|t| t.state == "flipped").count();
            for id in &next.board.as_ref().expect("revealed").flipped_tile_ids {
                if tiles.iter().any(|t| t.id == *id && t.state == "hidden") {
                    up += 1;
                    let flip = json!({ "tileId": id, "outcome": "flipped", "flippedCountAfter": up, "statusAfter": next.status });
                    events.write(("system", "final_pair"), "board.tile_flipped", flip);
                }
            }
            Ok(Ok(next))
        }
        "board.reflow" => {
            let columns = command["columns"].as_f64().unwrap_or_default();
            let Some(next) = crate::board_layout_rules::reflow_run_board(run, columns) else {
                return refuse("The board cannot change shape now or already has this shape.");
            };
            let shape = &next.board.as_ref().expect("reflowed").rest;
            events.write(("system", "board_layout"), "board.reflowed", json!({ "columns": shape["columns"], "rows": shape["rows"] }));
            Ok(Ok(next))
        }
        "board.meteor" => {
            let Some(next) = changed(run, powers::call_meteor(run, target)?) else {
                return refuse("A meteor needs a stored charge and a living target during play.");
            };
            let cards = nni_value(next.board.as_ref().and_then(|b| b.rest.get("meteorImpact")).and_then(|m| m.get("cards")));
            let line = format!("Meteor cleared {} cards; {}.", js_num(cards), charges_left(next.nni("meteorCharges"), "meteor"));
            events.say(("power", "meteor"), "power.meteor.used", "information", line);
            Ok(Ok(next))
        }
        "board.peek" => {
            let Some(next) = changed(run, powers::apply_peek(run, target)?) else {
                return refuse("Peek is not legal for the current run and target.");
            };
            let source = ("power", "peek");
            let (before, after) = (run.nni("peekCharges"), next.nni("peekCharges"));
            events.spent(source, "peek_charge", before, after);
            events.write(
                source,
                "board.peeked",
                json!({
                    "targetTileId": target, "peekChargesBefore": before, "peekChargesAfter": after,
                    "recallFocusBefore": nni(run.recall_focus), "recallFocusAfter": nni(next.recall_focus),
                }),
            );
            let name = label(run, target).unwrap_or_else(|| "a tile".into());
            let line = format!("Peek revealed {name} at {}; {}.", tile_place(run, target), charges_left(after, "charge"));
            events.say(source, "power.peek.used", "information", line);
            Ok(Ok(next))
        }
        "run.take_relic" => {
            let replace = command.get("replaceRelicId").and_then(Value::as_str);
            let Some(next) = crate::misers_purse_rules::take_misers_purse(run, replace) else {
                return refuse("There is no Miser's Purse on offer, or no relic named to make room for it.");
            };
            let source = ("power", "misers_purse");
            let (before, after) = (misses_left(run), misses_left(&next));
            events.write(source, "run.relic_taken", json!({ "relicId": "misers_purse", "missesBefore": before, "missesAfter": after }));
            let room = if after < before { format!("; {} miss went to make room", js_num(before - after)) } else { String::new() };
            let cap = js_num(crate::miss_bank::miss_bank_cap_plain(&next));
            let line = format!("You took up the Miser's Purse: clears pay double gold, and the bank holds {cap}{room}.");
            events.say(source, "power.misers_purse.taken", "information", line);
            Ok(Ok(next))
        }
        "board.still_bell" => {
            let Some(rung) = crate::realm_charges::ring_still_bell(run) else {
                return refuse("A still bell needs a realm floor in play, nothing face up, and a card the realm is holding.");
            };
            let source = ("power", "still_bell");
            let after = rung.run.nni("stillBellCharges");
            let answer = rung.answer.as_ref().and_then(|a| a.get("kind")).and_then(Value::as_str);
            events.write(
                source,
                "realm.stilled",
                json!({
                    "realmId": crate::realm_rules::run_realm_id(run).unwrap_or_else(|| "none".into()),
                    "freedTileIds": rung.freed_tile_ids,
                    "answerKind": answer,
                    "answerTileIds": rung.answer.as_ref().map(event_tile_ids).unwrap_or_default(),
                    "stillBellChargesBefore": run.nni("stillBellCharges"),
                    "stillBellChargesAfter": after,
                }),
            );
            let spent = format!("{} left", plural(after, "{0} bell", "{0} bells"));
            let answered = answer.map(|kind| format!(", and the realm answered with {kind}")).unwrap_or_default();
            let freed = plural(rung.freed_tile_ids.len() as f64, "{0} held card", "{0} held cards");
            events.say(source, "power.still_bell.used", "information", format!("The still bell rang: {freed} let go{answered}; {spent}."));
            Ok(Ok(rung.run))
        }
        "board.storm_glass" => {
            let Some(broken) = crate::realm_charges::break_storm_glass(run) else {
                return refuse("A storm glass needs a realm floor in play with nothing face up.");
            };
            let source = ("power", "storm_glass");
            let after = broken.run.nni("stormGlassCharges");
            let kind = broken.event["kind"].as_str().unwrap_or_default();
            let (touched, lit) = (event_tile_ids(&broken.event), broken.lit_tile_ids.len());
            events.write(
                source,
                "realm.weather_called",
                json!({
                    "realmId": crate::realm_rules::run_realm_id(run).unwrap_or_else(|| "none".into()),
                    "weatherKind": kind, "touchedTileIds": touched, "litTileIds": broken.lit_tile_ids,
                    "stormGlassChargesBefore": run.nni("stormGlassCharges"), "stormGlassChargesAfter": after,
                }),
            );
            let what = if kind == "empowered" { "the fire fed its own cards" } else { kind };
            let on = plural(touched.len() as f64, "{0} card", "{0} cards");
            let shown = match lit {
                0 => String::new(),
                1 => "; 1 card it moved is lit until your next flip".into(),
                n => format!("; {n} cards it moved are lit until your next flip"),
            };
            let spent = plural(after, "{0} storm glass", "{0} storm glasses");
            events.say(source, "power.storm_glass.used", "information", format!("The storm glass broke: {what} on {on}{shown}; {spent} left."));
            Ok(Ok(broken.run))
        }
        "board.crucible" => {
            let Some(poured) = crate::crucible_rules::melt_in_crucible(run, target)? else {
                return refuse("A crucible needs one card face up whose pair is not the last on the floor.");
            };
            let source = ("power", "crucible");
            let after = poured.run.nni("crucibleCharges");
            events.write(
                source,
                "board.transmuted",
                json!({
                    "targetTileId": target, "meltedTileIds": poured.melted_tile_ids, "recastTileIds": poured.recast_tile_ids,
                    "fromSuit": poured.from_suit, "toSuit": poured.to_suit,
                    "crucibleChargesBefore": run.nni("crucibleCharges"), "crucibleChargesAfter": after,
                }),
            );
            let spent = format!("{} left", plural(after, "{0} crucible", "{0} crucibles"));
            let pairs = poured.recast_tile_ids.len() / 2;
            let line = match (&poured.from_suit, &poured.to_suit) {
                (Some(from), Some(to)) if pairs > 0 => format!(
                    "The crucible melted that pair and recast {pairs} {} {} as {}, new faces in new places; {spent}.",
                    element_name(from),
                    if pairs == 1 { "pair" } else { "pairs" },
                    element_name(to)
                ),
                _ => format!("The crucible melted that card and its twin; {spent}."),
            };
            events.say(source, "power.crucible.used", "information", line);
            Ok(Ok(poured.run))
        }
        "board.bomb" => {
            let Some(next) = changed(run, powers::apply_bomb(run, target)?) else {
                return refuse("A bomb needs one card face up whose pair is not the last on the floor.");
            };
            let source = ("power", "bomb");
            let after = next.nni("bombCharges");
            let pair = tiles.iter().find(|t| t.id == target).map_or("unknown", |t| &t.pair_key);
            events.write(
                source,
                "board.bombed",
                json!({ "targetTileId": target, "pairKey": pair, "bombChargesBefore": run.nni("bombCharges"), "bombChargesAfter": after }),
            );
            let line = format!("Bomb took that card and its twin off the board; {}.", charges_left(after, "bomb"));
            events.say(source, "power.bomb.used", "information", line);
            Ok(Ok(next))
        }
        "board.sweep" => {
            let kind = field("trait");
            let pair = crate::trait_charge_rules::sweep_target_pair(run, kind);
            let (Some(pair), Some(next)) = (pair, changed(run, crate::trait_charge_rules::apply_sweep(run, kind)?)) else {
                return refuse("A sweep needs nothing face up and a face-down pair of that trait that is not the last on the floor.");
            };
            let source = ("power", "sweep");
            let after = next.nni("sweepCharges");
            let ids: Vec<&str> = tiles.iter().filter(|t| t.pair_key == pair).map(|t| t.id.as_str()).collect();
            events.write(
                source,
                "board.swept",
                json!({ "trait": kind, "pairKey": pair, "tileIds": ids, "sweepChargesBefore": run.nni("sweepCharges"), "sweepChargesAfter": after }),
            );
            let line = format!("Sweep took a {} pair off the board; {}.", trait_label(kind), charges_left(after, "sweep"));
            events.say(source, "power.sweep.used", "information", line);
            Ok(Ok(next))
        }
        "board.inscribe" => {
            let kind = field("trait");
            let Some(next) = changed(run, crate::trait_charge_rules::apply_inscribe(run, target, kind)) else {
                return refuse("An inscription needs nothing face up and a face-down pair with no trait whose two cards you have turned this floor.");
            };
            let source = ("power", "inscribe");
            let after = next.nni("inscribeCharges");
            let pair = tiles.iter().find(|t| t.id == target).map_or("unknown", |t| &t.pair_key);
            events.write(
                source,
                "board.inscribed",
                json!({ "targetTileId": target, "pairKey": pair, "trait": kind, "inscribeChargesBefore": run.nni("inscribeCharges"), "inscribeChargesAfter": after }),
            );
            let line = format!("That pair now carries {}; {}.", trait_label(kind), charges_left(after, "inscription"));
            events.say(source, "power.inscribe.used", "information", line);
            Ok(Ok(next))
        }
        "board.pin_toggle" => {
            let Some(next) = changed(run, powers::toggle_pinned_tile(run, target)?) else {
                return refuse("Pin toggle is not legal for the current run and target.");
            };
            let source = ("power", "pin");
            let (before, after) = (string_array(run.get("pinnedTileIds")), string_array(next.get("pinnedTileIds")));
            let pinned = after.iter().any(|id| id == target);
            let cap = powers::MAX_PINNED_TILES;
            events.write(
                source,
                "board.pin_changed",
                json!({ "targetTileId": target, "pinned": pinned, "pinnedCountBefore": before.len(), "pinnedCountAfter": after.len(), "pinCapacity": cap }),
            );
            let word = if pinned { "pinned" } else { "unpinned" };
            let line = format!("Tile at {} {word}; {}/{cap} pins active.", tile_place(run, target), after.len());
            events.say(source, "power.pin.toggled", "information", line);
            Ok(Ok(next))
        }
        "board.gambit_commit" => {
            let up = run.board.as_ref().map(|b| b.flipped_tile_ids.as_slice()).unwrap_or_default();
            let [first, second] = up else { return refuse("Gambit cannot commit this third tile.") };
            if run.status != "resolving"
                || !run.gambit_available_this_floor
                || run.gambit_third_flip_used
                || up.iter().any(|id| id == target)
                || !tiles.iter().any(|t| t.id == target && t.state == "hidden")
            {
                return refuse("Gambit cannot commit this third tile.");
            }
            let source = ("power", "gambit");
            events.write(source, "board.gambit_commit.requested", json!({ "targetTileId": target, "committedTileIds": [first, second, target] }));
            let line = format!("Gambit committed the tile at {} as a three-tile rescue.", tile_place(run, target));
            events.say(source, "power.gambit.committed", "warning", line);
            Ok(Ok(run.clone()))
        }
        "board.shuffle" => {
            let Some(next) = changed(run, powers::apply_shuffle(run)?) else {
                return refuse("Full-board shuffle is not legal for the current run.");
            };
            let source = ("power", "shuffle");
            let after = next.nni("shuffleCharges");
            events.spent(source, "shuffle_charge", run.nni("shuffleCharges"), after);
            let ids: Vec<&str> = tiles.iter().filter(|t| t.state == "hidden").map(|t| t.id.as_str()).collect();
            events.write(
                source,
                "board.shuffled",
                json!({ "affectedTileIds": ids, "shuffleNonceBefore": run.nni("shuffleNonce"), "shuffleNonceAfter": next.nni("shuffleNonce") }),
            );
            events.say(source, "power.shuffle.used", "information", format!("Full-board shuffle committed; {}.", charges_left(after, "charge")));
            Ok(Ok(next))
        }
        "board.region_shuffle" => {
            let row = command["rowIndex"].as_f64().unwrap_or_default();
            let Some(next) = changed(run, powers::apply_region_shuffle(run, row as usize)?) else {
                return refuse("Row shuffle is not legal for the current run and row.");
            };
            let source = ("power", "region_shuffle");
            let after = next.nni("regionShuffleCharges");
            events.spent(source, "region_shuffle_charge", run.nni("regionShuffleCharges"), after);
            let columns = run.board.as_ref().map_or(0.0, |b| nni(crate::common::board_columns(b)));
            let ids: Vec<&str> = tiles
                .iter()
                .enumerate()
                .filter(|(i, t)| t.state == "hidden" && columns > 0.0 && (*i as f64 / columns).floor() == row)
                .map(|(_, t)| t.id.as_str())
                .collect();
            events.write(
                source,
                "board.region_shuffled",
                json!({ "rowIndex": row, "affectedTileIds": ids, "shuffleNonceBefore": run.nni("shuffleNonce"), "shuffleNonceAfter": next.nni("shuffleNonce") }),
            );
            let line = format!("Row {} shuffled; {}.", js_num(row + 1.0), charges_left(after, "row/swap charge"));
            events.say(source, "power.region_shuffle.used", "information", line);
            Ok(Ok(next))
        }
        "board.tile_swap" => {
            let (first, second) = (field("firstTileId"), field("secondTileId"));
            let Some(next) = changed(run, powers::apply_tile_swap(run, first, second)?) else {
                return refuse("Tile swap is not legal for the current run and targets.");
            };
            let source = ("power", "tile_swap");
            let after = next.nni("regionShuffleCharges");
            events.spent(source, "region_shuffle_charge", run.nni("regionShuffleCharges"), after);
            events.write(
                source,
                "board.tiles_swapped",
                json!({ "firstTileId": first, "secondTileId": second, "shuffleNonceBefore": run.nni("shuffleNonce"), "shuffleNonceAfter": next.nni("shuffleNonce") }),
            );
            let line = format!(
                "Tile at {} swapped with tile at {}; {}.",
                tile_place(run, first),
                tile_place(run, second),
                charges_left(after, "row/swap charge")
            );
            events.say(source, "power.tile_swap.used", "information", line);
            Ok(Ok(next))
        }
        "board.flash_pair" => {
            let Some(next) = changed(run, powers::apply_flash_pair(run)) else { return refuse("Flash Pair is not legal for the current run.") };
            let [first, second] = &next.flash_pair_revealed_tile_ids[..] else {
                return refuse("Flash Pair did not reveal exactly one pair.");
            };
            let source = ("power", "flash_pair");
            let (before, after) = (run.nni("flashPairCharges"), next.nni("flashPairCharges"));
            events.spent(source, "flash_pair_charge", before, after);
            events.write(
                source,
                "board.flash_pair_revealed",
                json!({
                    "revealedTileIds": [first, second], "flashChargesBefore": before, "flashChargesAfter": after,
                    "shuffleNonceBefore": run.nni("shuffleNonce"), "shuffleNonceAfter": next.nni("shuffleNonce"),
                }),
            );
            let name = label(run, first).unwrap_or_else(|| "a tile".into());
            events.say(source, "power.flash_pair.used", "information", format!("Flash Pair revealed the {name} pair; {}.", charges_left(after, "charge")));
            Ok(Ok(next))
        }
        "board.undo_resolve" => {
            let restored = run.board.as_ref().map(|b| b.flipped_tile_ids.clone()).unwrap_or_default();
            let Some(next) = changed(run, powers::cancel_resolving_with_undo(run)) else {
                return refuse("Undo is not legal for the current resolving turn.");
            };
            let source = ("power", "undo_resolve");
            let (before, after) = (nni(run.undo_uses_this_floor), nni(next.undo_uses_this_floor));
            events.spent(source, "undo_charge", before, after);
            events.write(
                source,
                "board.resolve_undone",
                json!({
                    "restoredTileIds": restored, "undoUsesBefore": before, "undoUsesAfter": after,
                    "recallFocusBefore": nni(run.recall_focus), "recallFocusAfter": nni(next.recall_focus),
                }),
            );
            let line = format!("Pending flip cancelled; {} this floor.", charges_left(after, "undo use"));
            events.say(source, "power.undo_resolve.used", "information", line);
            Ok(Ok(next))
        }
        "board.curio_greet" => {
            let curio = run.get("floorCurioId").and_then(Value::as_str).unwrap_or_default();
            let next = changed(run, powers::greet_floor_curio(run));
            let (Some(next), Some(reply)) = (next, crate::floor_curio_greeting_rules::floor_curio_greeting_reply(curio, run)) else {
                return refuse("There is nobody on this floor to greet.");
            };
            let source = ("system", "floor_curio");
            events.write(
                source,
                "board.curio_greeted",
                json!({
                    "curioId": curio,
                    "peekChargesBefore": run.nni("peekCharges"), "peekChargesAfter": next.nni("peekCharges"),
                    "undoUsesBefore": nni(run.undo_uses_this_floor), "undoUsesAfter": nni(next.undo_uses_this_floor),
                }),
            );
            events.say(source, &format!("curio.{curio}.greeted"), "information", reply);
            Ok(Ok(next))
        }
        "board.tile_flip" => {
            let Some(next) = changed(run, crate::flip::flip_tile(run, target)?) else {
                return refuse("Tile flip is not legal for the current run.");
            };
            let source = ("system", "tile_flip");
            let up = next.board.as_ref().map_or(0, |b| b.flipped_tile_ids.len());
            events.write(
                source,
                "board.tile_flipped",
                json!({ "tileId": target, "outcome": "flipped", "flippedCountAfter": up, "statusAfter": next.status }),
            );
            if feedback_critical(run) != feedback_critical(&next) {
                events.say(source, "board.tile.flipped", "information", "Tile revealed.".into());
            }
            Ok(Ok(next))
        }
        "phase.memorize_complete" => {
            if run.status != "memorize" {
                return refuse("Run is not in the memorize phase.");
            }
            let Some(mut next) = changed(run, crate::study::finish_memorize_phase(run)?) else {
                return refuse("Memorize phase could not be completed.");
            };
            let momentum = nni_value(command.get("skipMomentum"));
            let source = ("system", "memorize");
            events.write(source, "phase.memorize_completed", json!({ "statusAfter": next.status }));
            let line = if momentum > 0.0 {
                next.set("skipMomentumThisChain", json!(next.nni("skipMomentumThisChain") + momentum));
                format!("Started early. Banked {} momentum on the chain.", js_num(momentum))
            } else {
                "Memorize phase over. Find the pairs.".into()
            };
            events.say(source, "phase.memorize.completed", "information", line);
            Ok(Ok(next))
        }
        "run.pause" => {
            let Some(mut next) = crate::run_timer_rules::pause_run(run) else { return refuse("Run cannot be paused from its current status.") };
            let timers = &command["timerSnapshot"];
            next.timer_state.memorize_remaining_ms = timers["memorizeRemainingMs"].as_f64();
            next.timer_state.resolve_remaining_ms = timers["resolveRemainingMs"].as_f64();
            next.timer_state.debug_reveal_remaining_ms = timers["debugRevealRemainingMs"].as_f64();
            let source = ("system", "run_timer");
            events.write(source, "run.paused", json!({ "statusBefore": run.status, "timerSnapshot": timers }));
            events.say(source, "run.paused", "information", "Run paused. Nothing moves until you resume.".into());
            Ok(Ok(next))
        }
        "run.resume" => {
            let Some(next) = crate::run_timer_rules::resume_run(run) else { return refuse("Run cannot be resumed from its current status.") };
            let source = ("system", "run_timer");
            let outcome = if next.status == "gameOver" { "game_over" } else { "resumed" };
            events.write(source, "run.resumed", json!({ "statusAfter": next.status, "outcome": outcome }));
            events.say(source, "run.resumed", "information", "Run resumed.".into());
            Ok(Ok(next))
        }
        "debug.reveal_activate" => {
            let disable = command["disableAchievementsOnDebug"] == Value::Bool(true);
            let source = ("system", "debug_reveal");
            events.write(source, "debug.reveal_activated", json!({ "outcome": "activated", "disableAchievementsOnDebug": disable }));
            events.say(source, "debug.reveal.activated", "information", "Debug reveal active.".into());
            Ok(Ok(crate::run_timer_rules::enable_debug_peek(run, disable)))
        }
        "debug.reveal_deactivate" => {
            let Some(next) = crate::run_timer_rules::disable_debug_peek(run) else { return refuse("Debug reveal is not active.") };
            let source = ("system", "debug_reveal");
            events.write(source, "debug.reveal_deactivated", json!({ "reason": field("reason") }));
            events.say(source, &format!("debug.reveal.{}", field("reason")), "information", "Debug reveal ended.".into());
            Ok(Ok(next))
        }
        "wild_match.consume" => {
            let find = |id: &str| tiles.iter().find(|t| t.id == id && t.state == "flipped");
            let tokens = run.nni("wildMatchesRemaining");
            let (Some(wild), Some(paired)) = (find(field("wildTileId")), find(field("pairedTileId"))) else {
                return refuse("Wild match token cannot be consumed for these tiles.");
            };
            if wild.id == paired.id || wild.pair_key != WILD_PAIR_KEY || !crate::flip::tiles_are_pair_match(wild, paired) || tokens <= 0.0 {
                return refuse("Wild match token cannot be consumed for these tiles.");
            }
            let spent = WildMatch { wild_tile_id: wild.id.clone(), paired_tile_id: paired.id.clone(), tokens_before: tokens };
            write_wild_match(run, &spent, events);
            let mut next = run.clone();
            next.set("wildMatchesRemaining", json!(tokens - 1.0));
            Ok(Ok(next))
        }
        other => Err(Refusal::Unsupported(format!("command.{other}"))),
    }
}

/// `reduceGameplayCommand`. An `Err` is md-core failing closed on a rule it has not ported, never the game's own refusal.
pub fn reduce_gameplay_command(run: &RunState, input: &Value) -> Result<CommandResult, Refusal> {
    if !crate::SUPPORTED_RULES.contains(&run.rules()) {
        return Err(Refusal::Unsupported(format!("rules_version.{}", run.rules())));
    }
    let command = parse_command(input);
    let command_id = command.as_ref().and_then(|c| c["commandId"].as_str()).unwrap_or("invalid-command").to_string();
    let mut events = Events { command_id: &command_id, list: Vec::new() };
    let outcome = match &command {
        Some(command) => play(run, command, &mut events)?,
        None => Err("Command failed schema validation.".into()),
    };
    let (next, accepted) = match outcome {
        Ok(next) => (next, true),
        Err(reason) => {
            // An effect whose condition failed has said so itself, under its own source.
            if events.list.is_empty() {
                events.write(SYSTEM, "command.rejected", json!({ "reason": reason }));
            }
            (run.clone(), false)
        }
    };
    Ok(CommandResult { run: next, command, events: events.list, accepted })
}
