//! The small pieces of a resolved match, each a port of its own TS file:
//! `turn-match-scoring-summary-rules.ts`, `turn-match-score-rules.ts`, `combo-pay-rules.ts`,
//! `turn-match-followup-rules.ts`, `turn-match-board-cleanup-rules.ts` (with `selectStickyFingersBlockIndex`),
//! `turn-match-progress-rules.ts`, `lantern-light-rules.ts`, and from `snowball-relic-rules.ts` the score
//! multiplier and `countElementMatch`. `resolve.rs` puts them together in `resolveMatchedPair`'s order.

use serde_json::{json, Map, Value};

use crate::chain_tier_rules::{chain_momentum, chain_tier_rungs, get_chain_tier, run_chain_momentum_pairs, run_chain_tier, run_ladder_chain};
use crate::common::orthogonal_neighbour_indices;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::session_stats_rules::normalize_session_stats;
use crate::state::{nni, nni_value, string_array, Board, RunState};
use crate::study::normalize_recall_focus;

pub const ENCORE_BONUS_SCORE: f64 = 18.0;
const RECALL_FOCUS_MATCH_SCORE: f64 = 8.0;
const SHIFTING_BOUNTY_MATCH_BONUS: f64 = 30.0;
const SHIFTING_WARD_MATCH_PENALTY: f64 = 22.0;
pub const LANTERN_MAX_LIT: f64 = 3.0;

// ---- combo-pay-rules.ts ----
pub const COMBO_PAYS_FROM: f64 = 106.0;
pub const COMBO_PAST_FEVER_STEP: f64 = 3.0;
pub const COMBO_RUNG_GOLD: f64 = 1.0;
/// `scarce-gold-rules.ts`.
pub const SCARCE_GOLD_FROM: f64 = 111.0;
pub const COMBO_RUNG_GOLD_FROM_111: f64 = 2.0;
pub const COMBO_STRIKES_FROM: f64 = 107.0;
pub const COMBO_FEVER_BLOWS: f64 = 2.0;

/// `CHAIN_RUNG_SCORE_MULTIPLIER` (`chain-rung-value-rules.ts`).
pub fn chain_rung_score_multiplier(tier: &str) -> f64 {
    match tier {
        "clean" => 2.0,
        "sharp" => 4.0,
        "fever" => 8.0,
        _ => 1.0,
    }
}

pub fn combo_pays(run: &RunState) -> bool {
    nni(run.run_rules_version) >= COMBO_PAYS_FROM
}

pub fn scarce_gold(run: &RunState) -> bool {
    nni(run.run_rules_version) >= SCARCE_GOLD_FROM
}

pub fn combo_multiplier_for(momentum: f64, pairs_on_floor: Option<f64>) -> f64 {
    let depth = nni(momentum);
    let tier = get_chain_tier(depth, pairs_on_floor);
    if tier != "fever" {
        return chain_rung_score_multiplier(tier);
    }
    let past = depth - chain_tier_rungs(pairs_on_floor).fever;
    chain_rung_score_multiplier("fever") + (past / COMBO_PAST_FEVER_STEP).floor()
}

pub fn combo_step(multiplier: f64) -> f64 {
    let fever = chain_rung_score_multiplier("fever");
    if multiplier >= fever {
        3.0 + (multiplier - fever)
    } else if multiplier >= chain_rung_score_multiplier("sharp") {
        2.0
    } else if multiplier >= chain_rung_score_multiplier("clean") {
        1.0
    } else {
        0.0
    }
}

pub fn combo_clear_steps(best_chain: f64, clear_momentum: f64, pairs_on_floor: Option<f64>) -> f64 {
    combo_step(combo_multiplier_for(nni(best_chain).max(nni(clear_momentum)), pairs_on_floor))
}

fn board_pair_count(run: &RunState) -> Option<f64> {
    run.board.as_ref().and_then(|b| b.rest.get("pairCount")).and_then(Value::as_f64)
}

