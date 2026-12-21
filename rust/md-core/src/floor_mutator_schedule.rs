//! `floor-mutator-schedule.ts`: the Descent's floors (archetype, featured goal, mutators, tag) and its acts.

use crate::descent_length_rules::descent_floor_for;
use crate::jsmath::{self, num_to_string};
use crate::rng::{hash_string_to_seed, mulberry};
use crate::run_signature_rules::signature_cycle_position;
use crate::state::nni;

pub const FLOOR_SCHEDULE_RULES_VERSION: f64 = 7.0;
pub const ENDLESS_CYCLE_FLOOR_COUNT: f64 = 12.0;
pub const DESCENT_FLOOR_COUNT: f64 = 60.0;
pub const ENDLESS_ACT_MIN_FLOORS: f64 = 4.0;
pub const WILD_SCHEDULE_RULES_VERSION: f64 = 65.0;
const KEEPER_RULES_FROM: f64 = 81.0;
const CARTOGRAPHER_RULES_FROM: f64 = 82.0;
const BOSS_ROTATION_CYCLE_POSITION: usize = 9;
const SPIRAL_FLOORS: [f64; 2] = [44.0, 56.0];
pub const CHAOS_MUTATORS: [&str; 3] = ["sticky_fingers", "short_memorize", "findables_floor"];

#[derive(Clone, Debug, PartialEq)]
pub struct FloorScheduleEntry {
    pub mutators: Vec<String>,
    pub floor_tag: String,
    pub floor_archetype_id: Option<String>,
    pub featured_objective_id: Option<String>,
    pub cycle_floor: Option<f64>,
}

fn entry(cycle_floor: f64, archetype: &str, featured: &str, mutators: &[&str], tag: &str) -> FloorScheduleEntry {
    FloorScheduleEntry {
        mutators: mutators.iter().map(|m| m.to_string()).collect(),
        floor_tag: tag.into(),
        floor_archetype_id: Some(archetype.into()),
        featured_objective_id: Some(featured.into()),
        cycle_floor: Some(cycle_floor),
    }
}

pub fn empty_entry() -> FloorScheduleEntry {
    FloorScheduleEntry { mutators: vec![], floor_tag: "normal".into(), floor_archetype_id: None, featured_objective_id: None, cycle_floor: None }
}

fn endless_floor_cycle() -> Vec<FloorScheduleEntry> {
    vec![
        entry(1.0, "survey_hall", "flip_par", &["wide_recall"], "normal"),
        entry(2.0, "speed_trial", "flip_par", &["short_memorize"], "normal"),
        entry(3.0, "treasure_gallery", "scholar_style", &["findables_floor"], "breather"),
        entry(4.0, "shadow_read", "cursed_last", &["silhouette_twist"], "normal"),
        entry(5.0, "anchor_chain", "cursed_last", &["n_back_anchor"], "normal"),
        entry(6.0, "breather", "scholar_style", &["magpie_thief"], "breather"),
        entry(7.0, "trap_hall", "scholar_style", &["sticky_fingers"], "boss"),
        entry(8.0, "restless_hall", "flip_par", &["restless_floor"], "normal"),
        entry(9.0, "rush_recall", "flip_par", &["short_memorize", "wide_recall"], "boss"),
        entry(10.0, "lantern_hall", "flip_par", &["lantern_light"], "breather"),
        entry(11.0, "skittish_hall", "scholar_style", &["skittish_cards"], "normal"),
        entry(12.0, "spotlight_hunt", "cursed_last", &["shifting_spotlight"], "normal"),
    ]
}

