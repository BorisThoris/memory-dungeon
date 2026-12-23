//! `resolveMatchedPair` (`board-turn-transition.ts`): a matched pair from two flips. What it claims, what its pop
//! takes, what it pays, the counters it moves, the realm's answer, the relics' answer, and the floor clear when the
//! board is done. Each piece is the module named after its TS file; this keeps the TS order between them.
//!
//! Fails closed on what the match reads and md-core has not ported: the joker, the Stasis Anchor's lock, the Anchor Chain and the Looking Glass, cash-in, Turncoats,
//! the Moss Heart, and relics outside `MATCH_PORTED_RELICS`.

use serde_json::{json, Map, Value};

use crate::chain_tier_rules::{higher_chain_tier, run_chain_tier};
use crate::chunk_break_rules::chunk_break_momentum_pairs;
use crate::combo_heat_perks::{combo_heat_perks_active, run_combo_heat_perks};
use crate::combo_pay_rules::combo_rung_gold;
use crate::common::add_trait_counts;
use crate::match_claim_rules::derive_match_claim_context;
use crate::match_turn_rules::{
    followup_n_back_counter, resolve_lantern_light, resolve_turn_match_board_cleanup, resolve_turn_match_progress,
    resolve_turn_match_scoring_summary, select_sticky_fingers_block_index, ProgressInput, LANTERN_MAX_LIT,
};
use crate::realm_weather_rules::{apply_realm_turn_to_run, resolve_realm_turn, Outcome, RealmTurnInput};
use crate::relic_pool::{on_pool_match, record_trigger, PoolMatch};
use crate::resolve::{apply_swaps, is_board_complete, odd_card_turn, restless_swaps, rotate_shifting_spotlight};
use crate::run_relic_rules::relic_rank;
use crate::session_stats_rules::normalize_session_stats;
use crate::snowball_relic_rules::count_element_match;
use crate::state::{nni, nni_value, string_array, Board, RunState, Tile};
use crate::turn_match_board_resolution_rules::{resolve_turn_match_board_resolution, sway_suit_of};

/// Relics whose answer to a match is ported (or that do nothing on one): the ready pool relics (their hooks run in
/// `on_pool_match`), the store's four and the Miser's Purse (they act on the bank, the study and the clear), the
/// Hearts (Cinder and Bone through the pool; Tide here; Moss refused below), the Halo and the Crown (score factors).
const MATCH_PORTED_RELICS: &[&str] = &[
    "deep_pockets", "gilded_chain", "long_look", "tallow_candle", "misers_purse", "tide_heart", "moss_heart",
    "minted_halo", "glass_crown", "cinder_heart", "bone_heart", "interest_coin", "gamblers_purse", "frenzy_dial", "second_wind",
    // Its hook never fires: it is held back from `BOARD_POOL_READY` (`relic-pool-board.ts`).
    "spyglass",
];

const MATCH_REFUSED_MUTATORS: [(&str, &str); 0] = [];
const LOOKING_GLASS_EVERY_MATCHES: f64 = 3.0;

/// `lookingGlassSwaps` (`looking-glass-rules.ts`): each cell with its reflection across the board's long side, unless either
/// holds a card that stays.
fn looking_glass_swaps(board: &Board, pinned: &[String], stays: &[String]) -> Vec<(usize, usize)> {
    let count = board.tiles.len();
    let columns = nni_value(board.rest.get("columns")).floor().max(1.0) as usize;
    let left_right = nni_value(board.rest.get("columns")) >= nni_value(board.rest.get("rows"));
    let mut lines: Vec<Vec<usize>> = Vec::new();
    if left_right {
        let mut start = 0;
        while start < count {
            lines.push((start..count.min(start + columns)).collect());
            start += columns;
        }
    } else {
        for column in 0..columns {
            lines.push((column..count).step_by(columns).collect());
        }
    }
    let stay = |i: usize| pinned.contains(&board.tiles[i].id) || stays.contains(&board.tiles[i].id);
    let mut swaps = Vec::new();
    for line in lines {
        if line.len() < 2 {
            continue;
        }
        let (mut i, mut j) = (0, line.len() - 1);
        while i < j {
            let (a, b) = (line[i], line[j]);
            if !stay(a) && !stay(b) {
                swaps.push((a, b));
            }
            i += 1;
            j -= 1;
        }
    }
    swaps
}
const ANCHOR_PATIENCE_MATCHES: f64 = 2.0;
const ANCHOR_BONUS_LINKS: f64 = 1.0;

