//! `resolveBoardTurn` for two cards (`board-turn-transition.ts`, through `applyBoardTurnResolveCommand`): the miss
//! path (`turn-mismatch-rules.ts`), the miss bank (`miss-bank.ts`) and the wrapper chain each turn passes through.
//!
//! A match, a Gambit's third card, Triples and the other match rules, and every wrapper whose own rule is not ported
//! are refused at their TS gate.

use serde_json::{json, Map, Value};

use crate::common::{calculate_rating, clear_resolve_state, normalize_session_stats, add_trait_counts, check_no_depth, uniq};
use crate::flip::tiles_are_pair_match;
use crate::miss_bank::{grant_misses, miss_bank_cap_plain, miss_bank_value, normalize_miss_bank, read_miss_bank, sum_misses, Grant};
use crate::run_relic_rules::relic_rank;
use crate::realm_weather_rules::{apply_realm_turn_to_run, js_num, resolve_realm_turn, Outcome, RealmTurnInput};
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{nni, nni_value, string_array, Board, RunState, Tile};
use crate::study::normalize_recall_focus;
use crate::{unsupported, Step};

/// The relics whose every hook on the miss path is ported. Any other relic is refused.
/// The Halo, the Coin and the Crown act on matches, stops and clears only (the Crown's slot is the bank's cap before rules
/// 110, refused there).
const PORTED_RELICS: &[&str] = &[
    "deep_pockets", "misers_purse", "gilded_chain", "long_look", "tallow_candle", "tide_heart", "moss_heart", "frenzy_dial",
    "second_wind", "lead_apron", "mend_thread", "lodestone", "gravediggers_spade", "gamblers_purse", "hot_streak", "blood_price", "interest_coin",
    "minted_halo", "glass_crown",
];
const GAMBLERS_PURSE_EXTRA_COST: f64 = 1.0;
const HOT_STREAK_MISS_GOLD: f64 = 3.0;
const BLOOD_PRICE_GOLD: f64 = 3.0;

/// `gamblersPurseExtraCost`: from rules 112 a miss made at Sharp or better costs a life more.
fn gamblers_purse_extra_cost(before: &RunState) -> f64 {
    let tier = crate::chain_tier_rules::run_chain_tier(before);
    if before.run_rules_version >= 112.0 && before.has_relic("gamblers_purse") && (tier == "sharp" || tier == "fever") {
        GAMBLERS_PURSE_EXTRA_COST
    } else {
        0.0
    }
}
/// Pool relics (`relic-pool-*.ts`) with no hook a miss reaches (`onMiss`, `missCost`, `waiveMiss`, `onComboBreak`; an
/// `onChainLink` fires only when the chain grows), and no other rule on the miss path reads them.
const MISS_INERT_POOL_RELICS: [&str; 29] = [
    "cinder_heart", "bone_heart", "chalk_mark", "whisper_coin", "spyglass", "cartographers_pin", "cornerstone", "keystone",
    "flint", "anvil", "quench_tongs", "scythe", "sickle", "gleaners_basket", "bellows", "fuse_cord", "pendulum",
    "surveyors_chain", "clean_sweep", "heavy_mallet", "conduit_lens", "conduit_coil", "stasis_anchor", "stasis_seal",
    "echo_bell", "compass_needle", "masons_square", "jewelers_loupe", "almanac",
];
/// Mutators that act on a miss and are not ported.
const MISS_MUTATORS: [(&str, &str); 0] = [];
const MAGPIE_MISS_INTERVAL: f64 = 3.0;
const SLEEPER_STOLEN_LEAVES_LIST_FROM: f64 = 124.0;

/// `resolveMagpieVisit` and `applyMagpieTheft` (`magpie-rules.ts`): on every third miss the bird takes a cleared pair back
/// onto the floor, face down in cells drawn from the hidden ones. Returns the pair it took, if any.
fn magpie_visit(run: &RunState, board: &mut Board, mismatch_count: f64) -> Option<String> {
    if !(mismatch_count > 0.0 && mismatch_count % MAGPIE_MISS_INTERVAL == 0.0) {
        return None;
    }
    let whole = |key: &str| board.tiles.iter().filter(|t| t.pair_key == key).count() == 2;
    let mut cascaded: Vec<String> = Vec::new();
    for t in board.tiles.iter().filter(|t| t.state == "removed" && t.rest.get("brokenByChunk") == Some(&Value::Bool(true))) {
        if !cascaded.contains(&t.pair_key) {
            cascaded.push(t.pair_key.clone());
        }
    }
    cascaded.retain(|k| whole(k));
    let candidates = if !cascaded.is_empty() {
        cascaded
    } else {
        let mut matched: Vec<String> = Vec::new();
        for t in board.tiles.iter().filter(|t| t.state == "matched") {
            if !matched.contains(&t.pair_key) {
                matched.push(t.pair_key.clone());
            }
        }
        matched.retain(|k| whole(k));
        matched
    };
    if candidates.is_empty() {
        return None;
    }
    let mut rng = crate::rng::mulberry(crate::rng::hash_string_to_seed(&format!(
        "magpie:{}:{}:{}:{}",
        crate::jsmath::num_to_string(run.run_seed),
        crate::jsmath::num_to_string(run.run_rules_version),
        crate::jsmath::num_to_string(board.level),
        crate::jsmath::num_to_string(mismatch_count)
    )));
    let pair_key = candidates[pick_rng_index(&mut rng, candidates.len())].clone();
    let stolen: Vec<usize> = board.tiles.iter().enumerate().filter(|(_, t)| t.pair_key == pair_key).map(|(i, _)| i).collect();
    let mut landing: Vec<usize> = board.tiles.iter().enumerate().filter(|(_, t)| t.state == "hidden" && t.pair_key != pair_key).map(|(i, _)| i).collect();
    let to: Vec<usize> = if landing.len() >= stolen.len() {
        stolen
            .iter()
            .map(|_| {
                let choice = landing[pick_rng_index(&mut rng, landing.len())];
                landing.retain(|&i| i != choice);
                choice
            })
            .collect()
    } else {
        stolen.clone()
    };
    let source = board.tiles.clone();
    for (slot, &from) in stolen.iter().enumerate() {
        let dest = to[slot];
        let mut card = source[from].clone();
        card.state = "hidden".into();
        card.rest.shift_remove("brokenByChunk");
        card.rest.shift_remove("brokenAtTier");
        let displaced = source[dest].clone();
        board.tiles[dest] = card;
        if dest != from {
            board.tiles[from] = displaced;
        }
    }
    board.matched_pairs = (board.matched_pairs - 1.0).max(0.0);
    Some(pair_key)
}

const MISS_BANK_COMBO_RUNG: f64 = 5.0;
const GILDED_CHAIN_GOLD: f64 = 2.0;
const RELIC_REWORK_FROM: f64 = 110.0;
const LONG_LOOK_MISSES: f64 = 2.0;
const RELIC_TRIGGER_LOG_MAX: usize = 12;
const RELIC_TRIGGER_TOTALS_MAX: usize = 600;
const VOID_SPEW_FROM: f64 = 16.0;
const FORGOTTEN_TILE_LEDGER_LIMIT: usize = 16;
const REPRISE_FROM: f64 = 83.0;
const REPRISE_MEMORY: usize = 5;
const KEEPER_RULES_FROM: f64 = 81.0;
const CARTOGRAPHER_RULES_FROM: f64 = 82.0;

fn rules(run: &RunState) -> f64 {
    run.run_rules_version
}

fn arch(board: Option<&Board>) -> Option<&str> {
    board.and_then(|b| b.str("floorArchetypeId"))
}

/// What the whole two-card resolve reads that is not ported, checked on the run before the turn.
pub(crate) fn check_supported(run: &RunState, _board: &Board) -> Result<(), String> {
    check_no_depth(run)?;
    if let Some(id) = run.relics.iter().find(|id| !PORTED_RELICS.contains(&id.as_str()) && !MISS_INERT_POOL_RELICS.contains(&id.as_str())) {
        return unsupported(&format!("relic.{id}"));
    }
    if run.has_relic("glass_crown") && run.run_rules_version < 110.0 {
        return unsupported("relic.glass_crown.before_rework");
    }
    if run.get("fusions").is_some_and(|v| v.as_array().is_some_and(|a| !a.is_empty())) {
        return unsupported("relic.fusions");
    }
    for id in ["mend_thread", "kinship_knot"] {
        if run.get("relicPoolFloorState").and_then(|s| s.get(id)).and_then(|s| s.get("armed")) == Some(&Value::Bool(true)) {
            return unsupported(&format!("relic_pool.{id}"));
        }
    }
    Ok(())
}

fn absent(tile: &Tile, key: &str) -> bool {
    tile.rest.get(key).map_or(true, Value::is_null)
}

/// `isElementPairable`.
fn is_element_pairable(board: &Board, tile: &Tile) -> bool {
    let board_key = |key: &str| board.rest.get(key).and_then(Value::as_str);
    tile.suit().is_some()
        && !crate::common::is_singleton_utility_pair_key(&tile.pair_key)
        && absent(tile, "mask")
        && absent(tile, "shownSuit")
        && absent(tile, "turncoat")
        && absent(tile, "hourglass")
        && !tile.truthy("wanderer")
        && !tile.truthy("sleeper")
        && absent(tile, "findableKind")
        && board_key("cursedPairKey") != Some(tile.pair_key.as_str())
        && board_key("wardPairKey") != Some(tile.pair_key.as_str())
        && board_key("bountyPairKey") != Some(tile.pair_key.as_str())
}

/// The Element pairs half of `tilesMatchOnBoard` (the plain rule is asked apart).
/// `isTripleKey`.
pub(crate) fn is_triple_key(board: &Board, pair_key: &str) -> bool {
    string_array(board.rest.get("tripleKeys")).iter().any(|k| k == pair_key)
}

/// `pendingTripleKey`: two face-up cards of one Triples key, the third still to turn; on Sequences only a one then a two.
pub(crate) fn pending_triple_key(board: &Board, flipped: &[String]) -> Option<String> {
    if flipped.len() != 2 {
        return None;
    }
    let (a, b) = (board.tile(&flipped[0])?, board.tile(&flipped[1])?);
    if a.pair_key != b.pair_key || !is_triple_key(board, &a.pair_key) {
        return None;
    }
    let seq = |t: &Tile| t.rest.get("seq").filter(|v| !v.is_null()).and_then(Value::as_f64);
    if seq(a).is_none() || (seq(a) == Some(1.0) && seq(b) == Some(2.0)) {
        Some(a.pair_key.clone())
    } else {
        None
    }
}

/// `resolveTripleThird`: the third card of a three that waited; a match claims all three, anything else is a miss.
fn resolve_triple_third(run: &RunState, board: &Board, flipped: &[String], turn: &mut TurnContext) -> Step {
    let (Some(ta), Some(tb), Some(tc)) = (board.tile(&flipped[0]).cloned(), board.tile(&flipped[1]).cloned(), board.tile(&flipped[2]).cloned()) else {
        return Ok(run.clone());
    };
    let turned = if tiles_are_pair_match(&ta, &tc) {
        let mut counted = run.clone();
        let claimed = run.nni("triplesClaimedThisFloor");
        counted.set("triplesClaimedThisFloor", json!(claimed + 1.0));
        // A joker third is the pair's second card, so the joker's own rules see it, and stands in for the one left.
        let (second, third) = if tc.pair_key == crate::common::WILD_PAIR_KEY { (&tc, &tb) } else { (&tb, &tc) };
        crate::match_resolution::resolve_matched_pair_with_third(&counted, board, &ta, second, Some(&third.id), true, turn)?
    } else {
        check_supported(run, board)?;
        resolve_mismatch(run, board, flipped, &[ta, tb, tc], 1.0)?
    };
    finish_turn(run, turned)
}

