//! `floor-curio-rules.ts`: the floor's resident oddity.

use serde_json::json;

use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::RunState;

/// (id, memorizeBonusMs, peekCharges, shuffleCharges).
pub const FLOOR_CURIOS: [(&str, f64, f64, f64); 6] = [
    ("lost_sock", 0.0, 0.0, 0.0),
    ("nervous_torchbearer", 900.0, 1.0, 0.0),
    ("hoarding_rat", 0.0, 1.0, 0.0),
    ("gossiping_skull", -600.0, 0.0, 0.0),
    ("off_duty_guard", 0.0, 1.0, 0.0),
    ("sticky_toffee", 0.0, 0.0, 1.0),
];
pub const MIN_CURIO_MEMORIZE_MS: f64 = 1500.0;

pub fn pick_floor_curio(run_seed: f64, level: f64, rules_version: f64) -> (&'static str, f64, f64, f64) {
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "curio:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules_version),
        num_to_string(level)
    )));
    FLOOR_CURIOS[pick_rng_index(&mut rng, FLOOR_CURIOS.len())]
}

/// `seatFloorCurio`.
pub fn seat_floor_curio(run: &mut RunState, curio: (&'static str, f64, f64, f64)) {
    run.set("floorCurioId", json!(curio.0));
    run.set("floorCurioGreeted", json!(false));
}

/// `applyFloorCurio`.
pub fn apply_floor_curio(run: &mut RunState, curio: (&'static str, f64, f64, f64)) {
    let (id, bonus, peeks, shuffles) = curio;
    if let Some(ms) = run.timer_state.memorize_remaining_ms {
        if bonus != 0.0 {
            run.timer_state.memorize_remaining_ms = Some(MIN_CURIO_MEMORIZE_MS.max(ms + bonus));
        }
    }
    let peek = (run.nni("peekCharges") + peeks).max(0.0);
    let shuffle = (run.nni("shuffleCharges") + shuffles).max(0.0);
    run.set("peekCharges", json!(peek));
    run.set("shuffleCharges", json!(shuffle));
    run.set("floorCurioId", json!(id));
}
