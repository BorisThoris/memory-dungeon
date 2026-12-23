//! Which sound effect each moment of a run plays, as the TypeScript game's own callers do (`useAppStore.ts`,
//! `GameScreen.tsx`, `matchScorePop.ts`). A [`Moment`] is one change to the run; [`play_moment`] reads the run before
//! and after it, and the rules' events, and calls md-audio's `Sfx`.

use md_audio::cues::game_sfx::MatchPayoff;
use md_audio::cues::Sfx;
use md_core::chain_tier_rules::run_chain_tier;
use md_core::combo_heat_rules::{combo_heat_stage, HEAT_ORDER};
use md_core::common::stat;
use md_core::RunState;
use md_ui::Tool;
use serde_json::Value;

/// One change to the run: the command or action that made it, the run before it, and what the rules said happened.
pub struct Moment {
    pub kind: String,
    pub before: RunState,
    pub events: Vec<Value>,
}

/// Something the player got, waiting for its sting: they are shown one after another.
#[derive(Clone, Debug, PartialEq)]
pub struct Drop {
    pub rarity: &'static str,
}

impl Drop {
    /// How long it is on screen before the next (ms).
    pub fn hold_ms(&self) -> f64 {
        match self.rarity {
            "epic" => 2600.0,
            "rare" => 2200.0,
            "uncommon" => 1900.0,
            _ => 1700.0,
        }
    }
}

fn event<'a>(events: &'a [Value], kind: &str) -> Option<&'a Value> {
    events.iter().find(|e| e["type"] == kind)
}

fn text<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value.get(key).and_then(Value::as_str)
}

fn streak(run: &RunState) -> f64 {
    stat(run, "currentStreak")
}

pub fn play_moment(sfx: &mut Sfx, gain: f64, moment: &Moment, after: &RunState, reduce_motion: bool) {
    let (kind, before, events) = (moment.kind.as_str(), &moment.before, &moment.events[..]);
    match kind {
        "board.tile_flip" | "board.final_pair_reveal" | "flurry" | "ZoneFlip" => {
            sfx.play_flip(gain, Some(run_chain_tier(before)));
            if events.iter().any(|e| e["type"] == "board.gambit_commit.requested" || e["cue"] == "power.gambit.committed") {
                sfx.play_gambit_commit(gain);
            }
        }
        "board.turn_resolve" => {
            sfx.play_resolve(before, after, gain);
            if let Some(turn) = event(events, "board.turn_resolved") {
                if let Some(payoff) = match_payoff(before, after, turn) {
                    sfx.play_match_payoff(gain, &payoff);
                }
                if stat(after, "tries") > stat(before, "tries") && stat(after, "matchesFound") <= stat(before, "matchesFound") {
                    let (tier, beats) = miss_crescendo(before, after, turn);
                    sfx.play_mismatch_recovery_crescendo(gain, tier, beats);
                }
            }
            resolved(sfx, gain, before, after);
        }
        "board.peek" => sfx.play_peek_power(gain),
        "board.shuffle" => sfx.play_shuffle(gain, reduce_motion),
        "Hold" => sfx.play_item_effect(gain, "hold"),
        "Carve" => sfx.play_item_effect(gain, "carve"),
        "Ignite" => sfx.play_item_effect(gain, "ignite"),
        "ZoneResolve" | "Release" | "Reprise" => {
            sfx.play_item_effect(gain, if kind == "ZoneResolve" { "resolve" } else if kind == "Release" { "hold_release" } else { "reprise" });
            resolved(sfx, gain, before, after);
        }
        "board.meteor" => resolved(sfx, gain, before, after),
        _ => {}
    }
    for effect in item_effects(events) {
        sfx.play_item_effect(gain, effect);
    }
    let stage = |run: &RunState| HEAT_ORDER.iter().position(|s| *s == combo_heat_stage(streak(run))).unwrap_or(0);
    if stage(after) >= 2 && stage(after) > stage(before) {
        sfx.play_combo_stage(gain, stage(after) as f64);
    }
    if let Some(beat) = relic_beat(before, after) {
        sfx.play_relic_fire(gain, beat);
    }
}

/// `applyResolvedRun`'s sounds after the turn's own.
fn resolved(sfx: &mut Sfx, gain: f64, before: &RunState, after: &RunState) {
    if after.status == "levelComplete" && before.status != "levelComplete" {
        sfx.play_floor_clear(gain);
    }
    sfx.play_deep_game(Some(before), after, gain);
}

