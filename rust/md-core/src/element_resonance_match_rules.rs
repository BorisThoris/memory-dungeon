//! `element-resonance-rules.ts`, the match side: resonance after a match, the streak, the reactions two elements make
//! and their English summaries. (The pending reaction for the pop lives in `element_resonance_rules.rs` on the
//! chunk-break branch; the two fold together at merge.)

use serde_json::{json, Map, Value};

use crate::element_alchemy_rules::{is_elemental, tile_charge, AlchemyLog};
use crate::i18n_en::{js_num, plural};
use crate::state::{nni, nni_value, js_truthy, RunState, Tile};

pub const RESONANCE_SCORE_PER_STACK: f64 = 3.0;
pub const STREAK_PRIMED: f64 = 2.0;
pub const BLAZE_POTENCY_PER_GOLD: f64 = 2.0;
pub const THAW_SCORE_PER_POTENCY_SQUARED: f64 = 25.0;

/// `ElementStreak`.
#[derive(Clone, Debug, PartialEq)]
pub struct Streak {
    pub suit: String,
    pub links: f64,
}

impl Streak {
    pub fn to_value(streak: &Option<Streak>) -> Value {
        match streak {
            Some(s) => json!({ "suit": s.suit, "links": s.links }),
            None => Value::Null,
        }
    }
}

/// `runElementResonance`: `run.elementResonance ?? {}`.
pub fn run_element_resonance(run: &RunState) -> Value {
    match run.get("elementResonance") {
        Some(v) if !v.is_null() => v.clone(),
        _ => json!({}),
    }
}

/// `resonanceOf`.
pub fn resonance_of(resonance: &Value, suit: &str) -> f64 {
    nni_value(resonance.get(suit))
}

/// `resonanceTier`: tier T at T(T+1) stacks.
pub fn resonance_tier(stacks: f64) -> f64 {
    (((1.0 + 4.0 * nni(stacks)).sqrt() - 1.0) / 2.0).floor()
}

/// `runElementStreak`.
pub fn run_element_streak(run: &RunState) -> Option<Streak> {
    let s = run.get("elementStreak")?;
    let suit = s.get("suit").filter(|v| js_truthy(v))?;
    let links = nni_value(s.get("links"));
    if links > 0.0 {
        Some(Streak { suit: suit.as_str().unwrap_or("").to_string(), links })
    } else {
        None
    }
}

pub fn is_streak_primed(streak: Option<&Streak>) -> bool {
    streak.is_some_and(|s| s.links >= STREAK_PRIMED)
}

/// `ElementReactionDefinition` (English names).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ReactionDef {
    pub kind: &'static str,
    pub name: &'static str,
    pub elements: [&'static str; 2],
}

pub const ELEMENT_REACTIONS: [ReactionDef; 6] = [
    ReactionDef { kind: "steam", name: "Steam", elements: ["ember", "tide"] },
    ReactionDef { kind: "blaze", name: "Blaze", elements: ["ember", "moss"] },
    ReactionDef { kind: "melt", name: "Thaw", elements: ["ember", "bone"] },
    ReactionDef { kind: "freezeover", name: "Freeze-over", elements: ["tide", "bone"] },
    ReactionDef { kind: "flood", name: "Flood", elements: ["tide", "moss"] },
    ReactionDef { kind: "frostbloom", name: "Frostbloom", elements: ["moss", "bone"] },
];

pub fn reaction_def(kind: &str) -> Option<ReactionDef> {
    ELEMENT_REACTIONS.iter().copied().find(|d| d.kind == kind)
}

/// `elementReactionOf`.
pub fn element_reaction_of(a: &str, b: &str) -> Option<ReactionDef> {
    if a == b {
        return None;
    }
    ELEMENT_REACTIONS.iter().copied().find(|d| d.elements.contains(&a) && d.elements.contains(&b))
}

/// `reactionPotency`.
pub fn reaction_potency(streak: &Streak, resonance: &Value, storm_depth: f64) -> f64 {
    streak.links + (resonance_tier(resonance_of(resonance, &streak.suit)) / 2.0).floor() + (nni(storm_depth) / 2.0).floor()
}

