//! `floor-curio-greeting-rules.ts`: what a floor's resident says back (the greeting itself is `powers::greet_floor_curio`).

use crate::board_turn_event_facts::safe_board_columns;
use crate::i18n_en::js_num;
use crate::state::{Board, RunState};

/// `largestHiddenSuitClump` (`tile-suit-rules.ts`): the first of the largest face-down groups of one suit.
fn largest_hidden_suit_clump(board: &Board) -> Option<(String, usize)> {
    let columns = safe_board_columns(board);
    let count = board.tiles.len();
    let mut seen = vec![false; count];
    let mut best: Option<(String, usize)> = None;
    for start in 0..count {
        let Some(suit) = board.tiles[start].suit().filter(|s| !s.is_empty()) else { continue };
        if seen[start] || board.tiles[start].state != "hidden" {
            continue;
        }
        seen[start] = true;
        let (mut size, mut stack) = (0, vec![start]);
        while let Some(cell) = stack.pop() {
            size += 1;
            for next in crate::common::orthogonal_neighbour_indices(cell, columns as f64, count, None) {
                if !seen[next] && board.tiles[next].state == "hidden" && board.tiles[next].suit() == Some(suit) {
                    seen[next] = true;
                    stack.push(next);
                }
            }
        }
        if best.as_ref().map_or(true, |(_, most)| size > *most) {
            best = Some((suit.to_string(), size));
        }
    }
    best
}

fn suit_name(suit: &str) -> &str {
    match suit {
        "ember" => "Ember",
        "tide" => "Tide",
        "moss" => "Moss",
        "bone" => "Bone",
        other => other,
    }
}

/// `floorCurioGreetingReply`.
pub fn floor_curio_greeting_reply(curio: &str, run: &RunState) -> Option<String> {
    let plain = match curio {
        "lost_sock" => "You say hello to the sock. The sock does not say hello back. You both let it go.",
        "nervous_torchbearer" => "He jumps, apologises, points at a tile, apologises for pointing, and holds the light steady for a moment.",
        "hoarding_rat" => "It considers you at length, moves itself between you and the pile, and does not blink.",
        "gossiping_skull" => {
            if let Some((suit, size)) = run.board.as_ref().and_then(largest_hidden_suit_clump).filter(|(_, size)| *size >= 3) {
                return Some(format!(
                    "It tells you, in detail, about the last person who came through here — and that the big {} clump, {} tiles of it, is where they should have started.",
                    suit_name(&suit),
                    js_num(size as f64)
                ));
            }
            "It tells you, in detail, about the last person who came through here and exactly which tile finished them."
        }
        "off_duty_guard" => "\"Bird about,\" he says, without looking up. \"Takes things. Already looked the other way once for you; twice gets noticed.\"",
        "sticky_toffee" => "You address the toffee. The toffee does not answer, but the whole floor comes unstuck.",
        _ => return None,
    };
    Some(plain.to_string())
}