/// `resolveGambitThree`: a pair among the Gambit's three is a match (the third card turns back); none is a miss over all
/// three, a try dearer. The Gambit is spent before the match resolves, so a clear inside it sees it spent.
fn resolve_gambit_three(run: &RunState, board: &Board, flipped: &[String], turn: &mut TurnContext) -> Step {
    let (Some(ta), Some(tb), Some(tc)) = (board.tile(&flipped[0]).cloned(), board.tile(&flipped[1]).cloned(), board.tile(&flipped[2]).cloned()) else {
        return Ok(run.clone());
    };
    let triple_keys = string_array(board.rest.get("tripleKeys"));
    let pair = |x: &Tile, y: &Tile| tiles_are_pair_match(x, y) && !triple_keys.contains(&x.pair_key) && !triple_keys.contains(&y.pair_key);
    let selection = if pair(&ta, &tb) {
        Some((&ta, &tb, &tc))
    } else if pair(&ta, &tc) {
        Some((&ta, &tc, &tb))
    } else if pair(&tb, &tc) {
        Some((&tb, &tc, &ta))
    } else {
        None
    };
    let spend = |r: &mut RunState| {
        r.gambit_third_flip_used = true;
        r.gambit_available_this_floor = false;
        r.set("powersUsedThisRun", json!(true));
    };
    let turned = match selection {
        Some((a, b, third)) => {
            let mut spent = run.clone();
            spend(&mut spent);
            crate::match_resolution::resolve_matched_pair_with_third(&spent, board, a, b, Some(&third.id), false, turn)?
        }
        None => {
            check_supported(run, board)?;
            let mut missed = resolve_mismatch(run, board, flipped, &[ta, tb, tc], 1.0)?;
            spend(&mut missed);
            missed
        }
    };
    finish_turn(run, turned)
}

pub(crate) fn element_pair_match(board: &Board, a: &Tile, b: &Tile) -> bool {
    board.str("matchRule") == Some("element_pairs")
        && a.id != b.id
        && a.suit() == b.suit()
        && is_element_pairable(board, a)
        && is_element_pairable(board, b)
        && [a, b].iter().all(|card| {
            board
                .tiles
                .iter()
                .any(|t| t.pair_key == card.pair_key && t.id != card.id && t.state == "hidden" && is_element_pairable(board, t))
        })
}

/// What a turn is given and what it reports besides the run (`BoardTurnExecutionContext`): the command reducer
/// (`gameplay_core.rs`) writes the turn's events from it.
#[derive(Clone, Debug, Default)]
pub struct TurnContext {
    /// Pairs matched in an earlier run (the save's encore ledger), which pay a bonus.
    pub encore_pair_keys: Vec<String>,
    /// Findables paid through the effects engine, in order: the matched one, then the pop's.
    pub findables: Vec<String>,
    /// Conduit beside Echo: the peek charges its grant found.
    pub conduit_echo_peek: Option<f64>,
    pub trait_interaction_tags: Vec<&'static str>,
    pub wild_match: Option<WildMatch>,
}

#[derive(Clone, Debug)]
pub struct WildMatch {
    pub wild_tile_id: String,
    pub paired_tile_id: String,
    pub tokens_before: f64,
}

pub fn resolve_board_turn(run: &RunState) -> Step {
    resolve_board_turn_in(run, &mut TurnContext::default())
}

/// `resolveBoardTurn` with its execution context.
pub fn resolve_board_turn_in(run: &RunState, turn: &mut TurnContext) -> Step {
    // `resolveBoardTurn`: the gameplay core takes a resolving board with two or three cards up; anything else falls
    // back to the compatibility transition, the same one without the status gate (`game.ts`).
    let Some(board) = run.board.as_ref() else { return Ok(run.clone()) };
    if run.status == "gameOver" {
        return Ok(run.clone());
    }
    let flipped = board.flipped_tile_ids.clone();
    if flipped.len() == 3 {
        // A third card after two of a three is the three's turn, not the Gambit's.
        if pending_triple_key(board, &flipped[..2]).is_some() {
            return resolve_triple_third(run, board, &flipped, turn);
        }
        return resolve_gambit_three(run, board, &flipped, turn);
    }
    if flipped.len() != 2 {
        return Ok(run.clone());
    }
    let (Some(first), Some(second)) = (board.tile(&flipped[0]).cloned(), board.tile(&flipped[1]).cloned()) else {
        return Ok(run.clone());
    };
    // Two of a three resolved without the third are a miss (`pendingTripleKey`, `isTripleKey`). The Opposites rule acts
    // on the deal only; Element pairs makes two cards of one element a pair (`rekeyElementPair`, not ported).
    let two_of_three = pending_triple_key(board, &flipped).is_some() || (first.pair_key == second.pair_key && is_triple_key(board, &first.pair_key));
    if !two_of_three {
        if !tiles_are_pair_match(&first, &second) && element_pair_match(board, &first, &second) {
            // `rekeyElementPair`: `b` takes `a`'s key and `a`'s old partner takes `b`'s, then the pair matches as any does.
            let mut rekeyed_board = board.clone();
            if let Some(partner) = board.tiles.iter().find(|t| t.pair_key == first.pair_key && t.id != first.id).map(|t| t.id.clone()) {
                for tile in rekeyed_board.tiles.iter_mut() {
                    if tile.id == second.id {
                        tile.pair_key = first.pair_key.clone();
                    } else if tile.id == partner {
                        tile.pair_key = second.pair_key.clone();
                    }
                }
            }
            let mut rekeyed = run.clone();
            rekeyed.board = Some(rekeyed_board.clone());
            let count = run.nni("elementPairsRekeyedThisFloor");
            rekeyed.set("elementPairsRekeyedThisFloor", json!(count + 1.0));
            let a = rekeyed_board.tile(&first.id).cloned().unwrap();
            let b = rekeyed_board.tile(&second.id).cloned().unwrap();
            let turned = crate::match_resolution::resolve_matched_pair(&rekeyed, &rekeyed_board, &a, &b, turn)?;
            return finish_turn(run, turned);
        }
    }
    let is_match = !two_of_three && tiles_are_pair_match(&first, &second);
    let turned = if is_match {
        crate::match_resolution::resolve_matched_pair(run, board, &first, &second, turn)?
    } else {
        check_supported(run, board)?;
        resolve_mismatch(run, board, &flipped, &[first, second], 1.0)?
    };
    finish_turn(run, turned)
}

/// The turn wrappers in `board-turn-transition.ts`, outermost last, each read against the run before the turn.
fn finish_turn(run: &RunState, turned: RunState) -> Step {
    let budgeted = apply_miss_budget(run, turned)?;
    let held = apply_hold_turn(run, budgeted);
    let slept = apply_sleeper_turn(run, held)?;
    let kept = apply_keeper_turn(run, slept)?;
    let mapped = apply_cartographer_turn(run, kept)?;
    let wandered = apply_wanderer_turn(run, mapped)?;
    let layered = apply_layer_turn(run, wandered)?;
    let warded = apply_warden_turn(run, layered)?;
    let carved = spend_carve_on_pop(run, warded)?;
    let reprised = record_reprise_turn(run, carved);
    apply_spiral_turn(run, reprised).map_err(Into::into)
}

/// The face-down cards of the board's first three, in the order they claim (`inSequenceOrder`: by `seq`, stable).
fn first_three(run: &RunState) -> (Option<String>, Vec<Tile>) {
    let Some(board) = run.board.as_ref() else { return (None, Vec::new()) };
    let key = string_array(board.rest.get("tripleKeys")).first().cloned();
    let mut three: Vec<Tile> = board.tiles.iter().filter(|t| Some(&t.pair_key) == key.as_ref() && t.state == "hidden").cloned().collect();
    three.sort_by(|a, b| {
        let seq = |t: &Tile| t.rest.get("seq").and_then(Value::as_f64).unwrap_or(0.0);
        seq(a).partial_cmp(&seq(b)).unwrap_or(std::cmp::Ordering::Equal)
    });
    (key, three)
}

/// The hall's `three` step: two of the first three turned (they must wait face up), then the third or, with `miss`, another card.
pub fn play_three_step(run: &RunState, miss: bool) -> Step {
    let refused = || Err(String::from("hall.turn_refused").into());
    let (key, three) = first_three(run);
    if three.len() != 3 {
        return refused();
    }
    let two = crate::flip::flip_tile(&crate::flip::flip_tile(run, &three[0].id)?, &three[1].id)?;
    let waiting = two.board.as_ref().and_then(|b| pending_triple_key(b, &b.flipped_tile_ids));
    if two.status != "playing" || waiting != key {
        return refused();
    }
    let board = run.board.as_ref().unwrap();
    let third = if miss { board.tiles.iter().find(|t| Some(&t.pair_key) != key.as_ref() && t.state == "hidden").map(|t| t.id.clone()) } else { Some(three[2].id.clone()) };
    match third {
        Some(id) => play_whole_turn(&two, &[id]),
        None => refused(),
    }
}

/// The hall's `three-out-of-order` step: the second card of a Sequences three, then the first; the turn resolves at two.
pub fn play_three_out_of_order_step(run: &RunState) -> Step {
    let refused = || Err(String::from("hall.turn_refused").into());
    let (_, three) = first_three(run);
    if three.len() != 3 || three[0].rest.get("seq").and_then(Value::as_f64) != Some(1.0) {
        return refused();
    }
    let two = crate::flip::flip_tile(&crate::flip::flip_tile(run, &three[1].id)?, &three[0].id)?;
    let waiting = two.board.as_ref().and_then(|b| pending_triple_key(b, &b.flipped_tile_ids));
    if two.status != "resolving" || waiting.is_some() {
        return refused();
    }
    resolve_board_turn(&two)
}

/// `playWholeTurn` (test-hall-rooms.ts): flip each card not already up, then resolve. A refused flip fails the step.
pub fn play_whole_turn(run: &RunState, tile_ids: &[String]) -> Step {
    let already_up: Vec<String> = run.board.as_ref().map(|b| b.flipped_tile_ids.clone()).unwrap_or_default();
    let mut next = run.clone();
    for id in tile_ids {
        if already_up.contains(id) {
            continue;
        }
        let flipped = crate::flip::flip_tile(&next, id)?;
        if flipped == next {
            return Err(String::from("hall.turn_refused").into());
        }
        next = flipped;
    }
    if next == *run {
        return Err(String::from("hall.turn_refused").into());
    }
    resolve_board_turn(&next)
}

/// The hall's `match` step: the pair's two face-down halves, in board order.
pub fn play_match_step(run: &RunState, pair_key: &str) -> Step {
    let halves: Vec<String> = run
        .board
        .as_ref()
        .map(|b| b.tiles.iter().filter(|t| t.pair_key == pair_key && t.state == "hidden").map(|t| t.id.clone()).collect())
        .unwrap_or_default();
    if halves.len() < 2 {
        return Err(String::from("hall.turn_refused").into());
    }
    play_whole_turn(run, &halves[..2])
}