/// `PendingElementReaction`.
#[derive(Clone, Debug)]
pub struct PendingReaction {
    pub definition: ReactionDef,
    pub potency: f64,
    pub spent: Streak,
}

/// `reactionFor`.
pub fn reaction_for(streak: Option<&Streak>, resonance: &Value, storm_depth: f64, suit: Option<&str>) -> Option<PendingReaction> {
    let suit = suit.filter(|s| !s.is_empty())?;
    let streak = streak?;
    if streak.suit == suit || !is_streak_primed(Some(streak)) {
        return None;
    }
    let definition = element_reaction_of(&streak.suit, suit)?;
    Some(PendingReaction { definition, potency: reaction_potency(streak, resonance, storm_depth), spent: streak.clone() })
}

/// `ResonanceTurn`.
#[derive(Clone, Debug)]
pub struct ResonanceTurn {
    pub resonance: Value,
    pub streak: Option<Streak>,
    pub score: f64,
    pub reaction: Option<PendingReaction>,
}

/// `resonanceAfterMatch`. `pairs_by_suit` is in insertion order.
pub fn resonance_after_match(
    resonance: &Value,
    streak: Option<&Streak>,
    pairs_by_suit: &[(String, f64)],
    matched_tiles: &[Tile],
    extra_per_pair: f64,
    storm_depth: f64,
) -> ResonanceTurn {
    let Some((suit, _)) = pairs_by_suit.iter().find(|(_, n)| nni(*n) > 0.0) else {
        return ResonanceTurn { resonance: resonance.clone(), streak: streak.cloned(), score: 0.0, reaction: None };
    };
    let suit = suit.clone();
    let pairs = nni(pairs_by_suit.iter().find(|(s, _)| *s == suit).map(|(_, n)| *n).unwrap_or(0.0));
    let before = resonance_of(resonance, &suit);
    let charge: f64 = matched_tiles.iter().filter(|t| is_elemental(t) && t.suit() == Some(suit.as_str())).map(tile_charge).sum();
    let gained = pairs * (1.0 + nni(extra_per_pair)) + charge;
    let mut next: Map<String, Value> = resonance.as_object().cloned().unwrap_or_default();
    next.insert(suit.clone(), json!(before + gained));
    for (other, n) in pairs_by_suit {
        if *other != suit {
            let have = nni_value(next.get(other));
            next.insert(other.clone(), json!(have + nni(*n)));
        }
    }
    let reaction = reaction_for(streak, resonance, storm_depth, Some(&suit));
    let streak_next = match streak {
        Some(s) if s.suit == suit => Streak { suit: suit.clone(), links: s.links + 1.0 },
        _ => Streak { suit: suit.clone(), links: 1.0 },
    };
    ResonanceTurn { resonance: Value::Object(next), streak: Some(streak_next), score: pairs * before * RESONANCE_SCORE_PER_STACK, reaction }
}

/// `ElementReactionOutcome`.
#[derive(Clone, Debug, Default)]
pub struct ReactionOutcome {
    pub kind: String,
    pub potency: f64,
    /// `{ tileId, effect }` in order.
    pub changes: Vec<Value>,
    pub touched_tile_ids: Vec<String>,
    pub lit_tile_ids: Vec<String>,
    pub gold: f64,
    pub score: f64,
    pub still_turns: f64,
    pub resonance_gain: f64,
}

