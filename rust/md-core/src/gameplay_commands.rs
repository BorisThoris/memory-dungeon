//! `gameplayCommandSchema` (`gameplay-core-contracts.ts`): which commands the reducer takes, field by field. The zod
//! schemas are strict, so an unknown field refuses the command, and a defaulted one is filled in.

use serde_json::{json, Map, Value};

pub const SCHEMA_VERSION: f64 = 1.0;
const TRAITS: &[&str] = &["echo", "heavy", "conduit", "stasis"];
const FINDABLES: &[&str] = &["score_glint", "meteor_shard", "curio"];
const REPLACEABLE_RELICS: &[&str] = &["deep_pockets", "gilded_chain", "long_look", "tallow_candle"];
const MAX_SAFE_INTEGER: f64 = 9007199254740991.0;
const MEMORIZE_SKIP_MOMENTUM_MAX: f64 = crate::chain_tier_rules::CHAIN_TIER_CLEAN_FROM - 1.0;

/// A field's rule.
#[derive(Clone, Copy)]
enum Rule {
    /// `z.string().min(1).max(n)`: zod 4 counts code points, not UTF-16 units.
    Text(usize),
    /// `z.number().int()` between two bounds.
    Int(f64, f64),
    Bool,
    OneOf(&'static [&'static str]),
    Timers,
    Facts,
    EncoreKeys,
}
use Rule::{Bool, EncoreKeys, Facts, Int, OneOf, Text, Timers};

const ID: Rule = Text(160);
const COUNT: Rule = Int(0.0, MAX_SAFE_INTEGER);
const POSITIVE: Rule = Int(1.0, MAX_SAFE_INTEGER);

fn text(value: &Value, max: usize) -> bool {
    value.as_str().is_some_and(|s| (1..=max).contains(&s.chars().count()))
}

fn int(value: &Value, min: f64, max: f64) -> bool {
    value.as_f64().is_some_and(|n| n.fract() == 0.0 && n >= min && n <= max)
}

fn list(value: &Value, item: impl Fn(&Value) -> bool) -> bool {
    value.as_array().is_some_and(|items| items.iter().all(item))
}

impl Rule {
    /// The value as the schema reads it, or None when it refuses it.
    fn read(self, value: &Value) -> Option<Value> {
        let ok = match self {
            Text(max) => text(value, max),
            Int(min, max) => int(value, min, max),
            Bool => value.is_boolean(),
            OneOf(names) => value.as_str().is_some_and(|s| names.contains(&s)),
            Timers => value.as_object().is_some_and(|t| {
                t.len() == 3
                    && ["memorizeRemainingMs", "resolveRemainingMs", "debugRevealRemainingMs"]
                        .iter()
                        .all(|key| t.get(*key).is_some_and(|v| v.is_null() || int(v, 0.0, MAX_SAFE_INTEGER)))
            }),
            EncoreKeys => list(value, |v| text(v, 160)) && value.as_array().is_some_and(|a| a.len() <= 80),
            Facts => return read_facts(value),
        };
        ok.then(|| value.clone())
    }
}

/// `gameplayFactsSchema`.
fn read_facts(value: &Value) -> Option<Value> {
    let given = value.as_object()?;
    let mut facts = Map::new();
    for (key, names) in [("matchedTraits", TRAITS), ("adjacentTraits", TRAITS), ("matchedFindables", FINDABLES)] {
        let items = given.get(key).cloned().unwrap_or_else(|| json!([]));
        if !list(&items, |v| v.as_str().is_some_and(|s| names.contains(&s))) {
            return None;
        }
        facts.insert(key.into(), items);
    }
    let completed = given.get("featuredObjectiveCompleted").cloned().unwrap_or(Value::Bool(false));
    if !completed.is_boolean() {
        return None;
    }
    facts.insert("featuredObjectiveCompleted".into(), completed);
    given.keys().all(|key| facts.contains_key(key)).then_some(Value::Object(facts))
}

/// A command's fields besides `schemaVersion`, `commandId` and `type`; None for a type the game does not have.
fn fields(kind: &str) -> Option<&'static [(&'static str, Rule)]> {
    Some(match kind {
        "board.reflow" => &[("columns", POSITIVE)],
        "effects.apply" => &[("definitionId", Text(120)), ("definitionVersion", POSITIVE), ("facts", Facts)],
        "board.peek" | "board.pin_toggle" | "board.bomb" | "board.meteor" | "board.crucible" | "board.gambit_commit" | "board.tile_flip" => {
            &[("targetTileId", ID)]
        }
        "board.sweep" => &[("trait", OneOf(TRAITS))],
        "board.inscribe" => &[("targetTileId", ID), ("trait", OneOf(TRAITS))],
        "run.take_relic" => &[("relicId", OneOf(&["misers_purse"])), ("replaceRelicId", OneOf(REPLACEABLE_RELICS))],
        "board.region_shuffle" => &[("rowIndex", COUNT)],
        "board.tile_swap" => &[("firstTileId", ID), ("secondTileId", ID)],
        "board.turn_resolve" => &[("encorePairKeys", EncoreKeys)],
        "wild_match.consume" => &[("wildTileId", ID), ("pairedTileId", ID)],
        "phase.memorize_complete" => &[("skipMomentum", Int(0.0, MEMORIZE_SKIP_MOMENTUM_MAX))],
        "run.pause" => &[("pausedAtMs", COUNT), ("timerSnapshot", Timers)],
        "run.resume" => &[("resumedAtMs", COUNT)],
        "debug.reveal_activate" => &[("disableAchievementsOnDebug", Bool)],
        "debug.reveal_deactivate" => &[("reason", OneOf(&["timer_elapsed", "resume_expired", "phase_ended"]))],
        "board.final_pair_reveal" | "board.storm_glass" | "board.still_bell" | "board.shuffle" | "board.flash_pair" | "board.undo_resolve"
        | "board.curio_greet" | "floor.advance" => &[],
        _ => return None,
    })
}

/// What a field reads as when the command leaves it out: a default, or nothing for an optional one.
fn absent(key: &str) -> Option<Option<Value>> {
    match key {
        "facts" => read_facts(&json!({})).map(Some),
        "encorePairKeys" => Some(Some(json!([]))),
        "skipMomentum" => Some(Some(json!(0))),
        "replaceRelicId" => Some(None),
        _ => None,
    }
}

/// `gameplayCommandSchema.safeParse(input)`: the command with its defaults, or None.
pub fn parse_command(input: &Value) -> Option<Map<String, Value>> {
    let given = input.as_object()?;
    let kind = given.get("type")?.as_str()?;
    let fields = fields(kind)?;
    if given.get("schemaVersion")?.as_f64()? != SCHEMA_VERSION || !text(given.get("commandId")?, 160) {
        return None;
    }
    let mut command = Map::new();
    for key in ["schemaVersion", "commandId", "type"] {
        command.insert(key.into(), given[key].clone());
    }
    for (key, rule) in fields {
        match given.get(*key) {
            Some(value) => {
                command.insert((*key).into(), rule.read(value)?);
            }
            None => {
                if let Some(default) = absent(key)? {
                    command.insert((*key).into(), default);
                }
            }
        }
    }
    given.keys().all(|key| command.contains_key(key)).then_some(command)
}