/// The hall's `matchAnchor` step: the anchor's pair matched.
pub fn play_match_anchor_step(run: &RunState) -> Step {
    match run.get("nBackAnchorPairKey").and_then(Value::as_str) {
        Some(key) => play_match_step(run, key),
        None => Err(String::from("hall.turn_refused").into()),
    }
}

/// The hall's `matchOther` step: the first face-down pair that is not the anchor, nor of its suit.
pub fn play_match_other_step(run: &RunState) -> Step {
    let Some(board) = run.board.as_ref() else { return Err(String::from("hall.turn_refused").into()) };
    let anchor = run.get("nBackAnchorPairKey").and_then(Value::as_str);
    let anchor_suit = anchor.and_then(|key| board.tiles.iter().find(|t| t.pair_key == key)).and_then(|t| t.suit());
    let halves = |key: &str| board.tiles.iter().filter(|t| t.pair_key == key && t.state == "hidden").count();
    let other = board.tiles.iter().find(|t| {
        t.state == "hidden" && Some(t.pair_key.as_str()) != anchor && halves(&t.pair_key) == 2 && (anchor.is_none() || t.suit() != anchor_suit)
    });
    match other {
        Some(tile) => play_match_step(run, &tile.pair_key.clone()),
        None => Err(String::from("hall.turn_refused").into()),
    }
}

/// `isTileFlipBlocked`: a face-down card that is frozen or held by vines.
pub(crate) fn is_tile_flip_blocked(tile: &Tile) -> bool {
    tile.state == "hidden" && (crate::state::nni_value(tile.rest.get("frost")) > 0.0 || tile.rest.get("vined") == Some(&Value::Bool(true)))
}

/// The hall's `clear` step: real pairs only (a joker is the Wild run's to carry), and only a pair whose face-down halves
/// can all be turned; each is played as a `match` step, at most 64 times, while the run is playing.
pub fn play_clear_step(run: &RunState) -> Step {
    let mut next = run.clone();
    for _ in 0..64 {
        if next.status != "playing" {
            break;
        }
        let Some(board) = next.board.as_ref() else { break };
        let tiles = &board.tiles;
        let pair_key = tiles
            .iter()
            .find(|t| {
                t.state == "hidden"
                    && t.pair_key != crate::common::WILD_PAIR_KEY
                    && tiles.iter().filter(|o| o.pair_key == t.pair_key && o.state == "hidden").all(|half| !is_tile_flip_blocked(half))
            })
            .map(|t| t.pair_key.clone());
        let Some(pair_key) = pair_key else { break };
        match play_match_step(&next, &pair_key) {
            Ok(played) => next = played,
            // A refused turn leaves the run as it was; TS walks the same pair again until its guard runs out.
            Err(crate::Refusal::Unsupported(feature)) if feature == "hall.turn_refused" => break,
            Err(other) => return Err(other),
        }
    }
    Ok(next)
}

/// The hall's `missAny` step: the first turnable face-down card and the first of another pair after it, resolved; refused
/// unless it cost a try.
pub fn play_miss_any_step(run: &RunState) -> Step {
    let hidden: Vec<&Tile> = run
        .board
        .as_ref()
        .map(|b| b.tiles.iter().filter(|t| t.state == "hidden" && t.pair_key != crate::common::WILD_PAIR_KEY && !is_tile_flip_blocked(t)).collect())
        .unwrap_or_default();
    let (Some(first), Some(second)) = (hidden.first(), hidden.iter().find(|t| hidden.first().is_some_and(|f| t.pair_key != f.pair_key))) else {
        return Err(String::from("hall.turn_refused").into());
    };
    let flipped = crate::flip::flip_tile(&crate::flip::flip_tile(run, &first.id)?, &second.id)?;
    let next = resolve_board_turn(&flipped)?;
    let tries = |r: &RunState| nni_value(normalize_session_stats(&r.stats).get("tries"));
    if tries(&next) > tries(run) {
        Ok(next)
    } else {
        Err(String::from("hall.turn_refused").into())
    }
}

// ---- turn-mismatch-rules.ts ----

fn resolve_mismatch(run: &RunState, board: &Board, tile_ids: &[String], source: &[Tile], tries_delta: f64) -> Result<RunState, String> {
    // `poolComboShield`: no ported relic shields the combo.
    let missed = resolve_miss_turn(run, board, tile_ids, source, tries_delta)?;
    Ok(forfeit_pot_on_break(run, missed))
}

fn resolve_miss_turn(run: &RunState, board: &Board, tile_ids: &[String], source: &[Tile], tries_delta: f64) -> Result<RunState, String> {
    let stats = normalize_session_stats(&run.stats);
    // `calculateTileTraitMismatchPenalty`: Heavy costs one try more.
    let trait_tries = if source.iter().any(|t| t.rest.get("tileTraitKind").and_then(Value::as_str) == Some("heavy")) { 1.0 } else { 0.0 };
    let tries = nni_value(stats.get("tries")) + nni(tries_delta + trait_tries);
    let contract_fail = match run.get("activeContract").and_then(|c| c.get("maxMismatches")) {
        Some(Value::Null) | None => false,
        Some(max) => max.as_f64().map_or(false, |m| tries > m),
    };
    let mut turned_back = board.clone();
    turned_back.flipped_tile_ids = Vec::new();
    for tile in turned_back.tiles.iter_mut() {
        if tile_ids.contains(&tile.id) && tile.state != "matched" && tile.state != "removed" {
            tile.state = "hidden".into();
        }
    }
    for (mutator, feature) in MISS_MUTATORS {
        if run.has_mutator(mutator) {
            return unsupported(feature);
        }
    }
    let pinned_ids = string_array(run.get("pinnedTileIds"));
    let turns_after = run.nni("turnsThisFloor") + 1.0;
    // `resolveSkittishFlinch`: each missed card trades cells with a face-down neighbour of another pair.
    let mut flinched = false;
    if run.has_mutator("skittish_cards") {
        let swaps = skittish_swaps(run, &turned_back, tile_ids, &pinned_ids, turns_after);
        flinched = !swaps.is_empty();
        apply_swaps(&mut turned_back, &swaps);
    }
    let (mut spun_board, spotlight_nonce) = rotate_shifting_spotlight(run, turned_back);
    // The magpie arrives last, after every other consequence of the miss, on the board the turn produced.
    let stolen = if run.has_mutator("magpie_thief") {
        magpie_visit(run, &mut spun_board, nni_value(stats.get("mismatches")) + 1.0)
    } else {
        None
    };
    // `resolveRestlessDrift`: every third turn, a few face-down cards trade places.
    let mut drifted = false;
    if run.has_mutator("restless_floor") {
        let swaps = restless_swaps(run, &spun_board, &pinned_ids, turns_after);
        drifted = !swaps.is_empty();
        apply_swaps(&mut spun_board, &swaps);
    }
    let mismatches = nni_value(stats.get("mismatches"));
    let streak = nni_value(stats.get("currentStreak"));
    // `resolveVoidSpew`: a miss that kills a combo of Inferno or more spits new pairs into cleared cells and reshuffles
    // every face-down card.
    let spewed = void_spew(&mut spun_board, streak, run, mismatches + 1.0);
    let pinned = string_array(run.get("pinnedTileIds"));
    let realm = resolve_realm_turn(RealmTurnInput {
        run,
        board: spun_board,
        outcome: Outcome::Miss,
        tile_ids: tile_ids.to_vec(),
        source_tiles: source.to_vec(),
        turns_this_floor: turns_after,
        pinned_tile_ids: pinned,
        pairs_by_suit: vec![],
        group_tile_ids: vec![],
    })?;
    let mut missed = run.clone();
    apply_realm_turn_to_run(run, &realm, &mut missed);
    missed.status = if contract_fail { "gameOver".into() } else { "playing".into() };
    let end_reason = if contract_fail {
        json!("contract")
    } else {
        run.get("runEndReason").cloned().unwrap_or(Value::Null)
    };
    missed.set("runEndReason", end_reason);
    missed.board = Some(realm.board.clone());
    missed.set("shiftingSpotlightNonce", json!(spotlight_nonce));
    missed.set("magpieTheftsThisFloor", json!(run.nni("magpieTheftsThisFloor") + if stolen.is_some() { 1.0 } else { 0.0 }));
    // Rules 124 (`sleeper-rules.ts`): a Sleeper the bird took back sleeps no more.
    if let Some(key) = &stolen {
        if let Some(Value::Array(sleeping)) = run.get("sleepingPairs") {
            let held = |p: &Value| p.get("pairKey").and_then(Value::as_str) == Some(key.as_str());
            if run.run_rules_version >= SLEEPER_STOLEN_LEAVES_LIST_FROM && sleeping.iter().any(held) {
                missed.set("sleepingPairs", Value::Array(sleeping.iter().filter(|p| !held(p)).cloned().collect()));
            }
        }
    }
    missed.set("voidSpewsThisFloor", json!(run.nni("voidSpewsThisFloor") + if spewed { 1.0 } else { 0.0 }));
    missed.set("restlessDriftsThisFloor", json!(run.nni("restlessDriftsThisFloor") + if drifted { 1.0 } else { 0.0 }));
    missed.set("skittishFlinchesThisFloor", json!(run.nni("skittishFlinchesThisFloor") + if flinched { 1.0 } else { 0.0 }));
    missed.sticky_block_index = None;
    missed.recall_focus = normalize_recall_focus(run.recall_focus - 1.0);
    missed.set("recallMistakesThisFloor", json!(run.nni("recallMistakesThisFloor") + 1.0));
    missed.set("turnsThisFloor", json!(turns_after));
    let mut forgotten = string_array(run.get("forgottenTileIdsThisFloor"));
    for id in tile_ids {
        if !forgotten.contains(id) {
            forgotten.push(id.clone());
        }
    }
    let skip = forgotten.len().saturating_sub(FORGOTTEN_TILE_LEDGER_LIMIT);
    missed.set("forgottenTileIdsThisFloor", json!(forgotten[skip..].to_vec()));
    missed.set("chunkPairsThisChain", json!(0));
    missed.set("skipMomentumThisChain", json!(0));
    missed.set("comboLinksCarried", json!(0));
    let mut next_stats: Map<String, Value> = stats.clone();
    next_stats.insert("tries".into(), json!(tries));
    next_stats.insert("mismatches".into(), json!(mismatches + 1.0));
    next_stats.insert("currentStreak".into(), json!(0));
    next_stats.insert("rating".into(), json!(calculate_rating(tries)));
    next_stats.insert("highestLevel".into(), json!(nni_value(stats.get("highestLevel")).max(nni(board.level))));
    let source_refs: Vec<&Tile> = source.iter().collect();
    next_stats.insert("tileTraitMismatches".into(), add_trait_counts(stats.get("tileTraitMismatches"), &source_refs));
    missed.stats = Value::Object(next_stats);
    missed.timer_state = clear_resolve_state(run);
    // `resolveColossusTurn` and `resolveOddCardTurn`: a no-op on a board without them.
    colossus_miss_turn(&mut missed, turns_after)?;
    odd_card_turn(&mut missed, turns_after);
    Ok(missed)
}

fn seeded(tag: &str, run: &RunState, level: f64, turns: f64) -> impl FnMut() -> f64 {
    mulberry(hash_string_to_seed(&format!(
        "{tag}:{}:{}:{}:{}",
        js_num(run.run_seed),
        js_num(run.run_rules_version),
        js_num(level),
        js_num(turns)
    )))
}

