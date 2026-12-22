//! `board-turn-event-facts.ts`: what a resolved turn looked like, for the event the announcer and the floaters read.

use serde_json::{json, Map, Value};

use crate::chain_tier_rules::run_chain_tier;
use crate::session_stats_rules::normalize_session_stats;
use crate::state::{nni, nni_value, string_array, Board, RunState};

const TRAIT_KINDS: [&str; 4] = ["echo", "heavy", "conduit", "stasis"];

/// `getSafeBoardColumns`.
pub fn safe_board_columns(board: &Board) -> usize {
    match board.rest.get("columns").and_then(Value::as_f64) {
        Some(columns) => nni(columns).max(1.0) as usize,
        None => 1,
    }
}

/// `selectGambitMatchedPair`: the two of a Gambit's three that are a pair.
fn gambit_matched_pair(board: &Board) -> Option<[String; 2]> {
    let [a, b, c] = &board.flipped_tile_ids[..] else { return None };
    let triples = string_array(board.rest.get("tripleKeys"));
    let (ta, tb, tc) = (board.tile(a)?, board.tile(b)?, board.tile(c)?);
    [(ta, tb), (ta, tc), (tb, tc)]
        .into_iter()
        .find(|(x, y)| crate::flip::tiles_are_pair_match(x, y) && !triples.contains(&x.pair_key) && !triples.contains(&y.pair_key))
        .map(|(x, y)| [x.id.clone(), y.id.clone()])
}

/// `chunkStyleFacts`: the widest pair the pop took, pairs it took from another suit, whether the match's suit is gone, and
/// how many waves it ran.
fn chunk_style(before: &RunState, after: &RunState, flipped: &[String]) -> (f64, f64, bool, f64) {
    let none = (0.0, 0.0, false, 0.0);
    let (Some(board), Some(old)) = (&after.board, &before.board) else { return none };
    let columns = safe_board_columns(board);
    let hidden_before: std::collections::HashSet<&str> = old.tiles.iter().filter(|t| t.state == "hidden").map(|t| t.id.as_str()).collect();
    let mut by_pair: Vec<(&str, Vec<usize>)> = Vec::new();
    let mut last_wave = 0.0f64;
    for (index, tile) in board.tiles.iter().enumerate() {
        if tile.state != "removed" || tile.rest.get("brokenByChunk") != Some(&Value::Bool(true)) || !hidden_before.contains(tile.id.as_str()) {
            continue;
        }
        last_wave = last_wave.max(nni_value(tile.rest.get("brokenAtWave")));
        match by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some((_, cells)) => cells.push(index),
            None => by_pair.push((&tile.pair_key, vec![index])),
        }
    }
    if by_pair.is_empty() {
        return none;
    }
    let suit = flipped.iter().find_map(|id| old.tile(id).and_then(|t| t.suit()));
    let (mut span, mut bridged) = (0usize, 0.0);
    for (_, cells) in &by_pair {
        if let [a, b] = cells[..] {
            span = span.max((a / columns).abs_diff(b / columns) + (a % columns).abs_diff(b % columns));
        }
        if let (Some(matched), Some(own)) = (suit, board.tiles[cells[0]].suit()) {
            if own != matched {
                bridged += 1.0;
            }
        }
    }
    let cleared = suit.is_some() && !board.tiles.iter().any(|t| t.state == "hidden" && t.suit() == suit);
    (span as f64, bridged, cleared, last_wave + 1.0)
}

