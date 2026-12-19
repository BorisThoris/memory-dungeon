//! `miss-bank.ts`: the part a new floor needs (`carryMissBank`). The relics that move the cap are refused upstream.

use serde_json::{json, Value};

use crate::pair_curve::pairs_for_floor;
use crate::state::{nni, nni_value, RunState};

pub const MISS_BANK_OPENING: f64 = 3.0;
pub const MISS_BANK_FLOOR_GRANT: f64 = 1.0;
pub const MISS_BANK_LIFETIME_FLOORS: f64 = 3.0;
pub const MISS_BANK_CAP: f64 = 4.0;
pub const MISS_BANK_SCALES_FROM: f64 = 73.0;
pub const MISS_BANK_GRANT_PAIRS: f64 = 7.0;
pub const MISS_BANK_CAP_PAIRS: f64 = 6.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grant {
    pub floor: f64,
    pub misses: f64,
}

fn board_pairs(run: &RunState) -> f64 {
    if run.run_rules_version >= MISS_BANK_SCALES_FROM {
        pairs_for_floor(nni(run.board.as_ref().map_or(1.0, |b| b.level)).max(1.0), run.run_rules_version)
    } else {
        0.0
    }
}

pub fn miss_bank_floor_grant(run: &RunState) -> f64 {
    MISS_BANK_FLOOR_GRANT + (board_pairs(run) / MISS_BANK_GRANT_PAIRS).floor()
}

const CAMP_RULES_VERSION: f64 = 58.0;
const CAMP_UPGRADE_MAX_RANK: f64 = 3.0;

/// `relicRank` (`run-relic-rules.ts`).
pub fn relic_rank(run: &RunState, id: &str) -> f64 {
    if !run.has_relic(id) {
        return 0.0;
    }
    let bought = match run.get("storePurchases").and_then(|p| p.get(id)) {
        None | Some(Value::Null) => Some(1.0),
        Some(v) => v.as_f64(),
    };
    // `isCampUpgrade` tests the list with the Candle whatever the rules (`CAMP_UPGRADE_IDS_WITH_CANDLE`).
    let is_camp_upgrade = matches!(id, "long_look" | "deep_pockets" | "gilded_chain" | "tallow_candle");
    if run.run_rules_version >= CAMP_RULES_VERSION && is_camp_upgrade {
        let b = match bought {
            Some(b) if b.is_finite() => b.floor(),
            _ => 1.0,
        };
        CAMP_UPGRADE_MAX_RANK.min(b.max(1.0))
    } else {
        1.0
    }
}

/// `missBankCap` from rules 110 (the Glass Crown no longer moves it), at Depth 0 (the caller checks).
pub fn miss_bank_cap_plain(run: &RunState) -> f64 {
    MISS_BANK_CAP + (board_pairs(run) / MISS_BANK_CAP_PAIRS).floor() + relic_rank(run, "deep_pockets")
        - if run.has_relic("misers_purse") { 1.0 } else { 0.0 }
}

fn grant_floor(grant: &Grant) -> f64 {
    nni(grant.floor).max(1.0)
}

pub fn normalize_miss_bank(grants: &[Grant]) -> Vec<Grant> {
    let mut by_floor: Vec<(f64, f64)> = Vec::new();
    for grant in grants {
        let misses = nni(grant.misses);
        if misses <= 0.0 {
            continue;
        }
        let floor = grant_floor(grant);
        match by_floor.iter_mut().find(|(f, _)| *f == floor) {
            Some(entry) => entry.1 += misses,
            None => by_floor.push((floor, misses)),
        }
    }
    by_floor.sort_by(|a, b| a.0.partial_cmp(&b.0).expect("finite"));
    by_floor.into_iter().map(|(floor, misses)| Grant { floor, misses }).collect()
}

fn sum_misses(grants: &[Grant]) -> f64 {
    grants.iter().map(|g| nni(g.misses)).sum()
}

pub fn grant_misses(grants: &[Grant], floor: f64, misses: f64, cap: f64) -> Vec<Grant> {
    let mut all = grants.to_vec();
    all.push(Grant { floor, misses });
    let mut next = normalize_miss_bank(&all);
    let mut over = sum_misses(&next) - cap;
    for grant in next.iter_mut() {
        if over <= 0.0 {
            break;
        }
        let taken = over.min(grant.misses);
        grant.misses -= taken;
        over -= taken;
    }
    normalize_miss_bank(&next)
}

pub fn miss_bank_on_floor(grants: &[Grant], level: f64) -> Vec<Grant> {
    normalize_miss_bank(grants).into_iter().filter(|g| grant_floor(g) + MISS_BANK_LIFETIME_FLOORS >= level).collect()
}

/// The run's `missBank`, or None when it is null/absent. A grant's fields read as JS would (`runNonNegativeInteger`).
pub fn read_miss_bank(run: &RunState) -> Option<Vec<Grant>> {
    match run.get("missBank") {
        Some(Value::Array(items)) => Some(
            items
                .iter()
                .map(|g| Grant { floor: g.get("floor").and_then(Value::as_f64).unwrap_or(f64::NAN), misses: nni_value(g.get("misses")) })
                .collect(),
        ),
        _ => None,
    }
}

pub fn miss_bank_value(grants: &[Grant]) -> Value {
    Value::Array(grants.iter().map(|g| json!({ "floor": g.floor, "misses": g.misses })).collect())
}

/// `carryMissBank(run, nextLevel)` (cap without relics: see `miss_bank_cap_plain`).
pub fn carry_miss_bank(run: &RunState, next_level: f64) -> Option<Vec<Grant>> {
    let bank = read_miss_bank(run)?;
    let cleared_floor = nni(run.board.as_ref().map_or(next_level - 1.0, |b| b.level)).max(1.0);
    let kept = miss_bank_on_floor(&bank, next_level);
    Some(grant_misses(&kept, cleared_floor, miss_bank_floor_grant(run), miss_bank_cap_plain(run)))
}