/// `resolveAnchorAfterMatch` (`n-back-anchor-rules.ts`): (anchor pair key, matched the anchor, matches since it was set).
fn resolve_anchor_after_match(run: &RunState, board: &Board, matched_pair_key: &str) -> (Option<String>, bool, f64) {
    let before = run.get("nBackAnchorPairKey").and_then(Value::as_str).map(str::to_string);
    let anchor_matched = before.as_deref() == Some(matched_pair_key);
    let mut halves: Vec<(String, u32)> = Vec::new();
    for tile in board.tiles.iter().filter(|t| !crate::common::is_singleton_utility_pair_key(&t.pair_key) && t.state == "hidden") {
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1 += 1,
            None => halves.push((tile.pair_key.clone(), 1)),
        }
    }
    // `.sort()`: UTF-16 order, byte order for these ASCII keys.
    let mut candidates: Vec<String> = halves.into_iter().filter(|(_, n)| *n == 2).map(|(k, _)| k).collect();
    candidates.sort();
    let standing = before.as_ref().is_some_and(|k| candidates.contains(k));
    let patience = run.nni("nBackMatchCounter") + 1.0;
    if standing && !anchor_matched && patience < ANCHOR_PATIENCE_MATCHES {
        return (before, anchor_matched, patience);
    }
    let pool: Vec<String> = if candidates.len() > 1 { candidates.into_iter().filter(|k| Some(k) != before.as_ref()).collect() } else { candidates };
    if pool.is_empty() {
        return (None, anchor_matched, 0.0);
    }
    let mut rng = crate::rng::mulberry(crate::rng::hash_string_to_seed(&format!(
        "anchor:{}:{}:{}:{}",
        crate::jsmath::num_to_string(run.run_seed),
        crate::jsmath::num_to_string(run.run_rules_version),
        crate::jsmath::num_to_string(board.level),
        crate::jsmath::num_to_string(run.nni("matchResolutionsThisFloor"))
    )));
    (Some(pool[crate::rng::pick_rng_index(&mut rng, pool.len())].clone()), anchor_matched, 0.0)
}

const RELICS_DECIDE_FROM: f64 = 109.0;
const RELIC_REWORK_FROM: f64 = 110.0;
const RELIC_STREAK_FROM: f64 = 112.0;
const CANDLE_RANKS_FROM: f64 = 77.0;
const TALLOW_CANDLE_MATCHES: f64 = 4.0;
const TALLOW_CANDLE_MATCHES_FROM_112: f64 = 3.0;
const TIDE_HEART_PAIRS_SHOWN: f64 = 1.0;
const HEAVY_MATCH_SCORE: f64 = 35.0;
const CINDER_HEART_MAX_LIT: f64 = 3.0;
const BONE_HEART_SHOWN: f64 = 1.0;
const MOSS_HEART_LIVES: f64 = 2.0;

fn trait_of(tile: &Tile) -> Option<&str> {
    tile.rest.get("tileTraitKind").and_then(Value::as_str)
}

fn check_match_supported(run: &RunState, _board: &Board) -> Result<(), String> {
    crate::common::check_no_depth(run)?;
    let ready: Vec<&str> = crate::relic_pool::READY.iter().map(|(id, _)| *id).collect();
    if let Some(id) = run.relics.iter().find(|id| !ready.contains(&id.as_str()) && !MATCH_PORTED_RELICS.contains(&id.as_str())) {
        return Err(format!("relic.{id}"));
    }
    for (mutator, feature) in MATCH_REFUSED_MUTATORS {
        if run.has_mutator(mutator) {
            return Err(feature.into());
        }
    }
    for id in ["mend_thread", "kinship_knot"] {
        if run.get("relicPoolFloorState").and_then(|s| s.get(id)).and_then(|s| s.get("armed")) == Some(&Value::Bool(true)) {
            return Err(format!("relic_pool.{id}"));
        }
    }
    Ok(())
}

/// `resolveTileTraitEffects` for a match (`tile-trait-rules.ts`): what the pair's traits pay.
struct TraitReward {
    peek_gain: f64,
    score_bonus: f64,
    sticky_block_index: Option<usize>,
    /// `TileTraitInteractionTag`s, in the order the rule pushes them.
    interaction_tags: Vec<&'static str>,
}

/// `collectAdjacentTraitTiles`: trait cards beside the pair, not of it, still on the board, each once.
fn adjacent_trait_tiles<'a>(board: &'a Board, source: &[&Tile]) -> Vec<(usize, &'a Tile)> {
    let columns = crate::common::board_columns(board);
    let mut seen: Vec<&str> = Vec::new();
    let mut out = Vec::new();
    for tile in source {
        let Some(index) = board.tiles.iter().position(|t| t.id == tile.id) else { continue };
        for n in crate::common::orthogonal_neighbour_indices(index, columns, board.tiles.len(), None) {
            let neighbour = &board.tiles[n];
            if source.iter().any(|t| t.id == neighbour.id || t.pair_key == neighbour.pair_key)
                || seen.contains(&neighbour.id.as_str())
                || trait_of(neighbour).is_none()
                || neighbour.state == "matched"
                || neighbour.state == "removed"
            {
                continue;
            }
            seen.push(&neighbour.id);
            out.push((n, neighbour));
        }
    }
    out
}

