//! The gameplay journals' boundary: `gameplayCommandSchema` and `gameplayEventSchema` (`gameplay-core-contracts.ts`),
//! which `normalizeGameplayJournalSnapshot` (`gameplay-journal.ts`) parses every entry of a saved run summary with.
//!
//! A small interpreter for the zod (v4) features those schemas use, with zod's semantics: strict objects (an unknown
//! key fails the entry), output keys in the schema's order, `.default()` filling an absent key only (never a `null`),
//! `.optional()` leaving an absent key absent, `.int()` meaning a safe integer, string lengths in UTF-16 units, exact
//! tuple lengths, and discriminated unions picked by their tag.

use std::sync::OnceLock;

use serde_json::{json, Map, Value};

use crate::catalog::{MEMORIZE_SKIP_MOMENTUM_MAX, RUN_INVENTORY_ITEM_IDS};
use crate::js::is_safe_integer;

pub enum S {
    Str { min: usize, max: usize },
    Int { min: Option<f64>, max: Option<f64> },
    Bool,
    Enum(&'static [&'static str]),
    LitStr(&'static str),
    LitNum(f64),
    Array { item: Box<S>, min: Option<usize>, max: Option<usize> },
    Tuple(Vec<S>),
    Nullable(Box<S>),
    Optional(Box<S>),
    Default(Box<S>, Value),
    Object(Vec<(&'static str, S)>),
    Union { key: &'static str, options: Vec<S> },
}

/// Parses `value` (`None` = absent) against `schema`: `Err` when zod would fail, `Ok(None)` for an absent optional.
pub fn parse(schema: &S, value: Option<&Value>) -> Result<Option<Value>, ()> {
    match schema {
        S::Default(inner, default) => match value {
            None => Ok(Some(default.clone())),
            Some(_) => parse(inner, value),
        },
        S::Optional(inner) => match value {
            None => Ok(None),
            Some(_) => parse(inner, value),
        },
        S::Nullable(inner) => match value {
            Some(Value::Null) => Ok(Some(Value::Null)),
            _ => parse(inner, value),
        },
        _ => {
            let v = value.ok_or(())?;
            parse_present(schema, v).map(Some)
        }
    }
}

fn parse_present(schema: &S, v: &Value) -> Result<Value, ()> {
    match schema {
        S::Str { min, max } => {
            let s = v.as_str().ok_or(())?;
            // zod 4 measures a string in code points, not in UTF-16 units as `length` does.
            let len = s.chars().count();
            if len < *min || len > *max {
                return Err(());
            }
            Ok(v.clone())
        }
        S::Int { min, max } => {
            let n = v.as_f64().filter(|n| n.is_finite()).ok_or(())?;
            if !is_safe_integer(n) || min.is_some_and(|m| n < m) || max.is_some_and(|m| n > m) {
                return Err(());
            }
            Ok(v.clone())
        }
        S::Bool => v.as_bool().map(|_| v.clone()).ok_or(()),
        S::Enum(allowed) => match v.as_str() {
            Some(s) if allowed.contains(&s) => Ok(v.clone()),
            _ => Err(()),
        },
        S::LitStr(lit) => if v.as_str() == Some(lit) { Ok(v.clone()) } else { Err(()) },
        S::LitNum(lit) => if v.as_f64() == Some(*lit) { Ok(v.clone()) } else { Err(()) },
        S::Array { item, min, max } => {
            let items = v.as_array().ok_or(())?;
            let mut out = Vec::with_capacity(items.len());
            for entry in items {
                out.push(parse(item, Some(entry))?.unwrap_or(Value::Null));
            }
            if min.is_some_and(|m| items.len() < m) || max.is_some_and(|m| items.len() > m) {
                return Err(());
            }
            Ok(Value::Array(out))
        }
        S::Tuple(slots) => {
            let items = v.as_array().ok_or(())?;
            if items.len() != slots.len() {
                return Err(());
            }
            let mut out = Vec::with_capacity(items.len());
            for (slot, entry) in slots.iter().zip(items) {
                out.push(parse(slot, Some(entry))?.unwrap_or(Value::Null));
            }
            Ok(Value::Array(out))
        }
        S::Object(shape) => {
            let input = v.as_object().ok_or(())?;
            if input.keys().any(|key| !shape.iter().any(|(k, _)| k == key)) {
                return Err(());
            }
            let mut out = Map::new();
            for (key, field) in shape {
                if let Some(value) = parse(field, input.get(*key))? {
                    out.insert((*key).to_string(), value);
                }
            }
            Ok(Value::Object(out))
        }
        S::Union { key, options } => {
            let input = v.as_object().ok_or(())?;
            let tag = input.get(*key).and_then(Value::as_str).ok_or(())?;
            for option in options {
                if let S::Object(shape) = option {
                    if shape.iter().any(|(k, s)| k == key && matches!(s, S::LitStr(lit) if *lit == tag)) {
                        return parse_present(option, v);
                    }
                }
            }
            Err(())
        }
        S::Default(..) | S::Optional(_) | S::Nullable(_) => parse(schema, Some(v)).map(|o| o.unwrap_or(Value::Null)),
    }
}

// Builders, named after the zod chains they stand for.
fn st(min: usize, max: usize) -> S {
    S::Str { min, max }
}
fn int() -> S {
    S::Int { min: None, max: None }
}
fn nn() -> S {
    S::Int { min: Some(0.0), max: None }
}
fn pos() -> S {
    S::Int { min: Some(1.0), max: None }
}
fn arr(item: S) -> S {
    S::Array { item: Box::new(item), min: None, max: None }
}
fn arr_max(item: S, max: usize) -> S {
    S::Array { item: Box::new(item), min: None, max: Some(max) }
}
fn nullable(inner: S) -> S {
    S::Nullable(Box::new(inner))
}
fn optional(inner: S) -> S {
    S::Optional(Box::new(inner))
}
fn default(inner: S, value: Value) -> S {
    S::Default(Box::new(inner), value)
}
fn obj(shape: Vec<(&'static str, S)>) -> S {
    S::Object(shape)
}

const TRAITS: &[&str] = &["echo", "heavy", "conduit", "stasis"];
const FINDABLES: &[&str] = &["score_glint", "meteor_shard", "curio"];
const STATUSES: &[&str] = &["memorize", "playing", "resolving", "paused", "levelComplete", "gameOver"];
const CHAIN_TIERS: &[&str] = &["none", "clean", "sharp", "fever"];
const SUITS: &[&str] = &["ember", "tide", "moss", "bone"];
const REVEAL_REASONS: &[&str] = &["timer_elapsed", "resume_expired", "phase_ended"];

fn tile_id() -> S {
    st(1, 160)
}

fn command(kind: &'static str, fields: Vec<(&'static str, S)>) -> S {
    let mut shape = vec![("schemaVersion", S::LitNum(1.0)), ("commandId", st(1, 160)), ("type", S::LitStr(kind))];
    shape.extend(fields);
    obj(shape)
}

fn event(kind: &'static str, fields: Vec<(&'static str, S)>) -> S {
    let mut shape = vec![
        ("schemaVersion", S::LitNum(1.0)),
        ("eventId", st(1, 220)),
        ("commandId", st(1, 160)),
        ("sequence", nn()),
        ("source", obj(vec![("kind", S::Enum(&["findable", "power", "trait", "system"])), ("id", st(1, 120))])),
        ("type", S::LitStr(kind)),
    ];
    shape.extend(fields);
    obj(shape)
}

fn pause_timer_snapshot() -> S {
    obj(vec![
        ("memorizeRemainingMs", nullable(nn())),
        ("resolveRemainingMs", nullable(nn())),
        ("debugRevealRemainingMs", nullable(nn())),
    ])
}

fn facts() -> S {
    obj(vec![
        ("matchedTraits", default(arr(S::Enum(TRAITS)), json!([]))),
        ("adjacentTraits", default(arr(S::Enum(TRAITS)), json!([]))),
        ("matchedFindables", default(arr(S::Enum(FINDABLES)), json!([]))),
        ("featuredObjectiveCompleted", default(S::Bool, json!(false))),
    ])
}

fn announcement() -> S {
    let nn0 = || default(nn(), json!(0));
    obj(vec![
        ("anchorTileIds", arr_max(tile_id(), 3)),
        ("level", nn()),
        ("currentStreakBefore", nn()),
        ("currentStreakAfter", nn()),
        ("findablesClaimedBefore", nn()),
        ("findablesClaimedAfter", nn()),
        ("chunkBreaksBefore", nn0()),
        ("chunkBreaksAfter", nn0()),
        ("chunkPairsBrokenBefore", nn0()),
        ("chunkPairsBrokenAfter", nn0()),
        ("chainAfter", nn0()),
        ("chainTierAfter", default(S::Enum(CHAIN_TIERS), json!("none"))),
        ("chainTierBefore", default(S::Enum(CHAIN_TIERS), json!("none"))),
        ("chunkPartnerSpanMax", nn0()),
        ("chunkBridgedPairs", nn0()),
        ("chunkSuitCleared", default(S::Bool, json!(false))),
        ("chunkDroppedPairs", nn0()),
        ("chunkRippleWaves", nn0()),
        ("magpieTheftsBefore", nn0()),
        ("magpieTheftsAfter", nn0()),
        ("restlessDriftsBefore", nn0()),
        ("restlessDriftsAfter", nn0()),
        ("skittishFlinchesBefore", nn0()),
        ("skittishFlinchesAfter", nn0()),
        ("lanternLitCount", nn0()),
        ("lookingGlassTurned", default(nullable(S::Enum(&["left_right", "top_bottom"])), Value::Null)),
        ("anchorClaimsBefore", nn0()),
        ("anchorClaimsAfter", nn0()),
        ("anchorMoved", default(S::Bool, json!(false))),
        ("findablesTotalBefore", nn()),
        ("findablesTotalAfter", nn()),
        ("matchedTraitKinds", default(arr(st(1, 40)), json!([]))),
        ("shuffleChargesBefore", nn0()),
        ("shuffleChargesAfter", nn0()),
        ("regionShuffleChargesBefore", nn0()),
        ("regionShuffleChargesAfter", nn0()),
        ("stickyBlockIndexBefore", default(nullable(int()), Value::Null)),
        ("stickyBlockIndexAfter", default(nullable(int()), Value::Null)),
        ("matchedPairsBefore", nn0()),
        ("matchedPairsAfter", nn0()),
        ("pairTotal", nn0()),
        ("mismatchesBefore", nn0()),
        ("mismatchesAfter", nn0()),
    ])
}

/// `gameplayCommandSchema`.
pub fn command_schema() -> &'static S {
    static SCHEMA: OnceLock<S> = OnceLock::new();
    SCHEMA.get_or_init(|| S::Union {
        key: "type",
        options: vec![
            command("board.reflow", vec![("columns", pos())]),
            command("board.final_pair_reveal", vec![]),
            command(
                "effects.apply",
                vec![
                    ("definitionId", st(1, 120)),
                    ("definitionVersion", pos()),
                    (
                        "facts",
                        default(
                            facts(),
                            json!({"matchedTraits": [], "adjacentTraits": [], "matchedFindables": [], "featuredObjectiveCompleted": false}),
                        ),
                    ),
                ],
            ),
            command("board.peek", vec![("targetTileId", tile_id())]),
            command("board.pin_toggle", vec![("targetTileId", tile_id())]),
            command("board.bomb", vec![("targetTileId", tile_id())]),
            command("board.meteor", vec![("targetTileId", tile_id())]),
            command("board.sweep", vec![("trait", S::Enum(TRAITS))]),
            command("board.inscribe", vec![("targetTileId", tile_id()), ("trait", S::Enum(TRAITS))]),
            command("board.crucible", vec![("targetTileId", tile_id())]),
            command("board.storm_glass", vec![]),
            command("board.still_bell", vec![]),
            command(
                "run.take_relic",
                vec![
                    ("relicId", S::LitStr("misers_purse")),
                    ("replaceRelicId", optional(S::Enum(&["deep_pockets", "gilded_chain", "long_look", "tallow_candle"]))),
                ],
            ),
            command("board.gambit_commit", vec![("targetTileId", tile_id())]),
            command("board.shuffle", vec![]),
            command("board.region_shuffle", vec![("rowIndex", nn())]),
            command("board.tile_swap", vec![("firstTileId", tile_id()), ("secondTileId", tile_id())]),
            command("board.flash_pair", vec![]),
            command("board.undo_resolve", vec![]),
            command("board.curio_greet", vec![]),
            command("floor.advance", vec![]),
            command("board.turn_resolve", vec![("encorePairKeys", default(arr_max(st(1, 160), 80), json!([])))]),
            command("wild_match.consume", vec![("wildTileId", tile_id()), ("pairedTileId", tile_id())]),
            command("board.tile_flip", vec![("targetTileId", tile_id())]),
            command(
                "phase.memorize_complete",
                vec![("skipMomentum", default(S::Int { min: Some(0.0), max: Some(MEMORIZE_SKIP_MOMENTUM_MAX) }, json!(0)))],
            ),
            command("run.pause", vec![("pausedAtMs", nn()), ("timerSnapshot", pause_timer_snapshot())]),
            command("run.resume", vec![("resumedAtMs", nn())]),
            command("debug.reveal_activate", vec![("disableAchievementsOnDebug", S::Bool)]),
            command("debug.reveal_deactivate", vec![("reason", S::Enum(REVEAL_REASONS))]),
        ],
    })
}

/// `gameplayEventSchema`.
pub fn event_schema() -> &'static S {
    static SCHEMA: OnceLock<S> = OnceLock::new();
    SCHEMA.get_or_init(|| {
        let ids = |max: usize| arr_max(tile_id(), max);
        S::Union {
            key: "type",
            options: vec![
                event("board.reflowed", vec![("columns", pos()), ("rows", pos())]),
                event(
                    "inventory.changed",
                    vec![
                        ("itemId", S::Enum(RUN_INVENTORY_ITEM_IDS)),
                        ("operation", S::Enum(&["grant", "consume"])),
                        ("requested", pos()),
                        ("applied", int()),
                        ("before", nn()),
                        ("after", nn()),
                    ],
                ),
                event(
                    "score.changed",
                    vec![
                        ("reason", S::Enum(&["inventory_overflow", "content_reward", "trait_reward"])),
                        ("amount", pos()),
                        ("totalBefore", nn()),
                        ("totalAfter", nn()),
                        ("currentLevelBefore", nn()),
                        ("currentLevelAfter", nn()),
                    ],
                ),
                event("score.requested", vec![("reason", S::LitStr("findable_match")), ("amount", pos())]),
                event(
                    "board.pin_changed",
                    vec![
                        ("targetTileId", tile_id()),
                        ("pinned", S::Bool),
                        ("pinnedCountBefore", nn()),
                        ("pinnedCountAfter", nn()),
                        ("pinCapacity", nn()),
                    ],
                ),
                event(
                    "board.gambit_commit.requested",
                    vec![("targetTileId", tile_id()), ("committedTileIds", S::Tuple(vec![tile_id(), tile_id(), tile_id()]))],
                ),
                event(
                    "board.shuffled",
                    vec![("affectedTileIds", arr(tile_id())), ("shuffleNonceBefore", nn()), ("shuffleNonceAfter", nn())],
                ),
                event(
                    "board.region_shuffled",
                    vec![
                        ("rowIndex", nn()),
                        ("affectedTileIds", arr(tile_id())),
                        ("shuffleNonceBefore", nn()),
                        ("shuffleNonceAfter", nn()),
                    ],
                ),
                event(
                    "board.tiles_swapped",
                    vec![
                        ("firstTileId", tile_id()),
                        ("secondTileId", tile_id()),
                        ("shuffleNonceBefore", nn()),
                        ("shuffleNonceAfter", nn()),
                    ],
                ),
                event(
                    "board.curio_greeted",
                    vec![
                        ("curioId", st(1, 64)),
                        ("peekChargesBefore", nn()),
                        ("peekChargesAfter", nn()),
                        ("undoUsesBefore", nn()),
                        ("undoUsesAfter", nn()),
                    ],
                ),
                event(
                    "board.flash_pair_revealed",
                    vec![
                        ("revealedTileIds", S::Tuple(vec![tile_id(), tile_id()])),
                        ("flashChargesBefore", nn()),
                        ("flashChargesAfter", nn()),
                        ("shuffleNonceBefore", nn()),
                        ("shuffleNonceAfter", nn()),
                    ],
                ),
                event(
                    "board.resolve_undone",
                    vec![
                        ("restoredTileIds", arr(tile_id())),
                        ("undoUsesBefore", nn()),
                        ("undoUsesAfter", nn()),
                        ("recallFocusBefore", nn()),
                        ("recallFocusAfter", nn()),
                    ],
                ),
                event(
                    "floor.advanced",
                    vec![
                        ("fromFloor", nn()),
                        ("toFloor", pos()),
                        ("outcome", S::Enum(&["memorize", "game_over"])),
                        ("nextFloorTag", nullable(S::Enum(&["normal", "breather", "boss"]))),
                        ("nextFloorArchetypeId", nullable(st(1, 120))),
                        ("nextFeaturedObjectiveId", nullable(st(1, 120))),
                        ("boardPairCount", nn()),
                        ("boardTileCount", nn()),
                        ("memorizeRemainingMs", nullable(nn())),
                    ],
                ),
                event(
                    "board.turn_resolved",
                    vec![
                        ("outcome", S::Enum(&["match", "mismatch", "gambit_match", "gambit_mismatch"])),
                        ("flippedTileIds", S::Array { item: Box::new(tile_id()), min: Some(2), max: Some(3) }),
                        ("matchedPairKey", nullable(st(1, 160))),
                        ("boardComplete", S::Bool),
                        ("statusBefore", S::Enum(STATUSES)),
                        ("statusAfter", S::Enum(STATUSES)),
                        ("totalScoreBefore", nn()),
                        ("totalScoreAfter", nn()),
                        ("triesBefore", nn()),
                        ("triesAfter", nn()),
                        ("matchesBefore", nn()),
                        ("matchesAfter", nn()),
                        ("currentStreakAfter", default(nn(), json!(0))),
                        ("comboMultiplierAfter", default(pos(), json!(1))),
                        ("comboGoldPaid", default(nn(), json!(0))),
                        ("findablesClaimedBefore", default(nn(), json!(0))),
                        ("findablesClaimedAfter", default(nn(), json!(0))),
                        ("findablesTotalBefore", default(nn(), json!(0))),
                        ("findablesTotalAfter", default(nn(), json!(0))),
                        ("announcement", announcement()),
                        ("matchedFindableKind", default(nullable(S::Enum(FINDABLES)), Value::Null)),
                        ("floaterTileIds", default(ids(3), json!([]))),
                        ("traitInteractionTags", default(arr(st(1, 120)), json!([]))),
                    ],
                ),
                event(
                    "wild_match.consumed",
                    vec![("wildTileId", tile_id()), ("pairedTileId", tile_id()), ("tokensBefore", pos()), ("tokensAfter", nn())],
                ),
                event("run.relic_taken", vec![("relicId", S::LitStr("misers_purse")), ("missesBefore", nn()), ("missesAfter", nn())]),
                event(
                    "realm.stilled",
                    vec![
                        ("realmId", st(1, 40)),
                        ("freedTileIds", ids(4096)),
                        ("answerKind", nullable(st(1, 40))),
                        ("answerTileIds", ids(4096)),
                        ("stillBellChargesBefore", nn()),
                        ("stillBellChargesAfter", nn()),
                    ],
                ),
                event(
                    "realm.weather_called",
                    vec![
                        ("realmId", st(1, 40)),
                        ("weatherKind", st(1, 40)),
                        ("touchedTileIds", ids(4096)),
                        ("litTileIds", ids(4096)),
                        ("stormGlassChargesBefore", nn()),
                        ("stormGlassChargesAfter", nn()),
                    ],
                ),
                event(
                    "board.transmuted",
                    vec![
                        ("targetTileId", tile_id()),
                        ("meltedTileIds", ids(2)),
                        ("recastTileIds", ids(4096)),
                        ("fromSuit", nullable(S::Enum(SUITS))),
                        ("toSuit", nullable(S::Enum(SUITS))),
                        ("crucibleChargesBefore", nn()),
                        ("crucibleChargesAfter", nn()),
                    ],
                ),
                event(
                    "board.bombed",
                    vec![("targetTileId", tile_id()), ("pairKey", st(1, 160)), ("bombChargesBefore", nn()), ("bombChargesAfter", nn())],
                ),
                event(
                    "board.swept",
                    vec![
                        ("trait", S::Enum(TRAITS)),
                        ("pairKey", st(1, 160)),
                        ("tileIds", ids(4)),
                        ("sweepChargesBefore", nn()),
                        ("sweepChargesAfter", nn()),
                    ],
                ),
                event(
                    "board.inscribed",
                    vec![
                        ("targetTileId", tile_id()),
                        ("pairKey", st(1, 160)),
                        ("trait", S::Enum(TRAITS)),
                        ("inscribeChargesBefore", nn()),
                        ("inscribeChargesAfter", nn()),
                    ],
                ),
                event(
                    "board.peeked",
                    vec![
                        ("targetTileId", tile_id()),
                        ("peekChargesBefore", nn()),
                        ("peekChargesAfter", nn()),
                        ("recallFocusBefore", nn()),
                        ("recallFocusAfter", nn()),
                    ],
                ),
                event(
                    "feedback.requested",
                    vec![("cue", st(1, 120)), ("message", st(1, 500)), ("tone", S::Enum(&["reward", "information", "warning"]))],
                ),
                event("effect.skipped", vec![("effectKind", st(1, 120)), ("reason", st(1, 240))]),
                event("command.rejected", vec![("reason", st(1, 500))]),
                event(
                    "board.tile_flipped",
                    vec![
                        ("tileId", tile_id()),
                        ("outcome", S::LitStr("flipped")),
                        ("flippedCountAfter", nn()),
                        ("statusAfter", S::Enum(STATUSES)),
                    ],
                ),
                event("phase.memorize_completed", vec![("statusAfter", S::Enum(STATUSES))]),
                event("run.paused", vec![("statusBefore", S::Enum(STATUSES)), ("timerSnapshot", pause_timer_snapshot())]),
                event(
                    "run.resumed",
                    vec![("statusAfter", S::Enum(STATUSES)), ("outcome", default(S::Enum(&["resumed", "game_over"]), json!("resumed")))],
                ),
                event("debug.reveal_activated", vec![("outcome", S::Enum(&["activated"])), ("disableAchievementsOnDebug", S::Bool)]),
                event("debug.reveal_deactivated", vec![("reason", S::Enum(REVEAL_REASONS))]),
            ],
        }
    })
}