/// `applyRestlessDrift`: the named cells trade cards.
pub(crate) fn apply_swaps(board: &mut Board, swaps: &[(usize, usize)]) {
    for &(a, b) in swaps {
        if a != b && a < board.tiles.len() && b < board.tiles.len() {
            board.tiles.swap(a, b);
        }
    }
}

/// `resolveSkittishFlinch`.
fn skittish_swaps(run: &RunState, board: &Board, missed: &[String], pinned: &[String], turns: f64) -> Vec<(usize, usize)> {
    let movable = |i: usize| board.tiles.get(i).is_some_and(|t| t.state == "hidden" && !pinned.contains(&t.id));
    let mut rng = seeded("skittish", run, board.level, turns);
    let mut moved: Vec<usize> = Vec::new();
    let mut swaps = Vec::new();
    for id in missed {
        let Some(a) = board.tiles.iter().position(|t| t.id == *id) else { continue };
        if moved.contains(&a) || !movable(a) {
            continue;
        }
        let pair_key = &board.tiles[a].pair_key;
        let neighbours: Vec<usize> = crate::common::orthogonal_neighbour_indices(a, crate::common::board_columns(board), board.tiles.len(), crate::common::fold_of(board).as_ref())
            .into_iter()
            .filter(|&i| movable(i) && !moved.contains(&i) && board.tiles[i].pair_key != *pair_key)
            .collect();
        if neighbours.is_empty() {
            continue;
        }
        let b = neighbours[pick_rng_index(&mut rng, neighbours.len())];
        moved.push(a);
        moved.push(b);
        swaps.push((a, b));
    }
    swaps
}

/// `resolveRestlessDrift`.
pub(crate) fn restless_swaps(run: &RunState, board: &Board, pinned: &[String], turns: f64) -> Vec<(usize, usize)> {
    if !(turns > 0.0 && turns % 3.0 == 0.0) {
        return Vec::new();
    }
    let mut pool: Vec<usize> = (0..board.tiles.len()).filter(|&i| board.tiles[i].state == "hidden" && !pinned.contains(&board.tiles[i].id)).collect();
    if pool.len() < 2 {
        return Vec::new();
    }
    let mut rng = seeded("restless", run, board.level, turns);
    let wanted = (run.nni("restlessDriftsThisFloor") + 1.0).min(3.0) as usize;
    let mut swaps = Vec::new();
    while swaps.len() < wanted && pool.len() >= 2 {
        let a = pool.remove(pick_rng_index(&mut rng, pool.len()));
        let partners: Vec<usize> = pool.iter().cloned().filter(|&i| board.tiles[i].pair_key != board.tiles[a].pair_key).collect();
        let candidates = if partners.is_empty() { pool.clone() } else { partners };
        let b = candidates[pick_rng_index(&mut rng, candidates.len())];
        let at = pool.iter().position(|&i| i == b).unwrap();
        pool.remove(at);
        swaps.push((a, b));
    }
    swaps
}

/// `resolveColossusTurn` on a miss and `applyColossusTurnToRun`: the Colossus turns; one that runs out of turns
/// splits (not ported).
/// `resolveColossusTurn` on a miss: no blow, the clock runs (`turn-mismatch-rules.ts`).
fn colossus_miss_turn(run: &mut RunState, turns_after: f64) -> Result<(), String> {
    let Some(board) = run.board.clone() else { return Ok(()) };
    let turn = crate::colossus_rules::resolve_colossus_turn(board, None, turns_after, 1.0);
    crate::colossus_rules::apply_colossus_turn_to_run(run, turn);
    Ok(())
}

const HOURGLASS_GOLD: f64 = 3.0;
const HOURGLASS_SCORE: f64 = 60.0;

/// `resolveOddCardTurn` and `applyOddCardTurnToRun` with no Turncoat on the board (refused before): the Hourglasses run.
pub(crate) fn odd_card_turn(run: &mut RunState, turns_after: f64) {
    let board = run.board.as_mut().unwrap();
    let present = |t: &Tile, key: &str| t.rest.get(key).is_some_and(|v| !v.is_null());
    if !board.tiles.iter().any(|t| present(t, "hourglass") || present(t, "turncoat")) {
        return;
    }
    let (mut caught, mut spent) = (0.0, 0.0);
    let mut seen: Vec<String> = Vec::new();
    for tile in board.tiles.iter_mut() {
        if tile.rest.get("hourglass").map_or(true, Value::is_null) {
            continue;
        }
        let sand = nni_value(tile.rest.get("hourglass"));
        let once = |seen: &mut Vec<String>, key: &str| if seen.iter().any(|k| k == key) { false } else { seen.push(key.to_string()); true };
        if tile.state == "matched" || tile.state == "removed" {
            if sand > 0.0 && once(&mut seen, &tile.pair_key) {
                caught += 1.0;
            }
            tile.rest.shift_remove("hourglass");
        } else if sand <= 1.0 {
            if once(&mut seen, &tile.pair_key) {
                spent += 1.0;
            }
            tile.rest.shift_remove("hourglass");
        } else {
            tile.rest.insert("hourglass".into(), json!(sand - 1.0));
        }
    }
    // Every Turncoat keeps its promise first; the next promises are then read off the turned board. One the realm has
    // hold of (burning, frozen, snowed over, bound) does not turn.
    let truthy = |t: &Tile, key: &str| t.rest.get(key).is_some_and(crate::state::js_truthy);
    let held: Vec<String> = board
        .tiles
        .iter()
        .filter(|t| present(t, "turncoat") && ["frost", "fuse", "vined", "snowed"].iter().any(|k| truthy(t, k)))
        .map(|t| t.pair_key.clone())
        .collect();
    let mut turned_pairs: Vec<String> = Vec::new();
    for tile in board.tiles.iter_mut() {
        if !present(tile, "turncoat") {
            continue;
        }
        if tile.state == "matched" || tile.state == "removed" {
            tile.rest.shift_remove("turncoat");
            tile.rest.shift_remove("turncoatDealt");
            continue;
        }
        if held.contains(&tile.pair_key) {
            continue;
        }
        let promised = tile.rest.get("turncoat").cloned().unwrap_or(Value::Null);
        if tile.rest.get("suit") != Some(&promised) && !turned_pairs.contains(&tile.pair_key) {
            turned_pairs.push(tile.pair_key.clone());
        }
        tile.rest.insert("suit".into(), promised);
    }
    let snapshot = board.tiles.clone();
    for tile in board.tiles.iter_mut() {
        if !present(tile, "turncoat") {
            continue;
        }
        if let Some(suit) = tile.suit().map(str::to_string) {
            tile.rest.insert("turncoat".into(), json!(crate::next_floor_transition_rules::turncoat_next_suit(&snapshot, &suit)));
        }
    }
    let level = board.level;
    let key = format!("hourglass:{}:{}", js_num(level), js_num(turns_after));
    let turned = run.nni("turncoatTurnsThisFloor") + turned_pairs.len() as f64;
    run.set("turncoatTurnsThisFloor", json!(turned));
    let event = if caught > 0.0 {
        Some(json!({ "key": key, "kind": "caught", "pairs": caught, "gold": HOURGLASS_GOLD * caught, "score": HOURGLASS_SCORE * caught }))
    } else if spent > 0.0 {
        Some(json!({ "key": key, "kind": "spent", "pairs": spent, "gold": 0, "score": 0 }))
    } else {
        None
    };
    if let Some(event) = event {
        run.set("lastHourglassEvent", event);
        let c = run.nni("hourglassesCaughtThisRun") + caught;
        run.set("hourglassesCaughtThisRun", json!(c));
        let sp = run.nni("hourglassesSpentThisFloor") + if caught > 0.0 { 0.0 } else { spent };
        run.set("hourglassesSpentThisFloor", json!(sp));
    }
    if caught > 0.0 {
        let gold = run.nni("gold") + HOURGLASS_GOLD * caught;
        run.set("gold", json!(gold));
        let score = HOURGLASS_SCORE * caught;
        let mut stats = run.stats.as_object().cloned().unwrap_or_default();
        let total = nni_value(stats.get("totalScore"));
        stats.insert("totalScore".into(), json!(total + score));
        stats.insert("currentLevelScore".into(), json!(nni_value(stats.get("currentLevelScore")) + score));
        stats.insert("bestScore".into(), json!(nni_value(stats.get("bestScore")).max(total + score)));
        run.stats = Value::Object(stats);
    }
}

/// `forfeitPotOnBreak`.
fn forfeit_pot_on_break(before: &RunState, mut after: RunState) -> RunState {
    if after.get("comboCashIn") != Some(&Value::Bool(true)) {
        return after;
    }
    let pot = before.get("comboPot");
    let score = nni_value(pot.and_then(|p| p.get("score")));
    let gold = nni_value(pot.and_then(|p| p.get("gold")));
    let broke = nni_value(after.stats.get("currentStreak")) == 0.0 && nni_value(before.stats.get("currentStreak")) > 0.0;
    if !broke || !(score > 0.0 || gold > 0.0) {
        return after;
    }
    let lost = after.nni("comboPotsLost") + 1.0;
    after.set("comboPot", Value::Null);
    after.set("comboPotsLost", json!(lost));
    after.set("lastComboPotLoss", json!({ "score": score, "gold": gold, "key": format!("pot-lost:{}", js_num(lost)) }));
    after
}

/// `rotateRunShiftingSpotlight`.
pub(crate) fn rotate_shifting_spotlight(run: &RunState, mut board: Board) -> (Board, Value) {
    let nonce_base = match run.get("shiftingSpotlightNonce") {
        Some(Value::Null) | None => json!(0),
        Some(v) => v.clone(),
    };
    if !run.has_mutator("shifting_spotlight") || is_board_complete(&board) {
        return (board, nonce_base);
    }
    let next = nonce_base.as_f64().unwrap_or(f64::NAN) + 1.0;
    let mut groups: Vec<(String, Vec<&Tile>)> = Vec::new();
    for tile in &board.tiles {
        if tile.pair_key == crate::common::WILD_PAIR_KEY {
            continue;
        }
        if let Some(entry) = groups.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            entry.1.push(tile);
        } else {
            groups.push((tile.pair_key.clone(), vec![tile]));
        }
    }
    let keys: Vec<String> = groups
        .iter()
        .filter(|(_, tiles)| !tiles.iter().any(|t| t.state == "removed") && !tiles.iter().all(|t| t.state == "matched"))
        .map(|(k, _)| k.clone())
        .collect();
    let (ward, bounty) = if keys.is_empty() {
        (Value::Null, Value::Null)
    } else {
        let mut rng = mulberry(hash_string_to_seed(&format!(
            "shiftSpotlight:{}:{}:{}:{}",
            js_num(run.run_rules_version),
            js_num(run.run_seed),
            js_num(board.level),
            js_num(next)
        )));
        let mut shuffled = keys.clone();
        let mut i = shuffled.len() - 1;
        while i > 0 {
            let j = pick_rng_index(&mut rng, i + 1);
            shuffled.swap(i, j);
            i -= 1;
        }
        if shuffled.len() == 1 {
            (Value::Null, json!(shuffled[0]))
        } else {
            (json!(shuffled[0]), json!(shuffled[1]))
        }
    };
    board.rest.insert("wardPairKey".into(), ward);
    board.rest.insert("bountyPairKey".into(), bounty);
    (board, json!(next))
}