/// `selectStasisBlockIndex`.
fn stasis_block_index(board: &Board, source: &[&Tile]) -> Option<usize> {
    if crate::powers::count_fully_hidden_pairs(&board.tiles) <= 1 {
        return None;
    }
    adjacent_trait_tiles(board, source)
        .into_iter()
        .filter(|(_, t)| t.state == "hidden" && !source.iter().any(|s| s.pair_key == t.pair_key))
        .map(|(i, _)| i)
        .min()
}

fn match_trait_reward(board: &Board, source: &[&Tile]) -> TraitReward {
    let mut traits: Vec<&str> = Vec::new();
    for t in source.iter().filter_map(|t| trait_of(t)) {
        if !traits.contains(&t) {
            traits.push(t);
        }
    }
    let has = |k: &str| traits.contains(&k);
    let adjacent = adjacent_trait_tiles(board, source);
    let adjacent_has = |k: &str| adjacent.iter().any(|(_, t)| trait_of(t) == Some(k));
    let mut reward = TraitReward {
        peek_gain: if has("echo") { 1.0 } else { 0.0 },
        score_bonus: traits.iter().map(|t| if *t == "heavy" { HEAVY_MATCH_SCORE } else { 0.0 }).sum(),
        sticky_block_index: None,
        interaction_tags: Vec::new(),
    };
    if has("conduit") && !adjacent.is_empty() {
        reward.score_bonus += adjacent.len() as f64 * 12.0;
        reward.interaction_tags.push("conduit:adjacent-score");
        if adjacent_has("echo") {
            // `trait.conduit_echo_peek`: one peek charge, no stack limit.
            reward.peek_gain += 1.0;
            reward.interaction_tags.push("conduit:echo-peek");
        }
        if adjacent_has("stasis") {
            if let Some(index) = stasis_block_index(board, source) {
                reward.sticky_block_index = Some(index);
                reward.score_bonus += 10.0;
            }
            reward.interaction_tags.push("conduit:stasis-lock");
        }
    }
    if has("stasis") {
        reward.sticky_block_index = stasis_block_index(board, source);
        if reward.sticky_block_index.is_some() {
            reward.score_bonus += 10.0;
            reward.interaction_tags.push("stasis:nearby-block");
        }
    }
    reward
}

/// `applyTideHeartMatch` (`relic-streak-rules.ts`).
fn apply_tide_heart_match(run: &mut RunState, suit: Option<&str>) {
    if run.run_rules_version < RELIC_STREAK_FROM || suit != Some("tide") || !run.has_relic("tide_heart") || run.board.is_none() {
        return;
    }
    if run.nni("tideHeartShownThisFloor") >= TIDE_HEART_PAIRS_SHOWN {
        return;
    }
    let lit = string_array(run.get("lanternLitTileIds"));
    let board = run.board.as_ref().unwrap();
    let mut by_pair: Vec<(String, Vec<String>)> = Vec::new();
    for t in &board.tiles {
        if t.suit() != Some("tide") || t.state != "hidden" || lit.contains(&t.id) {
            continue;
        }
        match by_pair.iter_mut().find(|(k, _)| *k == t.pair_key) {
            Some((_, v)) => v.push(t.id.clone()),
            None => by_pair.push((t.pair_key.clone(), vec![t.id.clone()])),
        }
    }
    let pairs: Vec<Vec<String>> = by_pair.into_iter().map(|(_, v)| v).filter(|v| v.len() == 2).collect();
    if pairs.is_empty() {
        return;
    }
    let seed = format!(
        "tide-heart:{}:{}:{}:{}",
        crate::jsmath::num_to_string(run.run_seed),
        crate::jsmath::num_to_string(run.run_rules_version),
        crate::jsmath::num_to_string(board.level),
        crate::jsmath::num_to_string(run.nni("turnsThisFloor"))
    );
    let mut rng = crate::rng::mulberry(crate::rng::hash_string_to_seed(&seed));
    let shown = pairs[crate::rng::pick_rng_index(&mut rng, pairs.len())].clone();
    let mut all = lit;
    all.extend(shown.iter().cloned());
    run.set("lanternLitTileIds", all.into());
    let n = run.nni("tideHeartShownThisFloor") + 1.0;
    run.set("tideHeartShownThisFloor", json!(n));
    let mut t = Map::new();
    t.insert("id".into(), "tide_heart".into());
    t.insert("effect".into(), "reveal".into());
    t.insert("amount".into(), json!(shown.len() as f64));
    t.insert("tileIds".into(), shown.into());
    record_trigger(run, t, None);
}

/// `relicPoolReworks`: the Cinder and Bone Hearts act through the pool from rules 114 (their reworks are ready).
fn pool_reworks(run: &RunState) -> bool {
    run.run_rules_version >= 114.0
}

