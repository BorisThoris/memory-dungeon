//! `elemental-loot-rules.ts`: essence a clear dropped, rules 55 to 57 only. md-core plays rules 127, where it is off.

use crate::state::RunState;

const ELEMENTAL_LOOT_RULES_VERSION: f64 = 55.0;

/// `usesElementalLoot`.
pub fn uses_elemental_loot(run: &RunState) -> bool {
    run.run_rules_version >= ELEMENTAL_LOOT_RULES_VERSION && run.run_rules_version < 58.0
}