pub fn run_combo_multiplier(run: &RunState) -> f64 {
    if combo_pays(run) {
        combo_multiplier_for(chain_momentum(run_ladder_chain(run), run_chain_momentum_pairs(run)), board_pair_count(run))
    } else {
        1.0
    }
}

pub fn combo_rung_gold(before: &RunState, after: &RunState) -> f64 {
    if !combo_pays(after) {
        return 0.0;
    }
    let pairs = board_pair_count(after);
    let from = combo_step(combo_multiplier_for(chain_momentum(run_ladder_chain(before), run_chain_momentum_pairs(before)), pairs));
    let to = combo_step(combo_multiplier_for(chain_momentum(run_ladder_chain(after), run_chain_momentum_pairs(after)), pairs));
    (to - from).max(0.0) * if scarce_gold(after) { COMBO_RUNG_GOLD_FROM_111 } else { COMBO_RUNG_GOLD }
}

pub fn combo_colossus_blows(run: &RunState) -> f64 {
    if nni(run.run_rules_version) >= COMBO_STRIKES_FROM && run_chain_tier(run) == "fever" {
        COMBO_FEVER_BLOWS
    } else {
        1.0
    }
}

// ---- snowball-relic-rules.ts (the parts a match reads) ----
const SNOWBALL_RELICS_FROM: f64 = 100.0;
const RELICS_DECIDE_FROM: f64 = 109.0;
const HEART_STEP: f64 = 0.03;
const HALO_STEP: f64 = 0.02;
const HALO_CAP: f64 = 2.0;
const DIAL_STEP: f64 = 0.05;
const CROWN_STEP: f64 = 0.25;
const HEART_SUIT: [(&str, &str); 4] = [("cinder_heart", "ember"), ("tide_heart", "tide"), ("moss_heart", "moss"), ("bone_heart", "bone")];
const RECAST_AT_109: [&str; 5] = ["cinder_heart", "tide_heart", "moss_heart", "bone_heart", "frenzy_dial"];

fn on_snowball(run: &RunState) -> bool {
    run.run_rules_version >= SNOWBALL_RELICS_FROM
}

fn is_recast(run: &RunState, id: &str) -> bool {
    run.run_rules_version >= RELICS_DECIDE_FROM && RECAST_AT_109.contains(&id)
}

