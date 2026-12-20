//! `floor-par.ts`: the turns a floor is expected to take (`parTurnsForBoard`) and the turns it took.

use serde_json::Value;

use crate::pair_curve::pairs_for_floor;
use crate::state::{nni, Board, RunState};
use crate::tile_suit_rules::TILE_SUITS;

const PAR_TURNS_PER_PAIR: f64 = 0.72;
const PAR_FLAT_RATE_PAIRS: f64 = 13.0;
const PAR_RATE_RISE_PER_PAIR: f64 = 0.025;
const PAR_MISS_ALLOWANCE: f64 = 1.0;
const PAR_NARROW_PALETTE_RATE_FACTOR: f64 = 1.0;
const PAR_NARROW_PALETTE_SUITS: f64 = 2.0;
const PAR_OPENING_FLOORS: f64 = 6.0;
const PAR_OPENING_ALLOWANCE: f64 = 2.0;

/// `boardPaletteWidth` (`tile-suit-rules.ts`): the elements the board's cards wear, or all of them.
pub fn board_palette_width(board: Option<&Board>) -> f64 {
    let Some(board) = board else { return TILE_SUITS.len() as f64 };
    let mut suits: Vec<&str> = Vec::new();
    for tile in &board.tiles {
        if let Some(suit) = tile.suit() {
            if !suits.contains(&suit) {
                suits.push(suit);
            }
        }
    }
    if suits.is_empty() { TILE_SUITS.len() as f64 } else { suits.len() as f64 }
}

fn par_palette_rate_factor(suits: f64) -> f64 {
    let floored = nni(suits).floor();
    let palette = 1f64.max((TILE_SUITS.len() as f64).min(if floored == 0.0 { 1.0 } else { floored }));
    if palette <= PAR_NARROW_PALETTE_SUITS { PAR_NARROW_PALETTE_RATE_FACTOR } else { 1.0 }
}

fn par_rate_for_pairs(pairs: f64, suits: f64) -> f64 {
    (PAR_TURNS_PER_PAIR + PAR_RATE_RISE_PER_PAIR * 0f64.max(nni(pairs) - PAR_FLAT_RATE_PAIRS)) * par_palette_rate_factor(suits)
}

/// `parOpeningPairs`: `pairsForFloor(PAR_OPENING_FLOORS)` at its default rules version (60).
fn par_opening_pairs() -> f64 {
    pairs_for_floor(PAR_OPENING_FLOORS, 60.0)
}

fn par_opening_allowance_for_pairs(pairs: f64) -> f64 {
    if nni(pairs) <= par_opening_pairs() { PAR_OPENING_ALLOWANCE } else { 0.0 }
}

fn par_turns_from_rate(count: f64, palette: f64) -> f64 {
    count.min(1f64.max((count * par_rate_for_pairs(count, palette)).ceil() + PAR_MISS_ALLOWANCE + par_opening_allowance_for_pairs(count)))
}

/// `parTurnsForFloor`.
pub fn par_turns_for_floor(pairs: f64, suits: f64) -> f64 {
    let count = nni(pairs);
    if count == 0.0 {
        return 1.0;
    }
    let opening_edge = par_opening_pairs();
    if count <= opening_edge {
        par_turns_from_rate(count, suits)
    } else {
        par_turns_from_rate(count, suits).max(par_turns_from_rate(opening_edge, suits))
    }
}

/// `parTurnsForBoard`: `board.pairCount ?? 0` (a non-number pair count reads as the TS would, through `nni`).
pub fn par_turns_for_board(board: Option<&Board>) -> f64 {
    let pairs = board.and_then(|b| b.rest.get("pairCount")).and_then(Value::as_f64).unwrap_or(0.0);
    par_turns_for_floor(pairs, board_palette_width(board))
}

/// `turnsTakenThisFloor`.
pub fn turns_taken_this_floor(run: &RunState) -> f64 {
    run.nni("turnsThisFloor")
}