/// `getBoardTurnAnnouncementFacts`.
pub fn board_turn_announcement_facts(before: &RunState, after: &RunState) -> Map<String, Value> {
    let (old, new) = (normalize_session_stats(&before.stats), normalize_session_stats(&after.stats));
    let flipped = before.board.as_ref().map(|b| b.flipped_tile_ids.clone()).unwrap_or_default();
    let matched = nni_value(new.get("matchesFound")) > nni_value(old.get("matchesFound"));
    let anchor = match (&before.board, matched, flipped.len()) {
        (Some(board), true, 3) => gambit_matched_pair(board).map_or_else(|| flipped.clone(), |pair| pair.to_vec()),
        _ => flipped.clone(),
    };
    let (span, bridged, suit_cleared, waves) = chunk_style(before, after, &flipped);
    let grew = |key: &str| after.nni(key) > before.nni(key);
    let mut facts = Map::new();
    let mut put = |key: &str, value: Value| {
        facts.insert(key.to_string(), value);
    };
    put("anchorTileIds", json!(anchor));
    put("level", json!(before.board.as_ref().map_or(0.0, |b| nni(b.level))));
    for (name, field) in [("currentStreak", "currentStreak"), ("mismatches", "mismatches")] {
        put(&format!("{name}Before"), json!(nni_value(old.get(field))));
        put(&format!("{name}After"), json!(nni_value(new.get(field))));
    }
    for (name, field) in [
        ("findablesClaimed", "findablesClaimedThisFloor"),
        ("findablesTotal", "findablesTotalThisFloor"),
        ("chunkBreaks", "chunkBreaksThisFloor"),
        ("chunkPairsBroken", "chunkPairsBrokenThisFloor"),
        ("magpieThefts", "magpieTheftsThisFloor"),
        ("restlessDrifts", "restlessDriftsThisFloor"),
        ("skittishFlinches", "skittishFlinchesThisFloor"),
        ("anchorClaims", "anchorClaimsThisFloor"),
        ("shuffleCharges", "shuffleCharges"),
        ("regionShuffleCharges", "regionShuffleCharges"),
    ] {
        put(&format!("{name}Before"), json!(before.nni(field)));
        put(&format!("{name}After"), json!(after.nni(field)));
    }
    put("chainAfter", json!(crate::common::stat(after, "currentStreak")));
    put("chainTierAfter", json!(run_chain_tier(after)));
    put("chainTierBefore", json!(run_chain_tier(before)));
    put("chunkPartnerSpanMax", json!(span));
    put("chunkBridgedPairs", json!(bridged));
    put("chunkSuitCleared", json!(suit_cleared));
    put("chunkRippleWaves", json!(waves));
    put("chunkDroppedPairs", json!((after.nni("chunkPairsDroppedThisFloor") - before.nni("chunkPairsDroppedThisFloor")).max(0.0)));
    let anchor_key = |run: &RunState| run.get("nBackAnchorPairKey").filter(|v| !v.is_null()).cloned();
    put("anchorMoved", json!(anchor_key(after).is_some() && anchor_key(after) != anchor_key(before)));
    let glass = after.board.as_ref().filter(|_| grew("lookingGlassTurnsThisFloor")).map(|board| {
        let side = |key: &str| board.rest.get(key).and_then(Value::as_f64).unwrap_or(0.0);
        if side("columns") >= side("rows") { "left_right" } else { "top_bottom" }
    });
    put("lookingGlassTurned", json!(glass));
    let lit = grew("lanternLightsThisFloor") || grew("heatPerkTurnsThisFloor");
    put("lanternLitCount", json!(if lit { string_array(after.get("lanternLitTileIds")).len() } else { 0 }));
    let traits: Vec<&str> = TRAIT_KINDS
        .into_iter()
        .filter(|kind| {
            before.board.as_ref().is_some_and(|b| {
                flipped.iter().any(|id| b.tile(id).and_then(|t| t.rest.get("tileTraitKind")).and_then(Value::as_str) == Some(*kind))
            })
        })
        .collect();
    put("matchedTraitKinds", json!(traits));
    put("stickyBlockIndexBefore", json!(before.sticky_block_index));
    put("stickyBlockIndexAfter", json!(after.sticky_block_index));
    put("matchedPairsBefore", json!(before.board.as_ref().map_or(0.0, |b| nni(b.matched_pairs))));
    put("matchedPairsAfter", json!(after.board.as_ref().map_or(0.0, |b| nni(b.matched_pairs))));
    let pairs = |run: &RunState| run.board.as_ref().and_then(|b| b.rest.get("pairCount")).filter(|v| !v.is_null()).cloned();
    put("pairTotal", json!(nni_value(pairs(after).or_else(|| pairs(before)).as_ref())));
    facts
}