/// Fusions and awakenings change these factors; the resolve refuses runs holding either (`check_supported`), and
/// this refuses them again so the factor is never silently wrong.
pub fn relic_score_multiplier(run: &RunState) -> Result<f64, String> {
    if !on_snowball(run) {
        return Ok(1.0);
    }
    let non_empty = |key: &str| run.get(key).and_then(Value::as_array).is_some_and(|a| !a.is_empty());
    if non_empty("fusions") || non_empty("awakened") {
        return Err("relic.snowball_fusion_or_awakened".into());
    }
    let element = |suit: &str| nni_value(run.get("elementMatchesThisRun").and_then(|m| m.get(suit)));
    let mut product = 1.0;
    let mut push = |factor: f64| {
        if factor > 1.0 {
            product *= factor;
        }
    };
    for (id, suit) in HEART_SUIT {
        if run.has_relic(id) && !is_recast(run, id) {
            push(1.0 + HEART_STEP * element(suit));
        }
    }
    if run.has_relic("minted_halo") {
        push(1.0 + HALO_CAP.min(HALO_STEP * run.nni("gold")));
    }
    if run.has_relic("frenzy_dial") && !is_recast(run, "frenzy_dial") {
        push(1.0 + DIAL_STEP * run.nni("flurryGrabsThisRun"));
    }
    if run.has_relic("glass_crown") {
        push(1.0 + CROWN_STEP * run.nni("cleanFloorStreak"));
    }
    Ok(product)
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

// ---- the score ----
/// `calculateMatchScore` (`scoring-rules.ts`). Inputs are finite here; `runFiniteNumber` passes them through.
pub fn calculate_match_score(level: f64, current_streak: f64, multiplier: f64) -> f64 {
    let level_offset = (level - 1.0).max(0.0);
    let streak = current_streak.max(0.0);
    let m = if multiplier.is_finite() { multiplier.max(0.0) } else { 1.0 };
    ((20.0 + 5.0 * level_offset + 10.0 * streak) * m).floor()
}

/// `runFiniteFlooredIntegerDelta`.
fn floored_delta(v: f64) -> f64 {
    if v.is_finite() {
        v.floor()
    } else {
        0.0
    }
}

pub fn presentation_penalty(run: &RunState) -> f64 {
    let mut p = 0.0;
    if run.has_mutator("wide_recall") {
        p += 5.0;
    }
    if run.has_mutator("silhouette_twist") {
        p += 5.0;
    }
    if run.has_mutator("distraction_channel") {
        p += 4.0;
    }
    p
}

pub fn shifting_spotlight_match_delta(board: &Board, pair_key: &str) -> f64 {
    let mut d = 0.0;
    if board.str("bountyPairKey") == Some(pair_key) {
        d += SHIFTING_BOUNTY_MATCH_BONUS;
    }
    if board.str("wardPairKey") == Some(pair_key) {
        d -= SHIFTING_WARD_MATCH_PENALTY;
    }
    d
}

pub fn recall_match_bonus(run: &RunState) -> f64 {
    normalize_recall_focus(run.recall_focus) * RECALL_FOCUS_MATCH_SCORE
}

pub struct ScoringSummary {
    pub current_streak: f64,
    pub combo_multiplier: f64,
    pub encore_key: String,
    pub cursed_matched_early: bool,
    pub recall_bonus: f64,
    pub match_score: f64,
    pub total_score: f64,
    pub current_level_score: f64,
    pub best_score: f64,
}

/// `resolveTurnMatchScoringSummary`.
pub fn resolve_turn_match_scoring_summary(
    run: &RunState,
    source_board: &Board,
    resolved_board: &Board,
    matched_pair_key: &str,
    encore_pair_keys: &[String],
    findable_score_bonus: f64,
    chunk_score: f64,
) -> Result<ScoringSummary, String> {
    let stats = normalize_session_stats(&run.stats);
    let stat = |k: &str| nni_value(stats.get(k));
    let current_streak = stat("currentStreak") + 1.0;
    let encore_key = matched_pair_key.to_string();
    let pair_count = |b: &Board| b.rest.get("pairCount").and_then(Value::as_f64);
    let cursed_matched_early = source_board.str("cursedPairKey").is_some_and(|c| !c.is_empty() && c == encore_key)
        && source_board.matched_pairs < pair_count(source_board).unwrap_or(f64::NAN) - 1.0;
    let encore_bonus = if encore_pair_keys.contains(&encore_key) { ENCORE_BONUS_SCORE } else { 0.0 };
    let spotlight_delta = shifting_spotlight_match_delta(source_board, &encore_key);
    let penalty = presentation_penalty(run);
    let recall_bonus = recall_match_bonus(run);
    let pays = combo_pays(run);
    let combo_multiplier = if pays {
        combo_multiplier_for(chain_momentum(current_streak, run_chain_momentum_pairs(run)), pair_count(resolved_board))
    } else {
        1.0
    };
    let match_score_multiplier = run.get("matchScoreMultiplier").and_then(Value::as_f64).unwrap_or(f64::NAN) * combo_multiplier;
    let base = (calculate_match_score(resolved_board.level, if pays { 0.0 } else { current_streak }, match_score_multiplier)
        + nni(recall_bonus)
        + nni(encore_bonus)
        + nni(findable_score_bonus)
        + nni(chunk_score)
        + floored_delta(spotlight_delta)
        - nni(penalty))
        .max(0.0);
    let relic_multiplier = relic_score_multiplier(run)?;
    let match_score = if relic_multiplier > 1.0 { (base * relic_multiplier).floor() } else { base };
    let total_score = stat("totalScore") + match_score;
    let current_level_score = stat("currentLevelScore") + match_score;
    let best_score = stat("bestScore").max(total_score);
    Ok(ScoringSummary { current_streak, combo_multiplier, encore_key, cursed_matched_early, recall_bonus, match_score, total_score, current_level_score, best_score })
}

/// `resolveTurnMatchFollowup`.
pub fn followup_n_back_counter(run: &RunState) -> f64 {
    run.nni("nBackMatchCounter") + 1.0
}

pub struct BoardCleanup {
    pub pinned_tile_ids: Vec<String>,
    pub recall_focus: f64,
    pub recall_matches_this_floor: f64,
    pub recall_bonus_score_this_floor: f64,
    pub forgotten_tile_ids_this_floor: Vec<String>,
}

/// `resolveTurnMatchBoardCleanup`.
pub fn resolve_turn_match_board_cleanup(run: &RunState, matched: &[String], recall_bonus: f64) -> BoardCleanup {
    let forgotten = string_array(run.get("forgottenTileIdsThisFloor"));
    BoardCleanup {
        pinned_tile_ids: string_array(run.get("pinnedTileIds")).into_iter().filter(|id| !matched.contains(id)).collect(),
        recall_focus: normalize_recall_focus(run.recall_focus + 1.0),
        recall_matches_this_floor: run.nni("recallMatchesThisFloor") + 1.0,
        recall_bonus_score_this_floor: run.nni("recallBonusScoreThisFloor") + nni(recall_bonus),
        forgotten_tile_ids_this_floor: forgotten.into_iter().filter(|id| !matched.contains(id)).collect(),
    }
}

/// `selectStickyFingersBlockIndex`. Folded boards are refused before a match is resolved.
pub fn select_sticky_fingers_block_index(run: &RunState, board: &Board, first_matched: &str) -> Option<usize> {
    if !run.has_mutator("sticky_fingers") || crate::powers::count_fully_hidden_pairs(&board.tiles) <= 1 {
        return None;
    }
    let from = board.tile_index(first_matched)?;
    let columns = crate::common::board_columns(board);
    let mut n: Vec<usize> = orthogonal_neighbour_indices(from, columns, board.tiles.len())
        .into_iter()
        .filter(|&i| board.tiles.get(i).is_some_and(|t| t.state == "hidden"))
        .collect();
    n.sort_unstable();
    n.first().copied()
}

pub struct ProgressInput<'a> {
    pub chunk_pairs_broken: f64,
    pub chunk_score: f64,
    pub chunk_tier: &'a str,
    pub chain_after: f64,
    pub chunk_dropped_pairs: f64,
    pub chunk_momentum_pairs: f64,
    pub chunk_ripple_waves: f64,
    pub cursed_matched_early: bool,
    pub findables_claimed_delta: f64,
}