/// `GAMEPLAY_COMMAND_JOURNAL_LIMIT`, `GAMEPLAY_EVENT_JOURNAL_LIMIT` (`gameplay-journal.ts`).
pub const COMMAND_JOURNAL_LIMIT: usize = 64;
pub const EVENT_JOURNAL_LIMIT: usize = 256;

/// `boundedUniqueBy`: the newest `limit` entries, a later entry with an id replacing (and moving past) an earlier one.
fn bounded_unique_by(items: Vec<Value>, limit: usize, id_key: &str) -> Vec<Value> {
    let mut by_id: indexmap::IndexMap<String, Value> = indexmap::IndexMap::new();
    for item in items {
        let key = item.get(id_key).and_then(Value::as_str).unwrap_or_default().to_string();
        by_id.shift_remove(&key);
        by_id.insert(key, item);
    }
    let values: Vec<Value> = by_id.into_values().collect();
    let start = values.len().saturating_sub(limit);
    values[start..].to_vec()
}

fn parse_all(schema: &S, value: Option<&Value>) -> Vec<Value> {
    crate::js::array(value).iter().filter_map(|entry| parse(schema, Some(entry)).ok().flatten()).collect()
}

/// `normalizeGameplayJournalSnapshot`: `(commands, events)`.
pub fn normalize_journal_snapshot(commands: Option<&Value>, events: Option<&Value>) -> (Vec<Value>, Vec<Value>) {
    (
        bounded_unique_by(parse_all(command_schema(), commands), COMMAND_JOURNAL_LIMIT, "commandId"),
        bounded_unique_by(parse_all(event_schema(), events), EVENT_JOURNAL_LIMIT, "eventId"),
    )
}
