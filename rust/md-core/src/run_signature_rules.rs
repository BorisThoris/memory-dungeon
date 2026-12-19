//! `run-signature-rules.ts`: a run's own Gate (rules 90) and its omens.

use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};

pub const RUN_SIGNATURE_FROM: f64 = 90.0;
pub const OMEN_DISCOVERY_FROM: f64 = 92.0;
pub const GATE_OMEN_FROM_FLOOR: f64 = 6.0;
pub const GATE_OMEN_TO_FLOOR: f64 = 12.0;
pub const GATE_OMEN_COUNT: f64 = 1.0;
pub const TWO_OMENS_AFTER_RUNS: f64 = 8.0;
const OMEN_DISCOVERIES: [(&str, f64); 3] = [("wanderer", 0.0), ("mask", 0.0), ("sleeper", 3.0)];
const GATE_OMENS: [&str; 2] = ["wanderer", "mask"];
const SHUFFLED_GROUPS: [&[usize]; 2] = [&[4, 5, 8, 11, 12], &[6, 10]];

fn on_signature(rules_version: f64) -> bool {
    rules_version >= RUN_SIGNATURE_FROM
}

/// `gateOmensFor`.
pub fn gate_omens_for(run_seed: f64, rules_version: f64, runs_finished: f64) -> Vec<String> {
    if !on_signature(rules_version) {
        return vec![];
    }
    let mut rng = mulberry(hash_string_to_seed(&format!("gateOmen:{}", num_to_string(run_seed))));
    let finished = runs_finished.floor().max(0.0);
    let mut pool: Vec<&str> = if rules_version >= OMEN_DISCOVERY_FROM {
        OMEN_DISCOVERIES.iter().filter(|(_, after)| finished >= *after).map(|(o, _)| *o).collect()
    } else {
        GATE_OMENS.to_vec()
    };
    let draws = if rules_version >= OMEN_DISCOVERY_FROM { if finished >= TWO_OMENS_AFTER_RUNS { 2 } else { 1 } } else { 1 };
    let mut drawn = Vec::new();
    while drawn.len() < draws && !pool.is_empty() {
        let index = pick_rng_index(&mut rng, pool.len());
        drawn.push(pool.remove(index).to_string());
    }
    drawn
}

/// `signatureCyclePosition`.
pub fn signature_cycle_position(run_seed: f64, rules_version: f64, cycle_index: f64, position: usize) -> usize {
    if !on_signature(rules_version) {
        return position;
    }
    let Some(group) = SHUFFLED_GROUPS.iter().find(|g| g.contains(&position)) else { return position };
    let joined: Vec<String> = group.iter().map(|n| n.to_string()).collect();
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "gateOrder:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(cycle_index),
        joined.join(",")
    )));
    let mut order: Vec<usize> = group.to_vec();
    let mut i = order.len();
    while i > 1 {
        i -= 1;
        let j = pick_rng_index(&mut rng, i + 1);
        order.swap(i, j);
    }
    order[group.iter().position(|&p| p == position).expect("in group")]
}

/// `gateOmenCount(family, board, { omens, scheduled, minPairs })`.
pub fn gate_omen_count(family: &str, content_floor: f64, pair_count: f64, omens: &[String], scheduled: f64, min_pairs: f64) -> f64 {
    if scheduled == 0.0
        && content_floor >= GATE_OMEN_FROM_FLOOR
        && content_floor <= GATE_OMEN_TO_FLOOR
        && pair_count >= min_pairs
        && omens.iter().any(|o| o == family)
    {
        GATE_OMEN_COUNT
    } else {
        0.0
    }
}