/// `applyRelicMatch` (`relic-match-rules.ts`): the Hearts answer their element's match.
fn apply_relic_match(before: &RunState, next: &mut RunState, suit: Option<&str>, matched: &[String], candle_lit: &[String]) {
    if before.run_rules_version < RELICS_DECIDE_FROM || next.board.as_ref().map_or(true, is_board_complete) {
        return;
    }
    if !candle_lit.is_empty() {
        let mut t = Map::new();
        t.insert("id".into(), "tallow_candle".into());
        t.insert("effect".into(), "light".into());
        t.insert("amount".into(), json!(candle_lit.len() as f64));
        t.insert("tileIds".into(), candle_lit.to_vec().into());
        record_trigger(next, t, None);
    }
    let board = next.board.clone().unwrap();
    let turns = next.nni("turnsThisFloor");
    let lit_now = |run: &RunState| string_array(run.get("lanternLitTileIds"));
    let light = |run: &mut RunState, id: &str, effect: &str, lit: Vec<String>, fresh: Vec<String>| {
        let mut all = lit;
        all.extend(fresh.iter().cloned());
        run.set("lanternLitTileIds", all.into());
        let mut t = Map::new();
        t.insert("id".into(), id.into());
        t.insert("effect".into(), effect.into());
        t.insert("amount".into(), json!(fresh.len() as f64));
        t.insert("tileIds".into(), fresh.into());
        record_trigger(run, t, None);
    };
    if suit == Some("ember") && next.has_relic("cinder_heart") && !pool_reworks(next) {
        let lit = lit_now(next);
        // `withLitTurned`: the cards already lit count as face up.
        let mut turned = board.clone();
        for tile in turned.tiles.iter_mut() {
            if lit.contains(&tile.id) && tile.state == "hidden" {
                tile.state = "flipped".into();
            }
        }
        let fresh = resolve_lantern_light(&turned, matched, turns, next.run_seed, next.run_rules_version, CINDER_HEART_MAX_LIT);
        if !fresh.is_empty() {
            light(next, "cinder_heart", "light", lit, fresh);
        }
    }
    if suit == Some("bone") && next.has_relic("bone_heart") && !pool_reworks(next) {
        let lit = lit_now(next);
        let mut dark: Vec<String> = board.tiles.iter().filter(|t| t.state == "hidden" && !lit.contains(&t.id)).map(|t| t.id.clone()).collect();
        let seed = format!(
            "bone-heart:{}:{}:{}:{}",
            crate::jsmath::num_to_string(next.run_seed),
            crate::jsmath::num_to_string(next.run_rules_version),
            crate::jsmath::num_to_string(board.level),
            crate::jsmath::num_to_string(turns)
        );
        let mut rng = crate::rng::mulberry(crate::rng::hash_string_to_seed(&seed));
        let mut shown = Vec::new();
        while (shown.len() as f64) < BONE_HEART_SHOWN && !dark.is_empty() {
            let at = crate::rng::pick_rng_index(&mut rng, dark.len());
            shown.push(dark.remove(at));
        }
        if !shown.is_empty() {
            light(next, "bone_heart", "reveal", lit, shown);
        }
    }
    apply_tide_heart_match(next, suit);
    if suit == Some("moss") && next.has_relic("moss_heart") && next.get("missBank").is_some_and(|b| !b.is_null()) && crate::relic_pool::uses_this_floor(next, "moss_heart") < MOSS_HEART_LIVES {
        let cap = crate::miss_bank::miss_bank_cap_plain(next);
        let bank = crate::miss_bank::read_miss_bank(next).unwrap_or_default();
        let left = crate::miss_bank::sum_misses(&crate::miss_bank::normalize_miss_bank(&bank));
        let mut t = Map::new();
        t.insert("id".into(), "moss_heart".into());
        t.insert("effect".into(), "life".into());
        t.insert("amount".into(), json!(1));
        if left < cap {
            let granted = crate::miss_bank::grant_misses(&bank, board.level.max(1.0), 1.0, cap);
            next.set("missBank", crate::miss_bank::miss_bank_value(&granted));
            record_trigger(next, t, None);
            crate::relic_pool::count_use(next, "moss_heart");
        } else if next.run_rules_version >= RELIC_REWORK_FROM {
            let mut held = next.get("relicLivesHeldThisFloor").and_then(Value::as_object).cloned().unwrap_or_default();
            let n = nni_value(held.get("moss_heart")) + 1.0;
            held.insert("moss_heart".into(), json!(n));
            next.set("relicLivesHeldThisFloor", Value::Object(held));
            record_trigger(next, t, None);
            crate::relic_pool::count_use(next, "moss_heart");
        }
    }
}

