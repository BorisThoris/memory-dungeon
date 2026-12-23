//! `snowball-relic-rules.ts`: the parts a floor clear reads (interest, the Glass Crown's streak, awakenings), what
//! the relics that grow do to a match's score and to the miss bank, and the fusions (rules 102 to 110).

use serde_json::{json, Map, Value};

use crate::scarce_gold_rules::{scarce_gold, stop_interest_for};
use crate::state::{nni, nni_value, RunState};

const SNOWBALL_RELICS_FROM: f64 = 100.0;
const AWAKENING_FROM: f64 = 103.0;
const RELICS_DECIDE_FROM: f64 = 109.0;
const RELIC_REWORK_FROM: f64 = 110.0;
const HEART_AWAKENS_AT: f64 = 24.0;
const HALO_AWAKENS_AT: f64 = 30.0;
const DIAL_AWAKENS_AT: f64 = 12.0;
const CROWN_AWAKENS_AT: f64 = 3.0;
const COIN_AWAKENS_AT: f64 = 25.0;
const INTEREST_PER: f64 = 5.0;
const INTEREST_CAP: f64 = 5.0;
const COMPOUND_INTEREST_PER: f64 = 4.0;
const COMPOUND_INTEREST_CAP: f64 = 15.0;
const GILDED_HEART_GOLD: f64 = 1.0;
/// `RECAST_AT_109` (`relic-decide-rules.ts`).
const RECAST_AT_109: [&str; 5] = ["cinder_heart", "tide_heart", "moss_heart", "bone_heart", "frenzy_dial"];

pub fn on_snowball(run: &RunState) -> bool {
    run.run_rules_version >= SNOWBALL_RELICS_FROM
}

fn is_recast_relic(run: &RunState, id: &str) -> bool {
    run.run_rules_version >= RELICS_DECIDE_FROM && RECAST_AT_109.contains(&id)
}

fn is_awake(run: &RunState, id: &str) -> bool {
    run.run_rules_version >= AWAKENING_FROM && crate::state::string_array(run.get("awakened")).iter().any(|a| a == id)
}

/// `hasFusion`.
fn has_fusion(run: &RunState, id: &str) -> bool {
    run.run_rules_version >= FUSIONS_FROM && crate::state::string_array(run.get("fusions")).iter().any(|f| f == id)
}

/// `snowballBankCapDelta`: before rules 110 the Glass Crown takes one off the miss bank's cap, unless the Storm Crown gives it back.
pub fn snowball_bank_cap_delta(run: &RunState) -> f64 {
    let taken = on_snowball(run) && run.run_rules_version < RELIC_REWORK_FROM && run.has_relic("glass_crown") && !has_fusion(run, "storm_crown");
    if taken { -1.0 } else { 0.0 }
}

/// `heartGoldFor`: the Gilded Heart pays for a match of a held Heart's element.
pub fn heart_gold_for(run: &RunState, suit: Option<&str>) -> f64 {
    let held = HEART_SUIT.iter().any(|(id, of)| Some(*of) == suit && run.has_relic(id));
    if held && has_fusion(run, "gilded_heart") && !fusion_retired(run.run_rules_version, "gilded_heart") { GILDED_HEART_GOLD } else { 0.0 }
}

/// `interestFor`: the Interest Coin's own pay before rules 111; nothing once gold is scarce.
pub fn interest_for(run: &RunState) -> f64 {
    if !on_snowball(run) || !run.has_relic("interest_coin") || scarce_gold(run) {
        return 0.0;
    }
    let (per, cap) = if has_fusion(run, "compound_coin") { (COMPOUND_INTEREST_PER, COMPOUND_INTEREST_CAP) } else { (INTEREST_PER, INTEREST_CAP) };
    // The Treasury Coin (awake) pays up to five more.
    let cap = cap + if is_awake(run, "interest_coin") { AWAKENED_INTEREST_BONUS } else { 0.0 };
    cap.min((nni_value(run.get("gold")) / per).floor())
}

/// `clearInterestFor`.
pub fn clear_interest_for(run: &RunState, gold: f64, stop_floor: bool) -> f64 {
    if scarce_gold(run) && (stop_floor || run.has_relic("interest_coin")) { stop_interest_for(gold) } else { 0.0 }
}

/// `floorKeepsCrown`: no try spent, or one with the Storm Crown.
pub fn floor_keeps_crown(run: &RunState, tries: f64) -> bool {
    tries == 0.0 || (tries <= 1.0 && has_fusion(run, "storm_crown"))
}