fn position_nine_rotation() -> Vec<FloorScheduleEntry> {
    vec![
        entry(9.0, "mirror_hall", "flip_par", &["looking_glass"], "boss"),
        entry(9.0, "rush_recall", "flip_par", &["short_memorize", "wide_recall"], "boss"),
        entry(9.0, "treasure_gallery", "scholar_style", &["findables_floor"], "boss"),
    ]
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DescentAct {
    pub id: &'static str,
    pub first_floor: f64,
    pub last_floor: f64,
    pub boss_floor: Option<f64>,
}

pub const DESCENT_ACTS: [DescentAct; 4] = [
    DescentAct { id: "gate", first_floor: 1.0, last_floor: 12.0, boss_floor: None },
    DescentAct { id: "living_dungeon", first_floor: 13.0, last_floor: 24.0, boss_floor: Some(24.0) },
    DescentAct { id: "deep", first_floor: 25.0, last_floor: 40.0, boss_floor: Some(40.0) },
    DescentAct { id: "abyss", first_floor: 41.0, last_floor: 60.0, boss_floor: Some(60.0) },
];

fn act_boss(id: &str) -> Option<FloorScheduleEntry> {
    match id {
        "living_dungeon" => Some(entry(12.0, "spotlight_hunt", "cursed_last", &["shifting_spotlight", "restless_floor"], "boss")),
        "deep" => Some(entry(4.0, "mirror_hall", "flip_par", &["looking_glass", "skittish_cards"], "boss")),
        "abyss" => Some(entry(12.0, "warden_hall", "scholar_style", &[], "boss")),
        _ => None,
    }
}

fn act_length(act: &DescentAct) -> f64 {
    act.last_floor - act.first_floor + 1.0
}

pub fn endless_act_length(act: &DescentAct, cycle: f64) -> f64 {
    ENDLESS_ACT_MIN_FLOORS.max(jsmath::round(act_length(act) / jsmath::pow(2.0, cycle.floor().max(1.0))))
}

/// `endlessPlaceForLevel(level)?.cycle`.
pub fn endless_cycle(level: f64) -> Option<f64> {
    let floor = if level.is_finite() { level } else { 1.0 }.floor();
    if floor <= DESCENT_FLOOR_COUNT {
        return None;
    }
    let mut start = DESCENT_FLOOR_COUNT + 1.0;
    let mut cycle = 1.0;
    loop {
        for act in &DESCENT_ACTS {
            start += endless_act_length(act, cycle);
            if floor < start {
                return Some(cycle);
            }
        }
        cycle += 1.0;
    }
}

/// `endlessPlaceForLevel(level)?.descentFloor`.
pub fn endless_descent_floor(level: f64) -> Option<f64> {
    let floor = if level.is_finite() { level } else { 1.0 }.floor();
    if floor <= DESCENT_FLOOR_COUNT {
        return None;
    }
    let mut start = DESCENT_FLOOR_COUNT + 1.0;
    let mut cycle = 1.0;
    loop {
        for act in &DESCENT_ACTS {
            let length = endless_act_length(act, cycle);
            if floor < start + length {
                let position = floor - start;
                let span = act_length(act) - 1.0;
                return Some(
                    act.first_floor + if length == 1.0 { span } else { jsmath::round((position * span) / (length - 1.0)) },
                );
            }
            start += length;
        }
        cycle += 1.0;
    }
}

fn descent_floor_of(level: f64) -> f64 {
    endless_descent_floor(level).unwrap_or(level)
}

/// `descentActForFloor`.
pub fn descent_act_for_floor(level: f64) -> DescentAct {
    let floor = descent_floor_of(if level.is_finite() { level } else { 1.0 }.floor().max(1.0));
    *DESCENT_ACTS.iter().find(|act| floor >= act.first_floor && floor <= act.last_floor).unwrap_or(&DESCENT_ACTS[3])
}

pub fn descent_act_for_level(level: f64, rules_version: f64) -> DescentAct {
    descent_act_for_floor(descent_floor_for(level, rules_version))
}

/// `getChapterActBiomeForCycleFloor`: (actTitle, actFloorNumber, actFloorCount, biomeTitle, biomeTone).
pub fn chapter_act_biome_for_cycle_floor(cycle_floor: f64) -> (&'static str, f64, f64, &'static str, &'static str) {
    let safe = if cycle_floor.is_finite() { nni(cycle_floor) } else { 1.0 };
    let normalized = ((safe.max(1.0) - 1.0) % ENDLESS_CYCLE_FLOOR_COUNT) + 1.0;
    let acts: [(&str, f64, f64, &str, &str); 3] = [
        ("Act I — Survey Grounds", 1.0, 4.0, "Lantern Academy", "Readable halls, early treasure, and silhouette onboarding."),
        ("Act II — Shadow Archive", 5.0, 8.0, "Shadow Archive", "Anchor tracking, breather recovery, trap boss, and script pressure."),
        (
            "Act III — Spire Convergence",
            9.0,
            12.0,
            "Spire Convergence",
            "A second boss floor, a pickup reset, a static hall, and a spotlight finale.",
        ),
    ];
    let def = *acts.iter().find(|(_, first, last, _, _)| normalized >= *first && normalized <= *last).unwrap_or(&acts[0]);
    (def.0, normalized - def.1 + 1.0, def.2 - def.1 + 1.0, def.3, def.4)
}

/// `pickFloorScheduleEntry(runSeed, rulesVersion, level, gameMode)`.
pub fn pick_floor_schedule_entry(run_seed: f64, rules_version: f64, level: f64, game_mode: &str) -> FloorScheduleEntry {
    if game_mode != "endless" || rules_version < FLOOR_SCHEDULE_RULES_VERSION {
        return empty_entry();
    }
    let safe_level = if level.is_finite() { nni(level) } else { 1.0 };
    let descent_floor = descent_floor_of(descent_floor_for(safe_level.max(1.0), rules_version));
    let act = descent_act_for_floor(descent_floor);
    let cycle = endless_floor_cycle();
    let idx = ((descent_floor - 1.0).max(0.0) % cycle.len() as f64) as usize;
    let cycle_index = ((descent_floor - 1.0).max(0.0) / cycle.len() as f64).floor();
    let rotated = if idx + 1 == BOSS_ROTATION_CYCLE_POSITION {
        let rot = position_nine_rotation();
        Some(rot[(cycle_index as usize) % rot.len()].clone())
    } else {
        None
    };
    let boss = if act.boss_floor == Some(descent_floor) {
        if act.id == "living_dungeon" && rules_version >= KEEPER_RULES_FROM {
            Some(entry(12.0, "keeper_hall", "cursed_last", &["shifting_spotlight"], "boss"))
        } else if act.id == "deep" && rules_version >= CARTOGRAPHER_RULES_FROM {
            Some(entry(4.0, "cartographer_hall", "flip_par", &[], "boss"))
        } else {
            act_boss(act.id)
        }
    } else {
        None
    };
    let spiral = if boss.is_none() && rules_version >= 85.0 && SPIRAL_FLOORS.contains(&descent_floor) {
        Some(entry(idx as f64 + 1.0, "spiral_hall", "scholar_style", &[], "normal"))
    } else {
        None
    };
    let room = &cycle[signature_cycle_position(run_seed, rules_version, cycle_index, idx + 1) - 1];
    let cycle_entry = FloorScheduleEntry {
        floor_archetype_id: room.floor_archetype_id.clone(),
        featured_objective_id: room.featured_objective_id.clone(),
        mutators: room.mutators.clone(),
        floor_tag: room.floor_tag.clone(),
        ..cycle[idx].clone()
    };
    let legacy_base = boss.or(spiral).or(rotated).unwrap_or(cycle_entry);
    let goal = if rules_version >= 64.0 && legacy_base.floor_archetype_id.as_deref() == Some("anchor_chain") {
        Some("amplified_reaction")
    } else if rules_version >= 64.0 && legacy_base.floor_archetype_id.as_deref() == Some("trap_hall") {
        Some("calm_reaction")
    } else {
        None
    };
    let base = match goal {
        Some(goal) => FloorScheduleEntry { featured_objective_id: Some(goal.into()), ..legacy_base },
        None => legacy_base,
    };
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "floorSchedule:{}:{}:{}",
        num_to_string(rules_version),
        num_to_string(run_seed),
        num_to_string(level)
    )));
    if base.floor_tag == "boss" && rng() < 0.25 && !base.mutators.iter().any(|m| m == "distraction_channel") && base.mutators.len() < 3 {
        let mut mutators = base.mutators.clone();
        mutators.push("distraction_channel".into());
        return FloorScheduleEntry { mutators, ..base };
    }
    base
}

/// `runFollowsFloorSchedule`.
pub fn run_follows_floor_schedule(game_mode: &str, rules_version: f64, wild_menu_run: bool) -> bool {
    game_mode == "endless" && rules_version >= FLOOR_SCHEDULE_RULES_VERSION && (!wild_menu_run || rules_version >= WILD_SCHEDULE_RULES_VERSION)
}

/// `scheduledFloorMutators`.
pub fn scheduled_floor_mutators(scheduled: &[String], wild_menu_run: bool) -> Vec<String> {
    if !wild_menu_run {
        return scheduled.to_vec();
    }
    let mut out: Vec<String> = Vec::new();
    for m in CHAOS_MUTATORS.iter().map(|s| s.to_string()).chain(scheduled.iter().cloned()) {
        if !out.contains(&m) {
            out.push(m);
        }
    }
    out
}