/// The sound of arming a tool; the others make theirs when they act.
pub fn arm_level(tool: Tool, chosen: bool) -> Option<f64> {
    match tool {
        Tool::Peek | Tool::Meteor => Some(1.0),
        Tool::Swap | Tool::Row => Some(0.9),
        Tool::Pin => Some(0.92),
        Tool::Inscribe if chosen => Some(1.0),
        _ => None,
    }
}

/// One sound for each kind of item or tool the events show at work.
fn item_effects(events: &[Value]) -> Vec<&'static str> {
    let mut kinds = Vec::new();
    for event in events {
        let kind = match text(event, "type").unwrap_or_default() {
            "board.bombed" | "board.swept" => "bomb",
            "board.inscribed" => "pin",
            "run.relic_taken" => "misers_purse",
            "realm.stilled" => "still_bell",
            "realm.weather_called" => "storm_glass",
            "board.transmuted" => "crucible",
            "board.pin_changed" if event["pinned"] == true => "pin",
            "board.region_shuffled" => "row_shuffle",
            "board.tiles_swapped" => "swap",
            "board.flash_pair_revealed" => "flash",
            "board.resolve_undone" => "undo",
            "wild_match.consumed" => "wild",
            "feedback.requested" if event["cue"] == "power.meteor.used" => "meteor",
            _ => continue,
        };
        if !kinds.contains(&kind) {
            kinds.push(kind);
        }
    }
    kinds
}

/// `relicTriggerBeat` of the loudest relic that fired.
fn relic_beat(before: &RunState, after: &RunState) -> Option<&'static str> {
    let log = |run: &RunState| run.get("relicTriggers").and_then(Value::as_array).cloned().unwrap_or_default();
    let seq = |trigger: &Value| trigger["seq"].as_f64().unwrap_or(0.0);
    let seen = log(before).iter().map(seq).fold(0.0, f64::max);
    let beat = |trigger: &Value| {
        let n = trigger["amount"].as_f64().filter(|n| n.is_finite()).unwrap_or(0.0).round().max(0.0);
        let steps = |medium: f64, big: f64| if n >= big { 2 } else { usize::from(n >= medium) };
        match text(trigger, "effect").unwrap_or_default() {
            "life" | "free_miss" | "loss" | "combo" => 2,
            "cap" => steps(0.0, 2.0),
            "reveal" | "light" => steps(2.0, 4.0),
            "time" => 1,
            "gold" => steps(10.0, 25.0),
            "score" => steps(250.0, 1000.0),
            "pop" => steps(2.0, f64::INFINITY),
            _ => 0,
        }
    };
    log(after).iter().filter(|t| seq(t) > seen).map(beat).max().map(|size| ["small", "medium", "big"][size])
}

/// `itemDropsBetween`: what the player got in one moment.
pub fn drops(moment: &Moment, after: &RunState) -> Vec<Drop> {
    let before = &moment.before;
    if before.run_seed != after.run_seed {
        return Vec::new();
    }
    let mut got: Vec<String> = Vec::new();
    if let Some(bought) = after.get("storePurchases").and_then(Value::as_object) {
        for (id, count) in bought {
            let was = before.get("storePurchases").and_then(|p| p.get(id)).and_then(Value::as_f64).unwrap_or(0.0);
            got.extend((0..(count.as_f64().unwrap_or(0.0) - was).max(0.0) as usize).map(|_| id.clone()));
        }
    }
    if let Some(kind) = event(&moment.events, "board.turn_resolved").and_then(|e| text(e, "matchedFindableKind")) {
        if matches!(kind, "score_glint" | "meteor_shard") {
            got.push(kind.to_string());
        }
    }
    let news = |key: &str| after.get(key).filter(|now| now.get("key").is_some() && now.get("key") != before.get(key).and_then(|was| was.get("key")));
    got.extend(news("lastCurioDrop").and_then(|drop| text(drop, "item")).map(str::to_string));
    if news("lastHourglassEvent").is_some_and(|e| e["kind"] == "caught") {
        got.push("hourglass_prize".into());
    }
    got.iter().map(|id| Drop { rarity: if after.has_relic(id) { "epic" } else { rarity(id) } }).collect()
}

fn rarity(id: &str) -> &'static str {
    match id {
        "crucible" | "storm_glass" | "still_bell" | "curio" => "epic",
        "meteor_shard" => "rare",
        "bomb" | "hourglass_prize" => "uncommon",
        _ if id.starts_with("focus_") => "rare",
        _ if id.starts_with("prime_") => "uncommon",
        _ => "common",
    }
}