/// `isBoardComplete`.
pub fn is_board_complete(board: &Board) -> bool {
    let beneath_live = board.rest.get("beneath").and_then(Value::as_array).is_some_and(|a| a.iter().any(crate::state::js_truthy));
    !beneath_live
        && board
            .tiles
            .iter()
            .all(|t| crate::common::is_singleton_utility_pair_key(&t.pair_key) || t.state == "matched" || t.state == "removed")
}

// ---- miss-bank.ts ----

fn spend_miss(grants: &[Grant]) -> Vec<Grant> {
    let mut next = normalize_miss_bank(grants);
    if let Some(first) = next.first_mut() {
        first.misses -= 1.0;
    }
    normalize_miss_bank(&next)
}

fn combo_misses_earned(before: f64, after: f64) -> f64 {
    ((nni(after) / MISS_BANK_COMBO_RUNG).floor() - (nni(before) / MISS_BANK_COMBO_RUNG).floor()).max(0.0)
}

fn relic_uses_this_floor(run: &RunState, id: &str) -> f64 {
    nni_value(run.get("relicUsesThisFloor").and_then(|u| u.get(id)))
}

/// `countRelicUse`.
fn count_relic_use(run: &mut RunState, id: &str) {
    let uses = relic_uses_this_floor(run, id) + 1.0;
    let mut map = run.get("relicUsesThisFloor").and_then(Value::as_object).cloned().unwrap_or_default();
    map.insert(id.into(), json!(uses));
    run.set("relicUsesThisFloor", Value::Object(map));
}

/// `recordRelicTrigger`. `trigger` holds the input's fields in order.
pub(crate) fn record_relic_trigger(run: &mut RunState, trigger: Map<String, Value>) {
    let log: Vec<Value> = run.get("relicTriggers").and_then(Value::as_array).cloned().unwrap_or_default();
    let seq = log.last().and_then(|e| e.get("seq")).and_then(Value::as_f64).map_or(1.0, |s| s + 1.0);
    let floor = run.board.as_ref().map(|b| b.level).unwrap_or(0.0);
    let mut entry = trigger;
    entry.insert("seq".into(), json!(seq));
    entry.insert("floor".into(), json!(floor));
    let entry = Value::Object(entry);
    let mut next_log = log;
    next_log.push(entry.clone());
    let skip = next_log.len().saturating_sub(RELIC_TRIGGER_LOG_MAX);
    run.set("relicTriggers", Value::Array(next_log[skip..].to_vec()));
    // `countTrigger`.
    let mut totals: Vec<Value> = run.get("relicTriggerTotals").and_then(Value::as_array).cloned().unwrap_or_default();
    let amount = entry.get("amount").and_then(Value::as_f64).filter(|a| a.is_finite()).map_or(0.0, |a| a.max(0.0));
    let id = entry.get("id").cloned().unwrap_or(Value::Null);
    let at = totals.iter().position(|row| row.get("floor").and_then(Value::as_f64) == Some(floor) && row.get("id") == Some(&id));
    match at {
        None => {
            totals.push(json!({ "floor": floor, "id": id, "times": 1, "amount": amount }));
            let skip = totals.len().saturating_sub(RELIC_TRIGGER_TOTALS_MAX);
            totals = totals[skip..].to_vec();
        }
        Some(at) => {
            let row = totals[at].as_object_mut().unwrap();
            let times = row.get("times").and_then(Value::as_f64).unwrap_or(f64::NAN) + 1.0;
            let total = row.get("amount").and_then(Value::as_f64).unwrap_or(f64::NAN) + amount;
            row.insert("times".into(), json!(times));
            row.insert("amount".into(), json!(total));
        }
    }
    run.set("relicTriggerTotals", Value::Array(totals));
}

pub(crate) fn trigger(id: &str, effect: &str, amount: f64, tile_ids: Option<Vec<String>>) -> Map<String, Value> {
    let mut m = Map::new();
    m.insert("id".into(), json!(id));
    m.insert("effect".into(), json!(effect));
    m.insert("amount".into(), json!(amount));
    if let Some(ids) = tile_ids {
        m.insert("tileIds".into(), json!(ids));
    }
    m
}

/// `applyLongLookMiss`.
fn apply_long_look_miss(before: &RunState, mut after: RunState, rank: f64) -> RunState {
    let allowed = if rank > 0.0 { LONG_LOOK_MISSES + rank - 1.0 } else { 0.0 };
    if rules(&after) < RELIC_REWORK_FROM || !after.has_relic("long_look") || after.board.is_none() || relic_uses_this_floor(&after, "long_look") >= allowed {
        return after;
    }
    let turned: Vec<String> = before.board.as_ref().map(|b| b.flipped_tile_ids.clone()).unwrap_or_default();
    let lit = uniq(string_array(after.get("lanternLitTileIds")));
    let board = after.board.as_ref().unwrap();
    let mut partners: Vec<String> = Vec::new();
    for card in board.tiles.iter().filter(|t| turned.contains(&t.id)) {
        for tile in &board.tiles {
            if tile.id != card.id && !turned.contains(&tile.id) && tile.pair_key == card.pair_key && tile.state == "hidden" {
                partners.push(tile.id.clone());
            }
        }
    }
    let fresh: Vec<String> = uniq(partners).into_iter().filter(|id| !lit.contains(id)).collect();
    if fresh.is_empty() {
        return after;
    }
    let mut next_lit = lit;
    next_lit.extend(fresh.iter().cloned());
    after.set("lanternLitTileIds", json!(next_lit));
    record_relic_trigger(&mut after, trigger("long_look", "reveal", fresh.len() as f64, Some(fresh)));
    count_relic_use(&mut after, "long_look");
    after
}

/// `poolFloorScratch`.
fn pool_scratch(run: &RunState, id: &str) -> Map<String, Value> {
    run.get("relicPoolFloorState").and_then(|s| s.get(id)).and_then(Value::as_object).cloned().unwrap_or_default()
}

/// `withPoolFloorScratch`.
fn set_pool_scratch(run: &mut RunState, id: &str, scratch: Value) {
    let mut map = run.get("relicPoolFloorState").and_then(Value::as_object).cloned().unwrap_or_default();
    map.insert(id.into(), scratch);
    run.set("relicPoolFloorState", Value::Object(map));
}

/// `turnedTiles` (relic-pool-trait.ts): the turn's cards, in board order.
fn turned_tiles(before: &RunState) -> Vec<&Tile> {
    let Some(board) = before.board.as_ref() else { return Vec::new() };
    board.tiles.iter().filter(|t| board.flipped_tile_ids.contains(&t.id)).collect()
}

/// `apronCovers`.
fn apron_covers(before: &RunState) -> bool {
    relic_uses_this_floor(before, "lead_apron") < 1.0
        && turned_tiles(before).iter().any(|t| t.rest.get("tileTraitKind").and_then(Value::as_str) == Some("heavy"))
}

/// `bankHolds`.
fn bank_holds(run: &RunState) -> f64 {
    run.get("missBank").and_then(Value::as_array).map_or(0.0, |a| a.iter().map(|g| nni_value(g.get("misses"))).sum())
}

fn relic_lives_held(run: &RunState, id: &str) -> f64 {
    nni_value(run.get("relicLivesHeldThisFloor").and_then(|m| m.get(id)))
}

/// `relicMissWaiver` at rules 127 (relics decide, the streak rules): the run a relic forgave, or none.
/// `frenzyDialLivesLeft` (`relic-decide-rules.ts`): from rules 112 the lives held; before, the Flurry's grabs bank them.
fn frenzy_dial_lives_left(run: &RunState) -> f64 {
    let rules = run.run_rules_version;
    if rules < 109.0 || !run.has_relic("frenzy_dial") {
        return 0.0;
    }
    if rules >= 112.0 {
        return relic_lives_held(run, "frenzy_dial");
    }
    let (per_life, max_lives): (f64, f64) = if rules >= 110.0 { (1.0, 3.0) } else { (2.0, 2.0) };
    (max_lives.min((run.nni("flurryGrabsThisFloor") / per_life).floor()) - relic_uses_this_floor(run, "frenzy_dial")).max(0.0)
}

fn relic_miss_waiver(before: &RunState, after: &RunState) -> Option<RunState> {
    // `relicsDecide`: the waivers are rules 109's.
    if after.run_rules_version < 109.0 {
        return None;
    }
    let flipped: Vec<String> = before.board.as_ref().map(|b| b.flipped_tile_ids.clone()).unwrap_or_default();
    let waive = |id: &str| {
        let mut next = after.clone();
        record_relic_trigger(&mut next, trigger(id, "free_miss", 1.0, Some(flipped.clone())));
        count_relic_use(&mut next, id);
        next
    };
    let spend_held = |id: &str| {
        let mut next = after.clone();
        let mut map = next.get("relicLivesHeldThisFloor").and_then(Value::as_object).cloned().unwrap_or_default();
        map.insert(id.into(), json!(relic_lives_held(after, id) - 1.0));
        next.set("relicLivesHeldThisFloor", Value::Object(map));
        record_relic_trigger(&mut next, trigger(id, "free_miss", 1.0, Some(flipped.clone())));
        next
    };
    let turned_tide = before
        .board
        .as_ref()
        .is_some_and(|b| b.tiles.iter().any(|t| flipped.contains(&t.id) && t.suit() == Some("tide")));
    // `tideHeartFreeMisses`: two, one from rules 112.
    let tide_free = if after.run_rules_version >= 112.0 { 1.0 } else { 2.0 };
    if after.has_relic("tide_heart") && relic_uses_this_floor(after, "tide_heart") < tide_free && turned_tide {
        return Some(waive("tide_heart"));
    }
    if after.has_relic("moss_heart") && relic_lives_held(after, "moss_heart") > 0.0 {
        return Some(spend_held("moss_heart"));
    }
    if after.run_rules_version >= 112.0 && after.has_relic("frenzy_dial") && relic_lives_held(after, "frenzy_dial") > 0.0 {
        return Some(spend_held("frenzy_dial"));
    }
    if frenzy_dial_lives_left(after) > 0.0 {
        return Some(waive("frenzy_dial"));
    }
    if after.run_rules_version >= 112.0 && after.has_relic("gamblers_purse") && relic_lives_held(after, "gamblers_purse") > 0.0 {
        return Some(spend_held("gamblers_purse"));
    }
    if after.has_relic("second_wind") && relic_uses_this_floor(after, "second_wind") < 1.0 {
        return Some(waive("second_wind"));
    }
    None
}

/// `applyFrenzyDialChain`.
fn apply_frenzy_dial_chain(streak_before: f64, mut run: RunState) -> RunState {
    if run.run_rules_version < 112.0 || !run.has_relic("frenzy_dial") {
        return run;
    }
    let after = stat(&run, "currentStreak");
    let crossed = ((nni(after) / 3.0).floor() - (nni(streak_before) / 3.0).floor()).max(0.0);
    let given = crossed.min(2.0 - relic_uses_this_floor(&run, "frenzy_dial"));
    if given <= 0.0 {
        return run;
    }
    let mut map = run.get("relicLivesHeldThisFloor").and_then(Value::as_object).cloned().unwrap_or_default();
    map.insert("frenzy_dial".into(), json!(relic_lives_held(&run, "frenzy_dial") + given));
    run.set("relicLivesHeldThisFloor", Value::Object(map));
    for _ in 0..given as usize {
        count_relic_use(&mut run, "frenzy_dial");
    }
    record_relic_trigger(&mut run, trigger("frenzy_dial", "life", given, None));
    run
}