/// The Tallow Candle's matches a floor (`relic-streak-rules.ts`, `relic-rework-rules.ts`).
fn candle_matches(run: &RunState) -> f64 {
    let rank = relic_rank(run, "tallow_candle");
    if run.run_rules_version >= RELIC_STREAK_FROM {
        if rank > 0.0 { TALLOW_CANDLE_MATCHES_FROM_112 + rank - 1.0 } else { 0.0 }
    } else if run.run_rules_version >= RELIC_REWORK_FROM {
        if rank > 0.0 { TALLOW_CANDLE_MATCHES + rank - 1.0 } else { 0.0 }
    } else if run.run_rules_version >= CANDLE_RANKS_FROM {
        rank
    } else {
        1.0
    }
}

/// `curioItemFor` (`curio-rules.ts`): the item a Curio holds, never the purse twice.
fn curio_item_for(run: &RunState, level: f64) -> &'static str {
    let purse_seen = run.has_relic("misers_purse") || run.nni("misersPurseOffers") > 0.0;
    let rules = run.run_rules_version;
    let all: &[&'static str] = if rules >= 69.0 {
        &["crucible", "storm_glass", "misers_purse", "still_bell"]
    } else if rules >= 68.0 {
        &["crucible", "storm_glass", "misers_purse"]
    } else if rules >= 67.0 {
        &["crucible", "storm_glass"]
    } else {
        &["crucible"]
    };
    let pool: Vec<&'static str> = all.iter().copied().filter(|i| *i != "misers_purse" || !purse_seen).collect();
    let seed = format!(
        "curio-item:{}:{}:{}",
        crate::jsmath::num_to_string(run.run_seed),
        crate::jsmath::num_to_string(level),
        crate::jsmath::num_to_string(run.nni("curiosClaimedThisRun"))
    );
    let mut rng = crate::rng::mulberry(crate::rng::hash_string_to_seed(&seed));
    pool[crate::rng::pick_rng_index(&mut rng, pool.len())]
}

/// `claimCurio` (`curio-rules.ts`).
fn claim_curio(run: &mut RunState, level: f64, pair_key: &str) {
    let item = curio_item_for(run, level);
    let claimed = run.nni("curiosClaimedThisRun");
    run.set("curiosClaimedThisRun", json!(claimed + 1.0));
    let key = format!(
        "curio:{}:{}:{}:{}",
        crate::jsmath::num_to_string(run.run_seed),
        crate::jsmath::num_to_string(level),
        crate::jsmath::num_to_string(claimed),
        pair_key
    );
    run.set("lastCurioDrop", json!({ "key": key, "item": item }));
    let field = match item {
        "crucible" => "crucibleCharges",
        "storm_glass" => "stormGlassCharges",
        "still_bell" => "stillBellCharges",
        _ => "misersPurseOffers",
    };
    let n = run.nni(field) + 1.0;
    run.set(field, json!(n));
}

/// `resolveFindableMatchRewardThroughGameplayCore`: only the Score Glint is paid through the core (+25 score).
fn findable_score(kind: Option<&str>) -> f64 {
    if kind == Some("score_glint") { 25.0 } else { 0.0 }
}

/// `resolveMatchedPair` for two flips (no third card).
pub fn resolve_matched_pair(run: &RunState, source_board: &Board, first: &Tile, second: &Tile, turn: &mut crate::resolve::TurnContext) -> Result<RunState, String> {
    resolve_matched_pair_with_third(run, source_board, first, second, None, false, turn)
}