/// The trait interactions of a turn the player is paid for.
fn paid_traits(turn: &Value) -> usize {
    const PAID: [&str; 4] = ["conduit:adjacent-score", "conduit:echo-peek", "conduit:stasis-lock", "stasis:nearby-block"];
    let tags = turn["traitInteractionTags"].as_array();
    PAID.iter().filter(|tag| tags.is_some_and(|tags| tags.iter().any(|t| t == *tag))).count()
}

/// `mismatchRecoveryCue`: how hard the miss fell, and in how many beats.
fn miss_crescendo(before: &RunState, after: &RunState, turn: &Value) -> (&'static str, f64) {
    let broken = if streak(before) > 1.0 && streak(after) < streak(before) { streak(before) } else { 0.0 };
    let traits = paid_traits(turn);
    let tier = if broken >= 3.0 {
        "break"
    } else if traits >= 2 {
        "trait-surge"
    } else if broken > 0.0 {
        "risk"
    } else {
        "recover"
    };
    (tier, (2.0 + broken).clamp(2.0, 5.0))
}

/// The score pop of a match (`matchScorePop.ts`), as far as its sound reads it.
fn match_payoff(before: &RunState, after: &RunState, turn: &Value) -> Option<MatchPayoff> {
    let matched = stat(after, "matchesFound") > stat(before, "matchesFound");
    if !matched || stat(after, "totalScore") <= stat(before, "totalScore") {
        return None;
    }
    let depth = streak(after).max(1.0);
    let pickup = usize::from(text(turn, "matchedFindableKind").is_some());
    let traits = paid_traits(turn);
    let climbed = {
        let tier = run_chain_tier(after);
        tier != run_chain_tier(before) && md_core::chain_tier_rules::higher_chain_tier(Some(tier), Some(run_chain_tier(before))) == tier
    };
    let named = |label: &str, tier: &str| Some((label.to_string(), tier.to_string()));

    let burst = match pickup + traits.min(2) + usize::from(climbed) + usize::from(depth >= 6.0) {
        0 => None,
        1 => named("Reward hit", "single"),
        2 => named("Reward burst", "stack"),
        3 => named("Combo burst", "mega"),
        _ => named("Super stack", "mega"),
    };
    let reward = pickup + traits.min(2);
    let cascade = if depth < 3.0 && usize::from(reward > 0) < 2 {
        None
    } else if depth >= 10.0 || reward >= 3 || traits >= 2 {
        Some("combo")
    } else if depth >= 6.0 || reward >= 1 {
        Some("reward")
    } else {
        Some("chain")
    };
    let cashouts = pickup + usize::from(traits > 0);
    let (label, tier) = if cashouts >= 2 {
        ("Stack cashout", "reward")
    } else if pickup > 0 {
        ("Pickup cashout", "reward")
    } else if traits >= 2 {
        ("Trait surge", "combo")
    } else if traits == 1 {
        ("Trait cashout", "reward")
    } else if depth >= 10.0 {
        ("Combo hit", "combo")
    } else if depth >= 3.0 {
        ("Chain hit", "chain")
    } else {
        ("Score hit", "score")
    };
    let value = if cashouts >= 2 { format!("{cashouts} payoffs") } else { String::new() };
    let mega = burst.as_ref().is_some_and(|b| b.1 == "mega");
    let impact = if burst.as_ref().is_some_and(|b| b.0 == "Super stack") {
        "Super stack"
    } else if cashouts >= 2 || mega {
        "Stack cashout"
    } else if cashouts > 0 {
        label
    } else if depth >= 10.0 {
        "Combo hold"
    } else if depth >= 3.0 {
        "Prime chain"
    } else {
        "Score pop"
    };
    // The chips under the score, at most five with it; those of one kind share a lane.
    let mut chips: Vec<usize> = Vec::new();
    if cashouts < 3 {
        chips.extend([depth >= 3.0, cascade.is_some(), depth >= 6.0].iter().filter(|on| **on).map(|_| 0));
    }
    chips.extend(std::iter::repeat(1).take(pickup));
    chips.extend(std::iter::repeat(2).take(usize::from(traits > 0)));
    chips.truncate(4);
    let lanes = (0..3).map(|lane| chips.iter().filter(|c| **c == lane).count() as f64).filter(|n| *n > 0.0).collect();
    Some(MatchPayoff {
        cascade_tier: cascade.map(str::to_string),
        impact_label: Some(impact.to_string()),
        lanes,
        summary: Some((label.to_string(), tier.to_string(), value)),
        burst,
    })
}
