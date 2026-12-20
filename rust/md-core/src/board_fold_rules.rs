//! `board-fold-rules.ts`: the Fold, a wall down the middle with a doorway, and its suit lean.

use serde_json::{json, Value};

use crate::board_tile_generation_rules::is_singleton_utility_pair_key;
use crate::descent_length_rules::content_floor;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::Board;

pub const FOLD_RULES_FROM: f64 = 71.0;
pub const FOLD_FROM_FLOOR: f64 = 13.0;
pub const FOLD_CYCLE_FLOORS: [f64; 2] = [4.0, 11.0];
pub const FOLD_SUIT_LEAN: f64 = 0.7;

fn num(board: &Board, key: &str) -> Option<f64> {
    board.rest.get(key).and_then(Value::as_f64)
}

/// `isFoldFloor`.
pub fn is_fold_floor(board: &Board, rules: f64) -> bool {
    let columns = num(board, "columns").unwrap_or(f64::NAN);
    let rows = num(board, "rows").unwrap_or(f64::NAN);
    (rules >= 81.0 && board.str("floorArchetypeId") == Some("keeper_hall") && columns >= 4.0 && rows >= 2.0)
        || (rules >= FOLD_RULES_FROM
            && content_floor(board) >= FOLD_FROM_FLOOR
            && board.str("floorTag") != Some("boss")
            && num(board, "cycleFloor").is_some_and(|c| FOLD_CYCLE_FLOORS.contains(&c))
            && columns >= 4.0
            && rows >= 2.0)
}

/// `foldBoard`.
pub fn fold_board(board: Board, run_seed: f64, rules: f64) -> Board {
    if !is_fold_floor(&board, rules) {
        return board;
    }
    let columns = num(&board, "columns").unwrap_or(1.0);
    let rows = num(&board, "rows").unwrap_or(1.0);
    let after_column = (columns / 2.0).floor() - 1.0;
    let middle = (rows / 2.0).floor();
    let door_rows = if rows >= 3.0 { json!([middle - 1.0, middle]) } else { json!([middle]) };
    let mut folded = board.clone();
    folded.rest.insert("fold".into(), json!({ "afterColumn": after_column, "doorRows": door_rows }));
    let mut counts: Vec<(String, usize)> = Vec::new();
    for tile in &board.tiles {
        let Some(suit) = tile.suit() else { continue };
        if suit.is_empty() || is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        match counts.iter_mut().find(|(s, _)| s == suit) {
            Some(entry) => entry.1 += 1,
            None => counts.push((suit.to_string(), 1)),
        }
    }
    counts.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    if counts.len() < 2 {
        return folded;
    }
    let wants = |suit: &str| counts.iter().position(|(s, _)| s == suit).map(|i| i % 2);
    let cols = columns.floor().max(1.0) as usize;
    let room_of = |index: usize| -> usize { if (index % cols) as f64 > after_column { 1 } else { 0 } };
    let misplaced = |room: usize| -> Vec<usize> {
        board
            .tiles
            .iter()
            .enumerate()
            .filter(|(index, tile)| {
                tile.state == "hidden"
                    && tile.suit().is_some_and(|s| !s.is_empty())
                    && !is_singleton_utility_pair_key(&tile.pair_key)
                    && room_of(*index) == room
                    && wants(tile.suit().unwrap_or("")) != Some(room)
            })
            .map(|(index, _)| index)
            .collect()
    };
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "fold:{}:{}:{}",
        num_to_string(run_seed),
        num_to_string(rules),
        num_to_string(board.level)
    )));
    let mut shuffled = |cells: Vec<usize>| -> Vec<usize> {
        let mut out = cells;
        let mut i = out.len();
        while i > 1 {
            i -= 1;
            let j = pick_rng_index(&mut rng, i + 1);
            out.swap(i, j);
        }
        out
    };
    let left = shuffled(misplaced(0));
    let right = shuffled(misplaced(1));
    let trades = (left.len().min(right.len()) as f64 * FOLD_SUIT_LEAN).floor() as usize;
    for i in 0..trades {
        folded.tiles.swap(left[i], right[i]);
    }
    folded
}

/// The board's Fold, read off `board.fold` (`null` or absent: none).
#[derive(Clone, Debug, PartialEq)]
pub struct BoardFold {
    pub after_column: f64,
    pub door_rows: Vec<f64>,
}

/// `board.fold`, typed.
pub fn board_fold(board: &Board) -> Option<BoardFold> {
    let fold = board.rest.get("fold")?.as_object()?;
    Some(BoardFold {
        after_column: fold.get("afterColumn").and_then(Value::as_f64).unwrap_or(f64::NAN),
        door_rows: fold.get("doorRows").and_then(Value::as_array).map(|rows| rows.iter().filter_map(Value::as_f64).collect()).unwrap_or_default(),
    })
}

/// `foldCutsEdge`: true when the wall stands between cells `a` and `b` on a `columns`-wide grid.
pub fn fold_cuts_edge(a: usize, b: usize, columns: f64, fold: Option<&BoardFold>, cross_doors: bool) -> bool {
    let Some(fold) = fold else { return false };
    let cols = columns.floor().max(1.0) as usize;
    let (col_a, col_b) = ((a % cols) as f64, (b % cols) as f64);
    let straddles = col_a.min(col_b) <= fold.after_column && col_a.max(col_b) > fold.after_column;
    if !straddles {
        return false;
    }
    let (row_a, row_b) = (a / cols, b / cols);
    if row_a != row_b {
        return true;
    }
    !(cross_doors && fold.door_rows.contains(&(row_a as f64)))
}

/// `foldDoorCells`.
pub fn fold_door_cells(board: &Board) -> Vec<f64> {
    let Some(fold) = board_fold(board) else { return Vec::new() };
    let cols = crate::common::board_columns(board).floor().max(1.0);
    fold.door_rows.iter().flat_map(|row| [row * cols + fold.after_column, row * cols + fold.after_column + 1.0]).collect()
}

/// `foldDoorOpenFor`: whether a break seeded on these cells may cross the doorway (`-1` for a missing seed).
pub fn fold_door_open_for(board: &Board, seed_indices: &[f64]) -> bool {
    if board_fold(board).is_none() {
        return true;
    }
    let doors = fold_door_cells(board);
    seed_indices.iter().any(|index| doors.contains(index))
}

/// `foldRoomOf`: 0 left of the wall, 1 right of it.
pub fn fold_room_of(board: &Board, index: usize) -> u8 {
    match board_fold(board) {
        Some(fold) if (index as f64 % crate::common::board_columns(board).floor().max(1.0)) > fold.after_column => 1,
        _ => 0,
    }
}