/// `gildedChainGold`.
fn gilded_chain_gold(run: &RunState) -> f64 {
    let rank = relic_rank(run, "gilded_chain");
    if rank > 0.0 {
        GILDED_CHAIN_GOLD + rank - 1.0
    } else {
        0.0
    }
}

/// `applyMissBudget`, with no pool relic and no waiver relic (refused before).
/// `mendThreadLife` (`relic-pool-risk.ts`) with the miss bank's `lifeBank`: the life a Mend Thread match armed goes back
/// in the bank this turn, never past the cap.
fn mend_thread_life(mut run: RunState) -> RunState {
    let scratch = pool_scratch(&run, "mend_thread");
    if scratch.get("armed") != Some(&Value::Bool(true)) {
        return run;
    }
    let misses = nni_value(scratch.get("count"));
    set_pool_scratch(&mut run, "mend_thread", json!({ "count": misses }));
    let Some(bank) = read_miss_bank(&run) else { return run };
    let left = sum_misses(&crate::miss_bank::normalize_miss_bank(&bank));
    let cap = miss_bank_cap_plain(&run);
    if left >= cap {
        return run;
    }
    let level = nni(run.board.as_ref().map_or(1.0, |b| b.level)).max(1.0);
    run.set("missBank", miss_bank_value(&grant_misses(&bank, level, 1.0, cap)));
    record_relic_trigger(&mut run, trigger("mend_thread", "life", 1.0, None));
    count_relic_use(&mut run, "mend_thread");
    run
}

pub(crate) fn apply_miss_budget(before: &RunState, turned: RunState) -> Result<RunState, String> {
    if read_miss_bank(&turned).is_none() {
        return Ok(turned);
    }
    let turned = mend_thread_life(turned);
    let missed_turn = stat(&turned, "mismatches") > stat(before, "mismatches");
    let rank = relic_rank(&turned, "long_look");
    let looked = if missed_turn { apply_long_look_miss(before, turned, rank) } else { turned };
    // Rules 112 (`relic-streak-rules.ts`): the Frenzy Dial holds a life for every third match in a row the turn crossed.
    let mut after = apply_frenzy_dial_chain(stat(before, "currentStreak"), looked);
    let bank = read_miss_bank(&after).unwrap();
    let level = nni(after.board.as_ref().map(|b| b.level).or(before.board.as_ref().map(|b| b.level)).unwrap_or(1.0)).max(1.0);
    let earned = combo_misses_earned(stat(before, "currentStreak"), stat(&after, "currentStreak"));
    if earned > 0.0 {
        let gilded = gilded_chain_gold(&after) * earned;
        let cap = miss_bank_cap_plain(&after);
        after.set("missBank", miss_bank_value(&grant_misses(&bank, level, earned, cap)));
        if gilded > 0.0 {
            let gold = after.nni("gold") + gilded;
            after.set("gold", json!(gold));
        }
        return Ok(after);
    }
    let missed = stat(&after, "mismatches") > stat(before, "mismatches");
    if !missed {
        return Ok(after);
    }
    let charged_base = (stat(&after, "tries") - stat(before, "tries")).max(1.0);
    // `poolMissCost`: the Lead Apron takes a Heavy card's extra try back, once a floor.
    let charged = if after.has_relic("lead_apron") && charged_base >= 2.0 && apron_covers(before) {
        (charged_base - 1.0).floor().max(1.0)
    } else {
        charged_base
    };
    // `onPoolMiss`, in the pool's hook order (trait, risk, wayfinding).
    let forgiven = relic_miss_waiver(before, &after).is_some();
    if after.has_relic("lead_apron")
        && !(forgiven || charged_base < 2.0 || charged >= charged_base || !apron_covers(before) || bank_holds(&after) < charged_base)
    {
        let heavy: Vec<String> = turned_tiles(before)
            .into_iter()
            .filter(|t| t.rest.get("tileTraitKind").and_then(Value::as_str) == Some("heavy"))
            .map(|t| t.id.clone())
            .collect();
        record_relic_trigger(&mut after, trigger("lead_apron", "life", 1.0, Some(heavy)));
        count_relic_use(&mut after, "lead_apron");
    }
    // The risk relics (`relic-pool-risk.ts`): the Hot Streak takes gold for a miss at Fever, the Blood Price pays for a
    // combo the miss broke, once a floor.
    if after.has_relic("hot_streak") && crate::relic_pool::live(before).contains(&"hot_streak") && crate::chain_tier_rules::run_chain_tier(before) == "fever" {
        let taken = HOT_STREAK_MISS_GOLD.min(after.nni("gold"));
        if taken > 0.0 {
            let gold = after.nni("gold") - taken;
            after.set("gold", json!(gold));
            record_relic_trigger(&mut after, trigger("hot_streak", "loss", taken, None));
        }
    }
    if after.has_relic("blood_price") && crate::relic_pool::live(before).contains(&"blood_price") {
        let broke = stat(before, "currentStreak") > 0.0 && stat(&after, "currentStreak") < stat(before, "currentStreak");
        if broke && relic_uses_this_floor(&after, "blood_price") < 1.0 {
            let gold = after.nni("gold") + BLOOD_PRICE_GOLD;
            after.set("gold", json!(gold));
            record_relic_trigger(&mut after, trigger("blood_price", "gold", BLOOD_PRICE_GOLD, None));
            count_relic_use(&mut after, "blood_price");
        }
    }
    if after.has_relic("mend_thread") && !forgiven {
        let misses = nni_value(pool_scratch(&after, "mend_thread").get("count"));
        set_pool_scratch(&mut after, "mend_thread", json!({ "count": misses + 1.0 }));
    }
    if after.has_relic("lodestone") {
        let armed = pool_scratch(&after, "lodestone").get("armed") == Some(&Value::Bool(true));
        if !(armed || relic_uses_this_floor(&after, "lodestone") >= 1.0) {
            set_pool_scratch(&mut after, "lodestone", json!({ "armed": true }));
        }
    }
    // The Gravedigger's Spade (`relic-pool-workshop.ts`): a miss starts its row again.
    if crate::relic_pool::live(before).contains(&"gravediggers_spade")
        && pool_scratch(&after, "gravediggers_spade").get("tileIds").and_then(Value::as_array).is_some_and(|ids| !ids.is_empty() && !ids[0].is_null())
    {
        set_pool_scratch(&mut after, "gravediggers_spade", json!({}));
    }
    // `chargeMiss`: a relic may forgive the miss (`relicMissWaiver`; no ported pool relic waives).
    if let Some(forgiven) = relic_miss_waiver(before, &after) {
        return Ok(forgiven);
    }
    let left = sum_misses(&normalize_miss_bank(&bank));
    if left > 0.0 {
        // Rules 112: the Gambler's Purse charges a miss made at Sharp or better a life more, as far as the bank covers it.
        let cost = charged + gamblers_purse_extra_cost(before);
        let mut grants = bank;
        let spend = cost.min(left);
        let mut spent = 0.0;
        while spent < spend {
            grants = spend_miss(&grants);
            spent += 1.0;
        }
        let cap_without = miss_bank_cap_plain(&after) - relic_rank(&after, "deep_pockets");
        if rules(&after) >= RELIC_REWORK_FROM && after.has_relic("deep_pockets") && left > cap_without {
            record_relic_trigger(&mut after, trigger("deep_pockets", "cap", 1.0, None));
        }
        let lost = spend - charged.min(left);
        if lost > 0.0 {
            record_relic_trigger(&mut after, trigger("gamblers_purse", "loss", lost, None));
        }
        after.set("missBank", miss_bank_value(&grants));
        let spent_before = match before.get("missesSpentThisRun") {
            None | Some(Value::Null) => 0.0,
            Some(v) => v.as_f64().unwrap_or(f64::NAN),
        };
        after.set("missesSpentThisRun", json!(spent_before + spend));
        return Ok(after);
    }
    if after.status != "playing" {
        return Ok(after);
    }
    // Miser's Vault (`relic-evolution-rules.ts`): once a floor the miss that would end the run is paid in gold.
    if crate::common::has_evolution(&after, "misers_vault") && !after.get("misersVaultUsedThisFloor").is_some_and(crate::state::js_truthy) && after.nni("gold") >= 10.0 {
        let gold = after.nni("gold") - 10.0;
        after.set("gold", json!(gold));
        after.set("misersVaultUsedThisFloor", json!(true));
        return Ok(after);
    }
    after.status = "gameOver".into();
    after.set("runEndReason", json!("miss_budget"));
    if let Some(board) = after.board.as_mut() {
        board.flipped_tile_ids = Vec::new();
    }
    after.timer_state = clear_resolve_state(&after);
    Ok(after)
}

fn stat(run: &RunState, key: &str) -> f64 {
    nni_value(run.stats.get(key))
}

// ---- the wrappers ----

fn held_seed_ids(run: &RunState) -> Vec<String> {
    string_array(run.get("heldSeedIds"))
}

fn holding(run: &RunState) -> bool {
    crate::state::js_truthy(run.get("holding").unwrap_or(&Value::Null))
}

/// `applyHoldTurn` (no Depth: six segments).
fn apply_hold_turn(before: &RunState, mut after: RunState) -> RunState {
    let (Some(_), Some(after_board)) = (before.board.as_ref(), after.board.as_ref()) else { return after };
    if after.status == "levelComplete" || after.status == "gameOver" {
        let seeds = after.get("heldSeedIds").and_then(Value::as_array).map_or(0, Vec::len);
        if holding(before) || seeds > 0 {
            after.set("holding", json!(false));
            after.set("heldSeedIds", json!([]));
        }
        return after;
    }
    let missed = stat(&after, "mismatches") > stat(before, "mismatches");
    let matched = after_board.matched_pairs > before.board.as_ref().unwrap().matched_pairs;
    let segments = crate::hold_rules::hold_segments_for(before);
    let links = segments.min(before.nni("holdLinks"));
    if holding(before) {
        let still_matched = |id: &String| after_board.tile(id).is_some_and(|t| t.state == "matched");
        let seeds = held_seed_ids(before);
        if missed {
            let pairs = (seeds.len() / 2) as f64;
            let keep = if pairs <= 1.0 { pairs } else { (pairs / 2.0).ceil() };
            let from = ((pairs - keep) * 2.0) as usize;
            let kept: Vec<String> = seeds.iter().skip(from).filter(|id| still_matched(id)).cloned().collect();
            after.set("heldSeedIds", json!(kept));
            return after;
        }
        if matched {
            let mut next: Vec<String> = seeds.iter().filter(|id| still_matched(id)).cloned().collect();
            next.extend(before.board.as_ref().unwrap().flipped_tile_ids.iter().filter(|id| still_matched(id)).cloned());
            after.set("heldSeedIds", json!(next));
            return after;
        }
        let kept: Vec<String> = seeds.iter().filter(|id| still_matched(id)).cloned().collect();
        if kept.len() != seeds.len() {
            after.set("heldSeedIds", json!(kept));
        }
        return after;
    }
    if missed {
        if links > 0.0 {
            after.set("holdLinks", json!(0));
        }
        return after;
    }
    if matched {
        after.set("holdLinks", json!(segments.min(links + 1.0)));
    }
    after
}

fn turned(before: &RunState, after: &RunState) -> bool {
    after.nni("turnsThisFloor") != before.nni("turnsThisFloor")
}

/// `applySleeperTurn` (`sleeper-rules.ts`).
fn apply_sleeper_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    crate::sleeper_rules::apply_sleeper_turn(before, after)
}

