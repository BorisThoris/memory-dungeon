//! `combo-heat-rules.ts` (the stage only): how hot the combo runs.
//!
//! Entry points: `combo_heat_stage(combo: f64) -> &'static str` [`comboHeatStage`],
//! `combo_heat_stage_from(stage: &str) -> f64` [`COMBO_HEAT_STAGE_FROM[stage]`], `HEAT_ORDER`.

use crate::state::nni;

/// The stages in order, as the TS literals.
pub const HEAT_ORDER: [&str; 6] = ["cold", "warm", "hot", "blazing", "inferno", "legendary"];

/// `COMBO_HEAT_STAGE_FROM` (cold opens at 0).
pub fn combo_heat_stage_from(stage: &str) -> f64 {
    match stage {
        "warm" => 3.0,
        "hot" => 6.0,
        "blazing" => 10.0,
        "inferno" => 16.0,
        "legendary" => 25.0,
        _ => 0.0,
    }
}

/// `comboHeatStage`.
pub fn combo_heat_stage(combo: f64) -> &'static str {
    let links = nni(combo);
    for stage in HEAT_ORDER.iter().rev() {
        if *stage != "cold" && links >= combo_heat_stage_from(stage) {
            return stage;
        }
    }
    "cold"
}