/// `resolveTurnMatchProgress`, as the fields it spreads into the run, in its order.
pub fn resolve_turn_match_progress(run: &RunState, i: &ProgressInput) -> Map<String, Value> {
    let n = |k: &str| run.nni(k);
    let broken = nni(i.chunk_pairs_broken);
    let fever_break = if broken > 0.0 && i.chunk_tier == "fever" { 1.0 } else { 0.0 };
    let dropped = nni(i.chunk_dropped_pairs);
    let cursed_before = run.get("cursedMatchedEarlyThisFloor").is_some_and(crate::state::js_truthy);
    let mut m = Map::new();
    // `run.cursedMatchedEarlyThisFloor || cursedMatchedEarly`: the run's own value when it is truthy.
    m.insert(
        "cursedMatchedEarlyThisFloor".into(),
        if cursed_before { run.get("cursedMatchedEarlyThisFloor").cloned().unwrap() } else { json!(i.cursed_matched_early) },
    );
    m.insert("matchResolutionsThisFloor".into(), json!(n("matchResolutionsThisFloor") + 1.0));
    m.insert("findablesClaimedThisFloor".into(), json!(n("findablesClaimedThisFloor") + nni(i.findables_claimed_delta)));
    m.insert("chunkBreaksThisFloor".into(), json!(n("chunkBreaksThisFloor") + if broken > 0.0 { 1.0 } else { 0.0 }));
    m.insert("chunkPairsBrokenThisFloor".into(), json!(n("chunkPairsBrokenThisFloor") + broken));
    m.insert("chunkScoreThisFloor".into(), json!(n("chunkScoreThisFloor") + nni(i.chunk_score)));
    m.insert("chunkPairsThisChain".into(), json!(n("chunkPairsThisChain") + nni(i.chunk_momentum_pairs)));
    m.insert("feverBreaksThisFloor".into(), json!(n("feverBreaksThisFloor") + fever_break));
    m.insert("bestChainThisFloor".into(), json!(n("bestChainThisFloor").max(nni(i.chain_after))));
    m.insert("feverBreaksThisRun".into(), json!(n("feverBreaksThisRun") + fever_break));
    m.insert("biggestChunkPairs".into(), json!(n("biggestChunkPairs").max(broken)));
    m.insert("bestChainThisRun".into(), json!(n("bestChainThisRun").max(nni(i.chain_after))));
    m.insert("chunkPairsDroppedThisFloor".into(), json!(n("chunkPairsDroppedThisFloor") + dropped));
    m.insert("chunkDropsThisRun".into(), json!(n("chunkDropsThisRun") + if dropped > 0.0 { 1.0 } else { 0.0 }));
    m.insert("bestRippleThisFloor".into(), json!(n("bestRippleThisFloor").max(nni(i.chunk_ripple_waves))));
    m.insert("bestRippleThisRun".into(), json!(n("bestRippleThisRun").max(nni(i.chunk_ripple_waves))));
    m.insert("turnsThisFloor".into(), json!(n("turnsThisFloor") + 1.0));
    m.insert("largestChunkScoreThisFloor".into(), json!(n("largestChunkScoreThisFloor").max(nni(i.chunk_score))));
    m
}