const KEEPER_SWAP_EVERY_TURNS: f64 = 4.0;
const CARTOGRAPHER_TURN_EVERY_MATCHES: f64 = 3.0;

fn board_columns(board: &Board) -> usize {
    nni_value(board.rest.get("columns")).max(1.0) as usize
}

/// `applyKeeperTurn` (`keeper-rules.ts`): on every fourth resolved turn the Fold's two rooms swap sides, each card keeping
/// its place inside its room; a pinned card holds its cell and the one across from it.
fn apply_keeper_turn(before: &RunState, mut after: RunState) -> Result<RunState, String> {
    if rules(&after) < KEEPER_RULES_FROM || after.status != "playing" || arch(after.board.as_ref()) != Some("keeper_hall") {
        return Ok(after);
    }
    let turns = after.nni("turnsThisFloor");
    if turns == before.nni("turnsThisFloor") {
        return Ok(after);
    }
    // Depth 8 (`depth-rules.ts`): every third turn.
    let every = if crate::common::depth_has(&after, "keeper_fast") { 3.0 } else { KEEPER_SWAP_EVERY_TURNS };
    if !(turns > 0.0 && turns % every == 0.0) {
        return Ok(after);
    }
    let pinned = string_array(after.get("pinnedTileIds"));
    let board = after.board.as_mut().unwrap();
    // `keeperSwapCells`: each left-room cell with the one a room's width to its right.
    let mut cells: Vec<(usize, usize)> = Vec::new();
    if let Some(after_column) = board.rest.get("fold").filter(|f| !f.is_null()).map(|f| nni_value(f.get("afterColumn"))) {
        let columns = board_columns(board);
        let width = after_column as usize + 1;
        let total = board.tiles.len();
        let mut row = 0;
        while row * columns < total {
            for col in 0..width {
                let (a, b) = (row * columns + col, row * columns + width + col);
                if width + col < columns && b < total {
                    cells.push((a, b));
                }
            }
            row += 1;
        }
    }
    let mut beneath: Option<Vec<Value>> = board.rest.get("beneath").and_then(Value::as_array).cloned();
    for (a, b) in cells {
        if pinned.contains(&board.tiles[a].id) || pinned.contains(&board.tiles[b].id) {
            continue;
        }
        board.tiles.swap(a, b);
        if let Some(cards) = beneath.as_mut() {
            let len = a.max(b) + 1;
            if cards.len() < len {
                cards.resize(len, Value::Null);
            }
            cards.swap(a, b);
        }
    }
    if let Some(cards) = beneath {
        board.rest.insert("beneath".into(), Value::Array(cards));
    }
    let swaps = after.nni("keeperSwapsThisFloor");
    after.set("keeperSwapsThisFloor", json!(swaps + 1.0));
    Ok(after)
}

/// `applyCartographerTurn`: on every third match of the floor the lower deck turns a quarter, ring by ring; a cell under
/// a pinned card holds.
fn apply_cartographer_turn(before: &RunState, mut after: RunState) -> Result<RunState, String> {
    if rules(&after) < CARTOGRAPHER_RULES_FROM || after.status != "playing" || arch(after.board.as_ref()) != Some("cartographer_hall") {
        return Ok(after);
    }
    let matches = after.nni("matchResolutionsThisFloor");
    if matches == before.nni("matchResolutionsThisFloor") {
        return Ok(after);
    }
    // Depth 9: every second match.
    let every = if crate::common::depth_has(&after, "cartographer_fast") { 2.0 } else { CARTOGRAPHER_TURN_EVERY_MATCHES };
    if matches % every != 0.0 {
        return Ok(after);
    }
    let pinned = string_array(after.get("pinnedTileIds"));
    let board = after.board.as_mut().unwrap();
    if let Some(old) = board.rest.get("beneath").filter(|b| !b.is_null()).and_then(Value::as_array).cloned() {
        let mut beneath = old.clone();
        let at = |cell: usize| old.get(cell).cloned().unwrap_or(Value::Null);
        let rows = nni_value(board.rest.get("rows")) as usize;
        for ring in crate::spiral_rules::board_rings(board_columns(board), rows, board.tiles.len()) {
            let cells: Vec<usize> = ring.into_iter().filter(|&cell| !board.tiles.get(cell).is_some_and(|t| pinned.contains(&t.id))).collect();
            let step = cells.len() / 4;
            if step == 0 {
                continue;
            }
            let cards: Vec<Value> = cells.iter().map(|&cell| at(cell)).collect();
            for (index, &cell) in cells.iter().enumerate() {
                if beneath.len() <= cell {
                    beneath.resize(cell + 1, Value::Null);
                }
                beneath[cell] = cards[(index + cells.len() - step) % cells.len()].clone();
            }
        }
        board.rest.insert("beneath".into(), Value::Array(beneath));
    }
    let turned = after.nni("cartographerTurnsThisFloor");
    after.set("cartographerTurnsThisFloor", json!(turned + 1.0));
    Ok(after)
}

/// `applyWandererTurn`: footprints fade every turn; a Wanderer's step is refused.
fn apply_wanderer_turn(before: &RunState, mut after: RunState) -> Result<RunState, String> {
    if before.board.is_none() || after.board.is_none() {
        return Ok(after);
    }
    if after.nni("turnsThisFloor") <= before.nni("turnsThisFloor") {
        return Ok(after);
    }
    let board = after.board.as_mut().unwrap();
    for tile in board.tiles.iter_mut() {
        let Some(footprint) = tile.rest.get("footprint").cloned() else { continue };
        if !crate::state::js_truthy(&footprint) {
            continue;
        }
        let left = footprint.as_f64().unwrap_or(1.0) - 1.0;
        if left > 0.0 {
            tile.rest.insert("footprint".into(), json!(left));
        } else {
            tile.rest.shift_remove("footprint");
        }
    }
    if after.status != "playing" {
        return Ok(after);
    }
    // `resolveWandererSteps`.
    let turns = after.nni("turnsThisFloor");
    if !(turns > 0.0 && turns % 3.0 == 0.0) {
        return Ok(after);
    }
    let pinned = string_array(after.get("pinnedTileIds"));
    let locked = after.sticky_block_index;
    let board = after.board.as_ref().unwrap();
    let realm_held = |t: &Tile| ["frost", "fuse", "vined", "snowed"].iter().any(|k| t.truthy(k));
    let free = |t: &Tile| t.state == "hidden" && !pinned.contains(&t.id) && !realm_held(t);
    let is_locked = |i: usize| locked == Some(i as f64);
    let walkers: Vec<usize> = (0..board.tiles.len())
        .filter(|&i| board.tiles[i].rest.get("wanderer") == Some(&Value::Bool(true)) && !is_locked(i) && free(&board.tiles[i]))
        .collect();
    if walkers.is_empty() {
        return Ok(after);
    }
    let mut rng = mulberry(hash_string_to_seed(&format!(
        "wander:{}:{}:{}:{}",
        js_num(after.run_seed),
        js_num(after.run_rules_version),
        js_num(board.level),
        js_num(turns)
    )));
    let mut spent: Vec<usize> = Vec::new();
    let mut steps: Vec<(usize, usize)> = Vec::new();
    let mut order = walkers;
    let columns = crate::common::board_columns(board).max(1.0);
    while !order.is_empty() {
        let walker = order.remove(pick_rng_index(&mut rng, order.len()));
        if spent.contains(&walker) {
            continue;
        }
        let cells: Vec<usize> = crate::common::orthogonal_neighbour_indices(walker, columns, board.tiles.len(), crate::common::fold_of(board).as_ref())
            .into_iter()
            .filter(|&cell| {
                let there = &board.tiles[cell];
                !is_locked(cell)
                    && !spent.contains(&cell)
                    && free(there)
                    && !there.truthy("wanderer")
                    && there.pair_key != board.tiles[walker].pair_key
            })
            .collect();
        if cells.is_empty() {
            continue;
        }
        let to = cells[pick_rng_index(&mut rng, cells.len())];
        spent.push(walker);
        spent.push(to);
        steps.push((walker, to));
    }
    if steps.is_empty() {
        return Ok(after);
    }
    // `applyWandererSteps`: a footprint of one turn, three with the Cartographer's Thread (`footprintTurns`).
    let prints = if crate::common::has_evolution(&after, "cartographers_thread") { 3 } else { 1 };
    let count = steps.len() as f64;
    let board = after.board.as_mut().unwrap();
    for (from, to) in steps {
        let walker = board.tiles[from].clone();
        let mut other = board.tiles[to].clone();
        other.rest.insert("footprint".into(), json!(prints));
        board.tiles[from] = other;
        board.tiles[to] = walker;
    }
    let walked = after.nni("wandererStepsThisFloor") + count;
    after.set("wandererStepsThisFloor", json!(walked));
    Ok(after)
}

/// `applyLayerTurn`: `promoteRunBeneath` while the floor plays.
fn apply_layer_turn(_before: &RunState, after: RunState) -> Result<RunState, String> {
    if after.status != "playing" && after.status != "resolving" {
        return Ok(after);
    }
    promote_run_beneath(after)
}

/// `promoteRunBeneath` (`board-layers-rules.ts`): the cleared cells take what lay beneath them.
pub(crate) fn promote_run_beneath(mut after: RunState) -> Result<RunState, String> {
    let Some(board) = after.board.as_ref() else { return Ok(after) };
    let Some(under) = board.rest.get("beneath").filter(|v| crate::state::js_truthy(v)) else { return Ok(after) };
    let mut beneath: Vec<Value> = under.as_array().cloned().unwrap_or_default();
    let count = |b: &[Value]| b.iter().filter(|c| crate::state::js_truthy(c)).count() as f64;
    let before_count = count(&beneath);
    if before_count == 0.0 {
        return Ok(after);
    }
    let keep = held_seed_ids(&after);
    let mut tiles = board.tiles.clone();
    let mut spent: Vec<Value> = Vec::new();
    let mut changed = false;
    let cleared = |t: Option<&Tile>| t.is_some_and(|t| t.state == "matched" || t.state == "removed");
    let to_tile = |v: &Value| serde_json::from_value::<Tile>(v.clone()).map_err(|e| format!("board.layers ({e})"));
    for index in 0..beneath.len() {
        let card = &beneath[index];
        if !crate::state::js_truthy(card) || !cleared(tiles.get(index)) || keep.contains(&tiles[index].id) {
            continue;
        }
        let card = to_tile(card)?;
        spent.push(serde_json::to_value(&tiles[index]).unwrap());
        tiles[index] = card;
        changed = true;
        beneath[index] = Value::Null;
    }
    let columns = crate::common::board_columns(board).floor().max(1.0) as usize;
    let distance = |a: usize, b: usize| (a % columns).abs_diff(b % columns) + (a / columns).abs_diff(b / columns);
    let mut guard = beneath.len();
    while guard > 0 {
        guard -= 1;
        let mut on_grid: Vec<(String, usize)> = Vec::new();
        for tile in &tiles {
            if tile.state == "hidden" && !crate::common::is_singleton_utility_pair_key(&tile.pair_key) {
                if let Some(entry) = on_grid.iter_mut().find(|(k, _)| *k == tile.pair_key) {
                    entry.1 += 1;
                } else {
                    on_grid.push((tile.pair_key.clone(), 1));
                }
            }
        }
        if !beneath.iter().any(crate::state::js_truthy) || on_grid.iter().any(|(_, n)| *n >= 2) {
            break;
        }
        let waiting = beneath.iter().position(|c| {
            !c.is_null() && c.get("pairKey").and_then(Value::as_str).is_some_and(|k| on_grid.iter().any(|(g, _)| g == k))
        });
        let from = waiting.or_else(|| beneath.iter().position(crate::state::js_truthy));
        let Some(from) = from else { break };
        let open = (0..tiles.len())
            .filter(|&cell| cleared(tiles.get(cell)) && beneath.get(cell).map_or(true, Value::is_null) && !keep.contains(&tiles[cell].id))
            .min_by_key(|&cell| (distance(from, cell), cell));
        let Some(open) = open else { break };
        let card = to_tile(&beneath[from])?;
        spent.push(serde_json::to_value(&tiles[open]).unwrap());
        tiles[open] = card;
        changed = true;
        beneath[from] = Value::Null;
    }
    if !changed {
        return Ok(after);
    }
    let mut dirty = vec![false; tiles.len()];
    crate::realm_weather_rules::release_realm_holds_if_stuck(&mut tiles, &mut dirty);
    let after_count = count(&beneath);
    let mut all_spent: Vec<Value> = board.rest.get("spent").and_then(Value::as_array).cloned().unwrap_or_default();
    all_spent.extend(spent);
    let risen = after.nni("layerCardsRisenThisFloor") + before_count - after_count;
    let board = after.board.as_mut().unwrap();
    board.tiles = tiles;
    board.rest.insert("beneath".into(), Value::Array(beneath));
    board.rest.insert("spent".into(), Value::Array(all_spent));
    after.set("layerCardsRisenThisFloor", json!(risen));
    Ok(after)
}

