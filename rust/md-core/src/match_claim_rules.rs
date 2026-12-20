//! `match-claim-rules.ts`: what a matched pair claims, and the board with it claimed.
//!
//! Entry points:
//! - `derive_match_claim_context(first: &Tile, second: &Tile) -> MatchClaimContext` [`deriveMatchClaimContext`]
//! - `wild_stand_in_partner_id(board: &Board, first_id: &str, second_id: &str) -> Option<String>` [`wildStandInPartnerId`]
//! - `create_matched_pair_claim_board(board: &Board, first_id: &str, second_id: &str, third_id: Option<&str>,
//!   claim_third: bool) -> Board` [`createMatchedPairClaimBoard`]

use serde_json::Value;

use crate::state::{nni, Board, Tile};
use crate::tile_identity::is_wild_pair_key;

#[derive(Clone, Debug, PartialEq)]
pub struct MatchClaimContext {
    pub claimed_findable_kind: Option<String>,
    pub findable_score_bonus: f64,
    pub findables_claimed_delta: f64,
    pub matched_pair_key: String,
    pub used_wild: bool,
}

/// `FINDABLE_MATCH_SCORE` (`contracts.ts`).
pub fn findable_match_score(kind: &str) -> f64 {
    match kind {
        "score_glint" => 25.0,
        _ => 0.0,
    }
}

fn findable_kind(tile: &Tile) -> Option<&str> {
    tile.rest.get("findableKind").and_then(Value::as_str)
}

/// `deriveMatchClaimContext`.
pub fn derive_match_claim_context(first: &Tile, second: &Tile) -> MatchClaimContext {
    let claimed = findable_kind(first).or_else(|| findable_kind(second)).map(str::to_string);
    let matched_pair_key = if is_wild_pair_key(&first.pair_key) { second.pair_key.clone() } else { first.pair_key.clone() };
    MatchClaimContext {
        findable_score_bonus: claimed.as_deref().map(findable_match_score).unwrap_or(0.0),
        findables_claimed_delta: if claimed.is_some() { 1.0 } else { 0.0 },
        claimed_findable_kind: claimed,
        matched_pair_key,
        used_wild: is_wild_pair_key(&first.pair_key) || is_wild_pair_key(&second.pair_key),
    }
}

/// `wildStandInPartnerIds`: every card the joker stands in for.
fn wild_stand_in_partner_ids(board: &Board, first_id: &str, second_id: &str) -> Vec<String> {
    let (Some(first), Some(second)) = (board.tile(first_id), board.tile(second_id)) else { return Vec::new() };
    if is_wild_pair_key(&first.pair_key) == is_wild_pair_key(&second.pair_key) {
        return Vec::new();
    }
    let real = if is_wild_pair_key(&first.pair_key) { second } else { first };
    board
        .tiles
        .iter()
        .filter(|t| t.pair_key == real.pair_key && t.id != real.id && t.state != "matched" && t.state != "removed")
        .map(|t| t.id.clone())
        .collect()
}

/// `wildStandInPartnerId`.
pub fn wild_stand_in_partner_id(board: &Board, first_id: &str, second_id: &str) -> Option<String> {
    wild_stand_in_partner_ids(board, first_id, second_id).into_iter().next()
}

/// `hideTileAfterTurn` (`tile-state-rules.ts`).
pub fn hide_tile_after_turn(tile: &mut Tile) {
    if tile.state != "matched" && tile.state != "removed" {
        tile.state = "hidden".into();
    }
}

/// `createMatchedPairClaimBoard`.
pub fn create_matched_pair_claim_board(board: &Board, first_id: &str, second_id: &str, third_id: Option<&str>, claim_third: bool) -> Board {
    let mut claimed: Vec<String> = vec![first_id.to_string(), second_id.to_string()];
    claimed.extend(wild_stand_in_partner_ids(board, first_id, second_id));
    if claim_third {
        if let Some(third) = third_id {
            claimed.push(third.to_string());
        }
    }
    let mut next = board.clone();
    next.flipped_tile_ids = Vec::new();
    next.matched_pairs = nni(board.matched_pairs) + 1.0;
    for tile in &mut next.tiles {
        if claimed.contains(&tile.id) {
            tile.state = "matched".into();
            // `findableKind: undefined`: gone from the JSON.
            tile.rest.shift_remove("findableKind");
        } else if third_id == Some(tile.id.as_str()) {
            hide_tile_after_turn(tile);
        }
    }
    next
}
