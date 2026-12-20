//! `combo-heat-perks.ts`: what the combo's heat changes about the board (afterglow, a wider pop, a longer reach).
//!
//! Entry points: `combo_heat_perks(combo: f64) -> ComboHeatPerks` [`comboHeatPerks`],
//! `combo_heat_perks_active(perks: &ComboHeatPerks) -> bool` [`comboHeatPerksActive`],
//! `run_combo_heat_perks(run: &RunState) -> ComboHeatPerks` [`runComboHeatPerks`, the Bellows included].

use crate::combo_heat_rules::combo_heat_stage;
use crate::relic_pool::live;
use crate::relic_pool_kindling::bellows_perk_combo;
use crate::state::{nni_value, RunState};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ComboHeatPerks {
    pub stage: &'static str,
    pub afterglow: f64,
    pub break_pair_bonus: f64,
    pub break_reach_bonus: f64,
}

/// `COMBO_HEAT_PERKS[stage]` as (afterglow, breakPairBonus, breakReachBonus).
fn perks_of(stage: &str) -> (f64, f64, f64) {
    match stage {
        "hot" => (1.0, 0.0, 0.0),
        "blazing" => (2.0, 1.0, 0.0),
        "inferno" | "legendary" => (3.0, 1.0, 1.0),
        _ => (0.0, 0.0, 0.0),
    }
}

/// `comboHeatPerks`.
pub fn combo_heat_perks(combo: f64) -> ComboHeatPerks {
    let stage = combo_heat_stage(combo);
    let (afterglow, break_pair_bonus, break_reach_bonus) = perks_of(stage);
    ComboHeatPerks { stage, afterglow, break_pair_bonus, break_reach_bonus }
}

/// `comboHeatPerksActive`.
pub fn combo_heat_perks_active(perks: &ComboHeatPerks) -> bool {
    perks.afterglow > 0.0 || perks.break_pair_bonus > 0.0 || perks.break_reach_bonus > 0.0
}

/// `runComboHeatPerks`: the combo the run carries into the turn; the Bellows, live, reads one stage hotter.
pub fn run_combo_heat_perks(run: &RunState) -> ComboHeatPerks {
    let combo = nni_value(run.stats.get("currentStreak"));
    combo_heat_perks(if live(run).contains(&"bellows") { bellows_perk_combo(combo) } else { combo })
}