/// `resolveElementReaction` (mutates `tiles`). `nearest` are face-down real cards around the match, nearest first.
pub fn resolve_element_reaction(
    kind: &str,
    potency: f64,
    tiles: &mut [Tile],
    dirty: &mut [bool],
    nearest: &[usize],
    mut alchemy: Option<&mut AlchemyLog>,
) -> ReactionOutcome {
    let p = nni(potency).max(1.0);
    let mut out = ReactionOutcome { kind: kind.to_string(), potency: p, ..Default::default() };
    let mut scope: Vec<usize> = Vec::new();
    for &i in nearest {
        if scope.contains(&i) {
            continue;
        }
        scope.push(i);
    }
    scope.retain(|&i| tiles.get(i).is_some_and(|t| t.state == "hidden" && is_elemental(t)));
    let clear = |tiles: &mut [Tile], dirty: &mut [bool], out: &mut ReactionOutcome, keys: &[&str], effect: &str| {
        for &index in &scope {
            let tile = &tiles[index];
            if !keys.iter().any(|k| tile.has(k)) {
                continue;
            }
            let id = tile.id.clone();
            for k in keys {
                tiles[index].rest.shift_remove(*k);
            }
            dirty[index] = true;
            out.touched_tile_ids.push(id.clone());
            out.changes.push(json!({ "tileId": id, "effect": effect }));
        }
    };
    match kind {
        "steam" => {
            clear(tiles, dirty, &mut out, &["fuse"], "doused");
            out.lit_tile_ids = scope.iter().take(p as usize).map(|&i| tiles[i].id.clone()).collect();
            let lit = out.lit_tile_ids.clone();
            out.touched_tile_ids.extend(lit.iter().cloned());
            for id in lit {
                out.changes.push(json!({ "tileId": id, "effect": "revealed" }));
            }
        }
        "blaze" => {
            clear(tiles, dirty, &mut out, &["vined", "bloom", "seeded"], "growth-cleared");
            out.gold = (p / BLAZE_POTENCY_PER_GOLD).ceil();
        }
        "melt" => {
            clear(tiles, dirty, &mut out, &["frost", "snowed", "rime"], "thawed");
            out.score = THAW_SCORE_PER_POTENCY_SQUARED * p * p;
        }
        "freezeover" => {
            clear(tiles, dirty, &mut out, &["fuse"], "doused");
            out.still_turns = p + 1.0;
        }
        "flood" => {
            for &index in &scope {
                let tile = &tiles[index];
                if tile.rest.get("seeded").and_then(Value::as_f64) != Some(1.0) {
                    continue;
                }
                let id = tile.id.clone();
                tiles[index].rest.insert("seeded".into(), json!(2));
                dirty[index] = true;
                out.touched_tile_ids.push(id.clone());
                out.changes.push(json!({ "tileId": id, "effect": "ripened" }));
            }
            out.resonance_gain = p;
        }
        "frostbloom" => {
            let picks: Vec<usize> = scope
                .iter()
                .copied()
                .filter(|&i| !alchemy.as_ref().is_some_and(|a| a.empowered.contains(&tiles[i].id)))
                .take(p as usize)
                .collect();
            for index in picks {
                let id = tiles[index].id.clone();
                let charge = tile_charge(&tiles[index]) + 1.0;
                tiles[index].rest.insert("empowered".into(), json!(charge));
                dirty[index] = true;
                if let Some(a) = alchemy.as_deref_mut() {
                    a.empowered.push(id.clone());
                }
                out.touched_tile_ids.push(id.clone());
                out.changes.push(json!({ "tileId": id, "effect": "charged" }));
            }
        }
        _ => {}
    }
    let mut seen: Vec<String> = Vec::new();
    for id in out.touched_tile_ids.drain(..) {
        if !seen.contains(&id) {
            seen.push(id);
        }
    }
    out.touched_tile_ids = seen;
    out
}

/// `elementReactionSummary` (English).
pub fn element_reaction_summary(kind: &str, potency: f64) -> String {
    let p = nni(potency).max(1.0);
    match kind {
        "steam" => format!("Douse fire · reveal up to {}", plural(p, "{0} face", "{0} faces")),
        "blaze" => format!("Burn vines, seeds and blooms · +{} gold", js_num((p / BLAZE_POTENCY_PER_GOLD).ceil())),
        "melt" => format!("Melt ice, snow and rime · +{} score", js_num(THAW_SCORE_PER_POTENCY_SQUARED * p * p)),
        "freezeover" => format!("Douse fire · calm arena for {} turns", js_num(p + 1.0)),
        "flood" => format!("Ripen seeds · +{} Water and Grove resonance", js_num(p)),
        _ => format!("Charge up to {} · charges add resonance when matched", plural(p, "{0} card", "{0} cards")),
    }
}