/// `resolveMatchedPair` with a Triples three's third card, claimed with the other two (`claimThird`).
#[allow(clippy::too_many_arguments)]
pub fn resolve_matched_pair_with_third(
    run: &RunState,
    source_board: &Board,
    first: &Tile,
    second: &Tile,
    third: Option<&str>,
    claim_third: bool,
    turn: &mut crate::resolve::TurnContext,
) -> Result<RunState, String> {
    check_match_supported(run, source_board)?;
    let claim = derive_match_claim_context(first, second);
    let mut claimed_run = run.clone();
    // `consumeWildMatchThroughGameplayCore`: a joker's match spends a wild match while one is left (the core takes it only
    // for the joker and its partner, both face up and a pair).
    if claim.used_wild && run.nni("wildMatchesRemaining") > 0.0 {
        let (wild, paired) = if first.pair_key == crate::common::WILD_PAIR_KEY { (first, second) } else { (second, first) };
        if wild.id != paired.id && wild.pair_key == crate::common::WILD_PAIR_KEY && wild.state == "flipped" && paired.state == "flipped" && crate::flip::tiles_are_pair_match(wild, paired) {
            claimed_run.set("wildMatchesRemaining", json!(run.nni("wildMatchesRemaining") - 1.0));
            turn.wild_match = Some(crate::resolve::WildMatch {
                wild_tile_id: wild.id.clone(),
                paired_tile_id: paired.id.clone(),
                tokens_before: run.nni("wildMatchesRemaining"),
            });
        }
    }
    match claim.claimed_findable_kind.as_deref() {
        Some("meteor_shard") => {
            let n = claimed_run.nni("meteorCharges") + 1.0;
            claimed_run.set("meteorCharges", json!(n));
        }
        Some("curio") => claim_curio(&mut claimed_run, source_board.level, &first.pair_key),
        _ => {}
    }
    let run = &claimed_run;
    // A migrated findable pays what the core pays; any other pays its flat score (`FINDABLE_MATCH_SCORE`).
    let findable_bonus = if claim.claimed_findable_kind.as_deref() == Some("score_glint") { findable_score(Some("score_glint")) } else { claim.findable_score_bonus };
    let resolution = resolve_turn_match_board_resolution(run, source_board, &first.id, &second.id, third, claim_third);
    let board = resolution.board;
    let chunk = resolution.chunk_break;
    let chunk_findable = findable_score(chunk.claimed_findable_kind.as_deref());
    turn.findables.extend(
        [claim.claimed_findable_kind.as_deref(), chunk.claimed_findable_kind.as_deref()].into_iter().flatten().filter(|k| *k == "score_glint").map(str::to_string),
    );
    let traits = match_trait_reward(source_board, &[first, second]);
    turn.trait_interaction_tags.extend(traits.interaction_tags.iter().copied());
    if traits.interaction_tags.contains(&"conduit:echo-peek") {
        turn.conduit_echo_peek = Some(run.nni("peekCharges") + traits.peek_gain - 1.0);
    }
    let peek_gain = traits.peek_gain;
    let trait_score = traits.score_bonus;
    let scoring = resolve_turn_match_scoring_summary(
        run,
        source_board,
        &board,
        &claim.matched_pair_key,
        &turn.encore_pair_keys,
        findable_bonus + trait_score,
        chunk.score + chunk_findable,
    )?;
    let (spun_board, spotlight_nonce) = rotate_shifting_spotlight(run, board.clone());
    let matched_ids = vec![first.id.clone(), second.id.clone()];
    let cleanup = resolve_turn_match_board_cleanup(run, &matched_ids, scoring.recall_bonus);
    let progress = resolve_turn_match_progress(
        run,
        &ProgressInput {
            chunk_pairs_broken: chunk.broken_pair_keys.len() as f64,
            chunk_score: chunk.score + chunk_findable,
            chunk_tier: chunk.tier,
            chain_after: scoring.current_streak,
            chunk_dropped_pairs: chunk.dropped_pair_keys.len() as f64,
            chunk_momentum_pairs: chunk_break_momentum_pairs(&chunk),
            chunk_ripple_waves: chunk.waves,
            cursed_matched_early: scoring.cursed_matched_early,
            findables_claimed_delta: claim.findables_claimed_delta + if chunk.claimed_findable_kind.is_some() { 1.0 } else { 0.0 },
        },
    );
    let turns = nni_value(progress.get("turnsThisFloor"));
    let mut board_after_drift = spun_board.clone();
    let mut drifted = false;
    if run.has_mutator("restless_floor") {
        let swaps = restless_swaps(run, &spun_board, &cleanup.pinned_tile_ids, turns);
        drifted = !swaps.is_empty();
        apply_swaps(&mut board_after_drift, &swaps);
    }
    // The looking glass turns on every third match of the floor, before anything that reads where cards are.
    let glass_turns = run.has_mutator("looking_glass") && {
        let after = nni_value(progress.get("matchResolutionsThisFloor"));
        after > 0.0 && after.floor() % LOOKING_GLASS_EVERY_MATCHES == 0.0
    };
    if glass_turns {
        let mut stays = vec![first.id.clone(), second.id.clone()];
        stays.extend(source_board.tiles.iter().filter(|t| chunk.broken_pair_keys.contains(&t.pair_key)).map(|t| t.id.clone()));
        let swaps = looking_glass_swaps(&board_after_drift, &cleanup.pinned_tile_ids, &stays);
        apply_swaps(&mut board_after_drift, &swaps);
    }
    // The lantern, the Tallow Candle and the combo's afterglow.
    let candle_count = if run.run_rules_version >= RELIC_REWORK_FROM { run.nni("matchResolutionsThisFloor") } else { nni(source_board.matched_pairs) };
    let candle_lit = run.has_relic("tallow_candle") && candle_count < candle_matches(run);
    let heat = run_combo_heat_perks(run);
    let lantern_lights = run.has_mutator("lantern_light") || candle_lit;
    let lantern_max = if lantern_lights { LANTERN_MAX_LIT } else { heat.afterglow };
    let lantern_lit = if lantern_max > 0.0 {
        resolve_lantern_light(&board_after_drift, &matched_ids, turns, run.run_seed, run.run_rules_version, lantern_max)
    } else {
        vec![]
    };
    // The realm answers: the sway's pairs by suit, and the group that casts.
    let mut pairs_by_suit: Vec<(String, f64)> = Vec::new();
    let mut sway_pairs = vec![first.pair_key.clone()];
    sway_pairs.extend(chunk.broken_pair_keys.iter().cloned());
    for key in &sway_pairs {
        if let Some(suit) = sway_suit_of(source_board.tiles.iter().find(|t| &t.pair_key == key)) {
            match pairs_by_suit.iter_mut().find(|(s, _)| s == suit) {
                Some((_, n)) => *n += 1.0,
                None => pairs_by_suit.push((suit.to_string(), 1.0)),
            }
        }
    }
    let group_tile_ids: Vec<String> = source_board.tiles.iter().filter(|t| sway_pairs.contains(&t.pair_key)).map(|t| t.id.clone()).collect();
    let realm = resolve_realm_turn(RealmTurnInput {
        run,
        board: board_after_drift,
        outcome: Outcome::Match,
        tile_ids: matched_ids.clone(),
        source_tiles: vec![first.clone(), second.clone()],
        turns_this_floor: turns,
        pinned_tile_ids: cleanup.pinned_tile_ids.clone(),
        pairs_by_suit: pairs_by_suit.clone(),
        group_tile_ids,
    })?;
    let board_after_realm = realm.board.clone();
    let stats = normalize_session_stats(&run.stats);
    let anchor = if run.has_mutator("n_back_anchor") { Some(resolve_anchor_after_match(run, &board_after_realm, &first.pair_key)) } else { None };
    let anchor_matched = anchor.as_ref().is_some_and(|a| a.1);
    let streak_after = nni(scoring.current_streak) + if anchor_matched { ANCHOR_BONUS_LINKS } else { 0.0 };

    let mut next = run.clone();
    next.status = "playing".into();
    next.board = Some(board_after_realm.clone());
    next.set("shiftingSpotlightNonce", spotlight_nonce);
    next.set("restlessDriftsThisFloor", json!(run.nni("restlessDriftsThisFloor") + if drifted { 1.0 } else { 0.0 }));
    next.set("lookingGlassTurnsThisFloor", json!(run.nni("lookingGlassTurnsThisFloor") + if glass_turns { 1.0 } else { 0.0 }));
    // Lantern of Recall: what was lit stays lit for the floor, the new light added to it.
    if crate::common::has_evolution(run, "lantern_of_recall") {
        let kept: Vec<String> = crate::common::uniq(string_array(run.get("lanternLitTileIds")).into_iter().chain(lantern_lit.iter().cloned()))
            .into_iter()
            .filter(|id| board_after_realm.tiles.iter().any(|t| t.id == *id && t.state == "hidden"))
            .collect();
        next.set("lanternLitTileIds", kept.into());
    } else {
        next.set("lanternLitTileIds", lantern_lit.clone().into());
    }
    next.set("lanternLightsThisFloor", json!(run.nni("lanternLightsThisFloor") + if lantern_lights && !lantern_lit.is_empty() { 1.0 } else { 0.0 }));
    next.set("heatPerkTurnsThisFloor", json!(run.nni("heatPerkTurnsThisFloor") + if combo_heat_perks_active(&heat) { 1.0 } else { 0.0 }));
    next.set("wildMatchesRemaining", json!(run.nni("wildMatchesRemaining")));
    if claim.used_wild {
        next.set("powersUsedThisRun", json!(true));
    }
    next.set("peekCharges", json!(run.nni("peekCharges") + peek_gain));
    next.set("shuffleCharges", json!(run.nni("shuffleCharges")));
    next.set("regionShuffleCharges", json!(run.nni("regionShuffleCharges")));
    next.set("flashPairCharges", json!(run.nni("flashPairCharges")));
    next.set("nBackMatchCounter", json!(anchor.as_ref().map_or_else(|| followup_n_back_counter(run), |a| a.2)));
    next.set("nBackAnchorPairKey", anchor.as_ref().and_then(|a| a.0.clone()).map_or(Value::Null, Value::from));
    next.set("anchorClaimsThisFloor", json!(run.nni("anchorClaimsThisFloor") + if anchor_matched { 1.0 } else { 0.0 }));
    let mut keys = string_array(run.get("matchedPairKeysThisRun"));
    keys.push(scoring.encore_key.clone());
    next.set("matchedPairKeysThisRun", keys.into());
    if let Some(counts) = count_element_match(run, first.suit()) {
        next.set("elementMatchesThisRun", counts);
    }
    next.set("pinnedTileIds", cleanup.pinned_tile_ids.clone().into());
    next.recall_focus = cleanup.recall_focus;
    next.set("recallMatchesThisFloor", json!(cleanup.recall_matches_this_floor));
    next.set("recallBonusScoreThisFloor", json!(cleanup.recall_bonus_score_this_floor));
    next.set("forgottenTileIdsThisFloor", cleanup.forgotten_tile_ids_this_floor.clone().into());
    next.sticky_block_index = traits
        .sticky_block_index
        .or_else(|| select_sticky_fingers_block_index(run, &board_after_realm, &first.id))
        .map(|i| i as f64);
    for (k, v) in progress.iter() {
        next.set(k, v.clone());
    }
    let mut next_stats = stats.clone();
    next_stats.insert("totalScore".into(), json!(nni(scoring.total_score)));
    next_stats.insert("currentLevelScore".into(), json!(nni(scoring.current_level_score)));
    next_stats.insert("bestScore".into(), json!(nni(scoring.best_score).max(nni(scoring.total_score))));
    next_stats.insert("matchesFound".into(), json!(nni_value(stats.get("matchesFound")) + 1.0));
    next_stats.insert("currentStreak".into(), json!(streak_after));
    next_stats.insert("bestStreak".into(), json!(nni_value(stats.get("bestStreak")).max(streak_after)));
    next_stats.insert("highestLevel".into(), json!(nni_value(stats.get("highestLevel")).max(nni(board.level))));
    next_stats.insert("tileTraitMatches".into(), add_trait_counts(stats.get("tileTraitMatches"), &[first, second]));
    next.stats = Value::Object(next_stats);
    next.timer_state = crate::common::clear_resolve_state(run);

    // The Gilded Heart: a match of a held Heart's element pays gold.
    let heart_gold = crate::snowball_relic_rules::heart_gold_for(run, first.suit());
    if heart_gold > 0.0 {
        let gold = next.nni("gold") + heart_gold;
        next.set("gold", json!(gold));
    }
    // The combo pays a rung reached in gold (`combo-pay-rules.ts`).
    let rung_gold = combo_rung_gold(run, &next);
    if rung_gold > 0.0 {
        let gold = next.nni("gold") + rung_gold;
        next.set("gold", json!(gold));
        next.set("comboRungGold", json!(run.nni("comboRungGold") + rung_gold));
    }
    // Cash in: the multiplier's share and the rung gold wait in the pot.
    if crate::combo_cash_in_rules::active(run) {
        crate::combo_cash_in_rules::pot_match(run, &mut next, scoring.match_score, scoring.combo_multiplier, rung_gold);
    }
    let snapshot = next.clone();
    apply_realm_turn_to_run(&snapshot, &realm, &mut next);
    if let Some(board) = next.board.clone() {
        // The Colossus takes the turn last (`colossus-rules.ts`); from rules 107 a hit at Fever lands twice.
        let blows = crate::combo_pay_rules::combo_colossus_blows(&next);
        let turn = crate::colossus_rules::resolve_colossus_turn(board, Some(&pairs_by_suit), turns, blows);
        crate::colossus_rules::apply_colossus_turn_to_run(&mut next, turn);
        odd_card_turn(&mut next, turns);
    }
    let shown = run_chain_tier(&next);
    let peak_floor = higher_chain_tier(run.get("peakChainTierThisFloor").and_then(Value::as_str), Some(shown));
    let peak_run = higher_chain_tier(run.get("peakChainTierThisRun").and_then(Value::as_str), Some(shown));
    next.set("peakChainTierThisFloor", json!(peak_floor));
    next.set("peakChainTierThisRun", json!(peak_run));
    // `releaseStrandedStasisBlock`.
    if next.sticky_block_index.is_some() && next.board.as_ref().is_some_and(|b| crate::powers::count_fully_hidden_pairs(&b.tiles) <= 1) {
        next.sticky_block_index = None;
    }
    let candle_lit_ids: Vec<String> = if candle_lit && !run.has_mutator("lantern_light") { lantern_lit.clone() } else { vec![] };
    apply_relic_match(run, &mut next, first.suit(), &matched_ids, &candle_lit_ids);
    let clears = is_board_complete(next.board.as_ref().unwrap_or(&spun_board));
    on_pool_match(run, &mut next, &PoolMatch { tiles: [first, second], clears, pop_pairs: chunk.broken_pair_keys.len() as f64 })?;
    // `onPoolStasisLock`: the Stasis Anchor shows the card a match locked, until the next flip; a lock released as
    // stranded shows nothing.
    if let Some(locked) = traits.sticky_block_index {
        if crate::relic_pool::live(run).contains(&"stasis_anchor") && next.sticky_block_index == Some(locked as f64) {
            let id = next.board.as_ref().and_then(|b| b.tiles.get(locked)).filter(|t| t.state == "hidden").map(|t| t.id.clone());
            if let Some(id) = id {
                crate::relic_pool::light_cards(&mut next, "stasis_anchor", &[id], "reveal");
            }
        }
    }
    let completion = next.board.clone().unwrap_or(spun_board);
    if is_board_complete(&completion) {
        return crate::floor_clear_transition::finalize_level(&next, &completion);
    }
    Ok(next)
}