/// `nextCleanFloorStreak`: one more for a clean floor; after one that was not, nothing, or half for the Diamond Crown.
pub fn next_clean_floor_streak(run: &RunState, clean: bool) -> f64 {
    if clean {
        run.nni("cleanFloorStreak") + 1.0
    } else if is_awake(run, "glass_crown") {
        (run.nni("cleanFloorStreak") / 2.0).floor()
    } else {
        0.0
    }
}

/// `AWAKENED_HALO_CAP`, `AWAKENED_INTEREST_BONUS`.
const AWAKENED_HALO_CAP: f64 = 4.0;
const AWAKENED_INTEREST_BONUS: f64 = 5.0;

/// `awakeTimes`: a doubled step once awake.
fn awake_times(run: &RunState, id: &str) -> f64 {
    if is_awake(run, id) { 2.0 } else { 1.0 }
}

/// `relicAwakens`.
fn relic_awakens(run: &RunState, id: &str) -> bool {
    const SNOWBALL: [&str; 8] = ["cinder_heart", "tide_heart", "moss_heart", "bone_heart", "minted_halo", "frenzy_dial", "glass_crown", "interest_coin"];
    run.run_rules_version >= AWAKENING_FROM && SNOWBALL.contains(&id) && !is_recast_relic(run, id) && !(id == "interest_coin" && scarce_gold(run))
}

/// `AWAKENINGS[...].reached`.
fn awakening_reached(run: &RunState, id: &str) -> bool {
    let element_matches = |suit: &str| nni_value(run.get("elementMatchesThisRun").and_then(|m| m.get(suit)));
    match id {
        "cinder_heart" => element_matches("ember") >= HEART_AWAKENS_AT,
        "tide_heart" => element_matches("tide") >= HEART_AWAKENS_AT,
        "moss_heart" => element_matches("moss") >= HEART_AWAKENS_AT,
        "bone_heart" => element_matches("bone") >= HEART_AWAKENS_AT,
        "minted_halo" => run.nni("gold") >= HALO_AWAKENS_AT,
        "frenzy_dial" => run.nni("flurryGrabsThisRun") >= DIAL_AWAKENS_AT,
        "glass_crown" => run.nni("cleanFloorStreak") >= CROWN_AWAKENS_AT,
        "interest_coin" => run.nni("gold") >= COIN_AWAKENS_AT,
        _ => false,
    }
}

/// `awakenGrownRelics`, in `AWAKENINGS` order.
pub fn awaken_grown_relics(mut run: RunState) -> RunState {
    if run.run_rules_version < AWAKENING_FROM {
        return run;
    }
    const ORDER: [&str; 8] = ["cinder_heart", "tide_heart", "moss_heart", "bone_heart", "minted_halo", "frenzy_dial", "glass_crown", "interest_coin"];
    let woke: Vec<&str> =
        ORDER.iter().copied().filter(|id| run.has_relic(id) && relic_awakens(&run, id) && !is_awake(&run, id) && awakening_reached(&run, id)).collect();
    if woke.is_empty() {
        return run;
    }
    let mut awakened: Vec<Value> = run.get("awakened").and_then(Value::as_array).cloned().unwrap_or_default();
    awakened.extend(woke.iter().map(|id| json!(id)));
    run.set("awakened", Value::Array(awakened));
    if let Some(Value::Object(result)) = run.last_level_result.as_mut() {
        result.insert("awakened".into(), json!(woke));
    }
    run
}

/// `BUILD_PAYS_FROM`: from rules 101 a floor clear's gold goes through the build too.
const BUILD_PAYS_FROM: u32 = 101;

/// `buildPaidGold`: a clear's gold through every held relic's factor, rounded down, from rules 101 until rules 111
/// (`scarce-gold-rules.ts`), where the build multiplies score only.
pub fn build_paid_gold(run: &RunState, gold: f64) -> f64 {
    if run.run_rules_version >= BUILD_PAYS_FROM.into() && !scarce_gold(run) {
        (nni(gold) * relic_score_multiplier(run)).floor()
    } else {
        gold
    }
}

// ---- the parts a match reads ----
const HEART_STEP: f64 = 0.03;
const HALO_STEP: f64 = 0.02;
const HALO_CAP: f64 = 2.0;
const DIAL_STEP: f64 = 0.05;
const CROWN_STEP: f64 = 0.25;
const HEART_SUIT: [(&str, &str); 4] = [("cinder_heart", "ember"), ("tide_heart", "tide"), ("moss_heart", "moss"), ("bone_heart", "bone")];

