//! `turn-match-board-resolution-rules.ts`: the board after a match, the pair claimed and the chunk break run.
//!
//! Entry point: `resolve_turn_match_board_resolution(run: &RunState, board: &Board, first_id: &str, second_id: &str,
//! third_id: Option<&str>, claim_third: bool) -> TurnMatchBoardResolution` [`resolveTurnMatchBoardResolution`];
//! `.board` is the board after the break, `.chunk_break` the break (`ChunkBreakResult`).
//! Also `sway_suit_of(tile: Option<&Tile>) -> Option<&str>` [`swaySuitOf`, `realm-sway-rules.ts`].

use crate::chain_tier_rules::{chain_momentum, run_chain_momentum_pairs, run_ladder_chain};
use crate::chunk_break_rules::{resolve_chunk_break, ChunkBreakInput, ChunkBreakResult};
use crate::element_resonance_rules::{element_pop_spec, PopSpec};
use crate::match_claim_rules::create_matched_pair_claim_board;
use crate::state::{js_truthy, Board, RunState, Tile};
use crate::tile_identity::{is_singleton_utility_pair_key, is_wild_pair_key};

pub struct TurnMatchBoardResolution {
    pub board: Board,
    pub chunk_break: ChunkBreakResult,
}

/// `swaySuitOf` (`realm-sway-rules.ts`): an elemental card's suit; the joker and singletons have none.
pub fn sway_suit_of(tile: Option<&Tile>) -> Option<&str> {
    let tile = tile?;
    let suit = tile.suit().filter(|s| !s.is_empty())?;
    (!is_singleton_utility_pair_key(&tile.pair_key) && !is_wild_pair_key(&tile.pair_key)).then_some(suit)
}

/// `resolveTurnMatchBoardResolution`.
pub fn resolve_turn_match_board_resolution(
    run: &RunState,
    board: &Board,
    first_id: &str,
    second_id: &str,
    third_id: Option<&str>,
    claim_third: bool,
) -> TurnMatchBoardResolution {
    let claimed = create_matched_pair_claim_board(board, first_id, second_id, third_id, claim_third);
    let first = board.tile(first_id);
    let second = board.tile(second_id);
    let matched_suit = match (first, second) {
        (Some(f), Some(s)) if f.pair_key == s.pair_key => sway_suit_of(Some(f)),
        _ => None,
    };
    let matched: Vec<String> = match (claim_third, third_id) {
        (true, Some(third)) => vec![first_id.into(), second_id.into(), third.into()],
        _ => vec![first_id.into(), second_id.into()],
    };
    // The Hold (`hold-rules.ts`): a held match keeps its pop for the release.
    let spec = if run.get("holding").is_some_and(js_truthy) { PopSpec::Nothing } else { element_pop_spec(run, matched_suit) };
    let chunk_break = resolve_chunk_break(&ChunkBreakInput {
        board: &claimed,
        run,
        matched_tile_ids: &matched,
        chain: chain_momentum(run_ladder_chain(run) + 1.0, run_chain_momentum_pairs(run)),
        spec,
    });
    TurnMatchBoardResolution { board: chunk_break.board.clone(), chunk_break }
}