/// `WARDEN_REDEAL_EVERY_TURNS` and `WARDEN_TEST_FROM` (`warden-rules.ts`).
const WARDEN_REDEAL_EVERY_TURNS: f64 = 5.0;
const WARDEN_TEST_FROM: f64 = 78.0;

/// `applyWardenTurn`: after every resolved turn on the Warden's floor, a miss for a turn past par (or the run's end on
/// an empty bank), and on every fifth turn the face-down, unpinned cards dealt again among their own cells.
fn apply_warden_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    if arch(after.board.as_ref()) != Some("warden_hall") {
        return Ok(after);
    }
    let turns = after.nni("turnsThisFloor");
    if turns <= before.nni("turnsThisFloor") {
        return Ok(after);
    }
    let mut run = after;
    let par = crate::floor_par::par_turns_for_board(run.board.as_ref());
    if run.status == "playing" && turns > par {
        if let Some(bank) = read_miss_bank(&run) {
            let left = sum_misses(&normalize_miss_bank(&bank));
            if left > 0.0 {
                run.set("missBank", miss_bank_value(&spend_miss(&bank)));
                let spent = run.nni("missesSpentThisRun");
                run.set("missesSpentThisRun", json!(spent + 1.0));
            } else {
                run.status = "gameOver".into();
                run.set("runEndReason", json!("miss_budget"));
                let board = run.board.as_mut().unwrap();
                for tile in board.tiles.iter_mut() {
                    if tile.rest.get("footprint").is_some_and(crate::state::js_truthy) {
                        tile.rest.shift_remove("footprint");
                    }
                }
                board.flipped_tile_ids = Vec::new();
                run.timer_state = clear_resolve_state(&run);
            }
        }
    }
    let holding = run.run_rules_version >= WARDEN_TEST_FROM && run.get("holding").is_some_and(crate::state::js_truthy);
    if run.status == "playing" && turns > 0.0 && turns % (if crate::common::depth_has(&run, "warden_fast") { 4.0 } else { WARDEN_REDEAL_EVERY_TURNS }) == 0.0 && !holding {
        let pinned = string_array(run.get("pinnedTileIds"));
        let board = run.board.as_ref().unwrap();
        let seed = format!("warden:{}:{}:{}:{}", js_num(run.run_seed.floor()), js_num(run.run_rules_version), js_num(board.level), js_num(turns));
        let cells: Vec<usize> = board.tiles.iter().enumerate().filter(|(_, t)| t.state == "hidden" && !pinned.contains(&t.id)).map(|(i, _)| i).collect();
        if cells.len() >= 2 {
            let mut rng = mulberry(hash_string_to_seed(&seed));
            let dealt = crate::rng::shuffle_with_rng(&mut rng, &cells.iter().map(|&i| board.tiles[i].clone()).collect::<Vec<_>>());
            let board = run.board.as_mut().unwrap();
            for (at, &index) in cells.iter().enumerate() {
                board.tiles[index] = dealt[at].clone();
            }
        }
        let redeals = run.nni("wardenRedealsThisFloor");
        run.set("wardenRedealsThisFloor", json!(redeals + 1.0));
    }
    if run.status == "gameOver" {
        run.set("wardenOutcome", json!("fell"));
    }
    Ok(run)
}

/// `spendCarveOnPop` (`carve-rules.ts`).
fn spend_carve_on_pop(before: &RunState, after: RunState) -> Result<RunState, String> {
    Ok(crate::carve_rules::spend_carve_on_pop(before, after))
}

/// `recordRepriseTurn`.
fn record_reprise_turn(before: &RunState, mut after: RunState) -> RunState {
    let (Some(bb), Some(ab)) = (before.board.as_ref(), after.board.as_ref()) else { return after };
    if rules(&after) < REPRISE_FROM || ab.level != bb.level || !turned(before, &after) {
        return after;
    }
    let missed = stat(&after, "mismatches") > stat(before, "mismatches");
    let turn = if missed {
        json!({ "matched": false, "score": 0 })
    } else {
        json!({ "matched": true, "score": (stat(&after, "totalScore") - stat(before, "totalScore")).max(0.0) })
    };
    let mut turns: Vec<Value> = after.get("repriseTurns").and_then(Value::as_array).cloned().unwrap_or_default();
    turns.push(turn);
    let skip = turns.len().saturating_sub(REPRISE_MEMORY);
    after.set("repriseTurns", Value::Array(turns[skip..].to_vec()));
    after
}

/// `applySpiralTurn` (`spiral-rules.ts`): a cleared live ring seals and the inner ring is dealt; at par turns, or with
/// no ring left, the floor is survived and cleared.
fn apply_spiral_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    use crate::spiral_rules::{held_seed_ids, seal_spiral_rings, spiral_holds, survive_fields, wipe_footprints};
    let Some(board) = after.board.as_ref() else { return Ok(after) };
    if !spiral_holds(&after, board) || after.status != "playing" {
        return Ok(after);
    }
    let turns = after.nni("turnsThisFloor");
    if turns == before.nni("turnsThisFloor") {
        return Ok(after);
    }
    let seed = format!(
        "spiral:{}:{}:{}:{}",
        js_num(after.run_seed),
        js_num(after.run_rules_version),
        js_num(board.level),
        js_num(after.get("turnsThisFloor").and_then(Value::as_f64).unwrap_or(0.0))
    );
    let sealed = seal_spiral_rings(board, &seed, &held_seed_ids(&after));
    let mut next = after;
    if let Some(sealed_board) = sealed.board {
        next.board = Some(sealed_board);
        let count = next.nni("spiralRingsSealedThisFloor");
        next.set("spiralRingsSealedThisFloor", json!(count + sealed.sealed));
    }
    if !sealed.rings_left || turns >= crate::floor_par::par_turns_for_board(next.board.as_ref()) {
        if let Some(board) = next.board.as_mut() {
            wipe_footprints(board);
        }
        survive_fields(&mut next);
        let board = next.board.clone().unwrap();
        return crate::floor_clear_transition::finalize_level(&next, &board);
    }
    Ok(next)
}

/// `resolveVoidSpew`: up to three pairs (one, and one more per ten links past Inferno) reborn in whole pairs' cells gone
/// from the board, pop casualties first, then every face-down card reshuffled. False when the void stayed shut.
fn void_spew(board: &mut Board, combo_lost: f64, run: &RunState, mismatch_count: f64) -> bool {
    let want = if combo_lost < VOID_SPEW_FROM { 0.0 } else { 3f64.min(1.0 + ((combo_lost - VOID_SPEW_FROM) / 10.0).floor()) };
    if want == 0.0 {
        return false;
    }
    let num = crate::jsmath::num_to_string;
    let mut rng = mulberry(hash_string_to_seed(&format!("void-spew:{}:{}:{}:{}", num(run.run_seed), num(run.run_rules_version), num(board.level), num(mismatch_count))));
    let utility = crate::tile_identity::is_singleton_utility_pair_key;
    let mut gone_by_pair: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        let gone = (tile.state == "matched" || tile.state == "removed") && !tile.truthy("sealed");
        if !gone || utility(&tile.pair_key) {
            continue;
        }
        match gone_by_pair.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some((_, cells)) => cells.push(index),
            None => gone_by_pair.push((tile.pair_key.clone(), vec![index])),
        }
    }
    let whole: Vec<&(String, Vec<usize>)> = gone_by_pair.iter().filter(|(_, c)| c.len() == 2).collect();
    let popped = |e: &&(String, Vec<usize>)| board.tiles[e.1[0]].rest.get("brokenByChunk") == Some(&Value::Bool(true));
    let mut pool: Vec<&(String, Vec<usize>)> = whole.iter().filter(|e| popped(e)).copied().collect();
    pool.extend(whole.iter().filter(|e| !popped(e)).copied());
    let reuse: Vec<Vec<usize>> = pool.into_iter().take(want as usize).map(|(_, c)| c.clone()).collect();
    if reuse.is_empty() {
        return false;
    }
    let fresh = crate::board_layers_rules::fresh_board_faces(&board.tiles, board.level);
    let level = board.level;
    for (slot, cells) in reuse.iter().enumerate() {
        let (symbol, label) = match fresh.get(slot) {
            Some(face) => (face.symbol.clone(), face.label.clone()),
            None => (format!("V{}", slot + 1), format!("Void {}", slot + 1)),
        };
        let pair_key = format!("{}-void-{}-{}", num(level), num(mismatch_count), slot);
        let suit = crate::tile_suit_rules::TILE_SUITS[pick_rng_index(&mut rng, 4)];
        let atomic = crate::board_tile_generation_rules::atomic_variant_for_pair_key(&pair_key);
        for (half, &cell) in cells.iter().enumerate() {
            let mut rest = crate::state::Rest::default();
            rest.insert("symbol".into(), json!(symbol));
            rest.insert("label".into(), json!(label));
            rest.insert("atomicVariant".into(), json!(atomic));
            rest.insert("suit".into(), json!(suit));
            board.tiles[cell] = Tile { id: format!("{}-{}", pair_key, if half == 0 { "A" } else { "B" }), pair_key: pair_key.clone(), state: "hidden".into(), rest: rest.into() };
        }
    }
    let movable: Vec<usize> = (0..board.tiles.len()).filter(|&i| board.tiles[i].state == "hidden" && !utility(&board.tiles[i].pair_key)).collect();
    let mut order: Vec<Tile> = movable.iter().map(|&i| board.tiles[i].clone()).collect();
    let mut index = order.len();
    while index > 1 {
        index -= 1;
        let swap = pick_rng_index(&mut rng, index + 1);
        order.swap(index, swap);
    }
    for (slot, &cell) in movable.iter().enumerate() {
        board.tiles[cell] = order[slot].clone();
    }
    board.matched_pairs = (board.matched_pairs - reuse.len() as f64).max(0.0);
    true
}