/// `relicScoreMultiplier`, awakenings and the Twin Hearts included.
pub fn relic_score_multiplier(run: &RunState) -> f64 {
    if !on_snowball(run) {
        return 1.0;
    }
    let element = |suit: &str| nni_value(run.get("elementMatchesThisRun").and_then(|m| m.get(suit)));
    // Twin Hearts: every held Heart counts the matches of every held Heart's element.
    let twinned = has_fusion(run, "twin_hearts").then(|| HEART_SUIT.iter().filter(|(id, _)| run.has_relic(id)).map(|(_, suit)| element(suit)).sum::<f64>());
    let mut product = 1.0;
    let mut push = |factor: f64| {
        if factor > 1.0 {
            product *= factor;
        }
    };
    for (id, suit) in HEART_SUIT {
        if run.has_relic(id) && !is_recast_relic(run, id) {
            push(1.0 + HEART_STEP * awake_times(run, id) * twinned.unwrap_or_else(|| element(suit)));
        }
    }
    if run.has_relic("minted_halo") {
        let cap = if is_awake(run, "minted_halo") { AWAKENED_HALO_CAP } else { HALO_CAP };
        push(1.0 + cap.min(HALO_STEP * run.nni("gold")));
    }
    if run.has_relic("frenzy_dial") && !is_recast_relic(run, "frenzy_dial") {
        push(1.0 + DIAL_STEP * awake_times(run, "frenzy_dial") * run.nni("flurryGrabsThisRun"));
    }
    if run.has_relic("glass_crown") {
        push(1.0 + CROWN_STEP * run.nni("cleanFloorStreak"));
    }
    product
}

/// `countElementMatch`: the run's `elementMatchesThisRun`, or `None` when it is left as it was.
pub fn count_element_match(run: &RunState, suit: Option<&str>) -> Option<Value> {
    let suit = suit?;
    if !on_snowball(run) {
        return None;
    }
    let mut counts = match run.get("elementMatchesThisRun") {
        Some(Value::Object(m)) => m.clone(),
        _ => Map::new(),
    };
    let n = nni_value(counts.get(suit)) + 1.0;
    counts.insert(suit.to_string(), json!(n));
    Some(Value::Object(counts))
}

/// `FUSION_PRICE`.
const FUSION_PRICE: f64 = 20.0;
const FUSIONS_FROM: f64 = 102.0;

/// `fusionRetired`: Twin Hearts and the Gilded Heart go at rules 109, the Storm Crown at 110, the Compound Coin at 111.
fn fusion_retired(rules: f64, id: &str) -> bool {
    (rules >= 109.0 && matches!(id, "twin_hearts" | "gilded_heart")) || (rules >= 110.0 && id == "storm_crown") || (rules >= 111.0 && id == "compound_coin")
}

/// `availableFusions`'s test for one fusion: both parts held, not yet fused, not retired.
fn fusion_ready(run: &RunState, id: &str) -> bool {
    let hearts = ["cinder_heart", "tide_heart", "moss_heart", "bone_heart"].iter().filter(|h| run.has_relic(h)).count();
    let ready = match id {
        "twin_hearts" => hearts >= 2,
        "gilded_heart" => hearts >= 1 && run.has_relic("minted_halo"),
        "storm_crown" => run.has_relic("glass_crown") && run.has_relic("frenzy_dial"),
        "compound_coin" => run.has_relic("interest_coin") && run.has_relic("minted_halo"),
        _ => return false,
    };
    let fused = crate::state::string_array(run.get("fusions"));
    run.run_rules_version >= FUSIONS_FROM && ready && !fused.iter().any(|f| f == id) && !fusion_retired(run.run_rules_version, id)
}

/// `applyFusion`: the fusion bought for its price, or None when it is not on offer or not affordable.
pub fn apply_fusion(run: &RunState, id: &str) -> Option<RunState> {
    let gold = run.nni("gold");
    if !fusion_ready(run, id) || gold < FUSION_PRICE {
        return None;
    }
    let mut next = run.clone();
    next.set("gold", json!(gold - FUSION_PRICE));
    let mut fused = crate::state::string_array(run.get("fusions"));
    fused.push(id.to_string());
    next.set("fusions", fused.into());
    Some(next)
}