/// `resolveLanternLight`. Folded boards are refused before a match is resolved.
pub fn resolve_lantern_light(board: &Board, matched: &[String], turns_this_floor: f64, run_seed: f64, rules_version: f64, max_lit: f64) -> Vec<String> {
    let columns = crate::common::board_columns(board);
    let mut touching: Vec<usize> = Vec::new();
    for id in matched {
        let Some(index) = board.tile_index(id) else { continue };
        for nb in orthogonal_neighbour_indices(index, columns, board.tiles.len()) {
            if board.tiles.get(nb).is_some_and(|t| t.state == "hidden") && !touching.contains(&nb) {
                touching.push(nb);
            }
        }
    }
    let mut pool = touching;
    pool.sort_unstable();
    let cap = LANTERN_MAX_LIT.min(max_lit.floor()).max(0.0) as usize;
    if cap == 0 {
        return vec![];
    }
    if pool.len() <= cap {
        return pool.iter().map(|&i| board.tiles[i].id.clone()).collect();
    }
    let seed = format!(
        "lantern:{}:{}:{}:{}",
        crate::jsmath::num_to_string(run_seed),
        crate::jsmath::num_to_string(rules_version),
        crate::jsmath::num_to_string(board.level),
        crate::jsmath::num_to_string(turns_this_floor)
    );
    let mut rng = mulberry(hash_string_to_seed(&seed));
    let mut lit = Vec::new();
    while lit.len() < cap && !pool.is_empty() {
        let index = pool.remove(pick_rng_index(&mut rng, pool.len()));
        lit.push(board.tiles[index].id.clone());
    }
    lit
}
