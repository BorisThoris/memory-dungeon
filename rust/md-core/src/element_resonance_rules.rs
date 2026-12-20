//! `element-resonance-rules.ts`, the part the pop reads: the reaction a match would set off, and the pop it bursts.
//! (Resonance after a match, the cast and the reactions' effects are the element cast's to port; extend this module.)
//!
//! Entry points: `resonance_tier(stacks: f64) -> f64` [`resonanceTier`],
//! `element_reaction_of(a: &str, b: &str) -> Option<&'static ElementReactionDefinition>` [`elementReactionOf`],
//! `pending_element_reaction(run: &RunState, suit: Option<&str>) -> Option<PendingElementReaction>`
//! [`pendingElementReaction`], `element_pop_spec(run: &RunState, suit: Option<&str>) -> PopSpec` [`elementPopSpec`].

use serde_json::Value;

use crate::state::{nni, nni_value, RunState};

pub const STREAK_PRIMED: f64 = 2.0;
pub const REACTION_POP_PAIRS_PER_POTENCY: f64 = 1.0;

pub struct ElementReactionDefinition {
    pub kind: &'static str,
    /// The two elements that make it, in the suit order.
    pub elements: [&'static str; 2],
}

/// `ELEMENT_REACTIONS`, in key order (the order `elementReactionOf` searches).
pub const ELEMENT_REACTIONS: [ElementReactionDefinition; 6] = [
    ElementReactionDefinition { kind: "steam", elements: ["ember", "tide"] },
    ElementReactionDefinition { kind: "blaze", elements: ["ember", "moss"] },
    ElementReactionDefinition { kind: "melt", elements: ["ember", "bone"] },
    ElementReactionDefinition { kind: "freezeover", elements: ["tide", "bone"] },
    ElementReactionDefinition { kind: "flood", elements: ["tide", "moss"] },
    ElementReactionDefinition { kind: "frostbloom", elements: ["moss", "bone"] },
];

#[derive(Clone, Debug, PartialEq)]
pub struct ElementStreak {
    pub suit: String,
    pub links: f64,
}

pub struct PendingElementReaction {
    pub definition: &'static ElementReactionDefinition,
    pub potency: f64,
    pub spent: ElementStreak,
}

/// `elementPopSpec`'s three answers: no realm (`undefined`, the contact pop), a realm and no reaction (`null`,
/// nothing pops), or the reaction's burst.
#[derive(Clone, Debug, PartialEq)]
pub enum PopSpec {
    NoRealm,
    Nothing,
    Burst { suits: Vec<String>, pairs_per_suit: f64 },
}

/// `resonanceTier`: tier T at T(T+1) stacks.
pub fn resonance_tier(stacks: f64) -> f64 {
    (((1.0 + 4.0 * nni(stacks)).sqrt() - 1.0) / 2.0).floor()
}

/// `resonanceOf`.
pub fn resonance_of(resonance: Option<&Value>, suit: &str) -> f64 {
    nni_value(resonance.and_then(|r| r.get(suit)))
}

/// `runElementStreak`.
pub fn run_element_streak(run: &RunState) -> Option<ElementStreak> {
    let streak = run.get("elementStreak")?;
    let suit = streak.get("suit").and_then(Value::as_str).filter(|s| !s.is_empty())?;
    let links = nni_value(streak.get("links"));
    (links > 0.0).then(|| ElementStreak { suit: suit.to_string(), links })
}

/// `elementReactionOf`.
pub fn element_reaction_of(a: &str, b: &str) -> Option<&'static ElementReactionDefinition> {
    if a == b {
        return None;
    }
    ELEMENT_REACTIONS.iter().find(|r| r.elements.contains(&a) && r.elements.contains(&b))
}

/// `pendingElementReaction` (through `reactionFor` and `reactionPotency`).
pub fn pending_element_reaction(run: &RunState, suit: Option<&str>) -> Option<PendingElementReaction> {
    let suit = suit.filter(|s| !s.is_empty())?;
    let streak = run_element_streak(run)?;
    if streak.suit == suit || streak.links < STREAK_PRIMED {
        return None;
    }
    let definition = element_reaction_of(&streak.suit, suit)?;
    let resonance = run.get("elementResonance");
    let storm = nni_value(run.get("realmAttunement").and_then(|a| a.get("storm")));
    let potency = streak.links + (resonance_tier(resonance_of(resonance, &streak.suit)) / 2.0).floor() + (storm / 2.0).floor();
    Some(PendingElementReaction { definition, potency, spent: streak })
}

/// `elementPopSpec`.
pub fn element_pop_spec(run: &RunState, suit: Option<&str>) -> PopSpec {
    if run.get("realmId").is_none_or(Value::is_null) {
        return PopSpec::NoRealm;
    }
    match pending_element_reaction(run, suit) {
        Some(p) => PopSpec::Burst {
            suits: p.definition.elements.iter().map(|s| s.to_string()).collect(),
            pairs_per_suit: p.potency * REACTION_POP_PAIRS_PER_POTENCY,
        },
        None => PopSpec::Nothing,
    }
}
