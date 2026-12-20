//! `resolveBoardTurn` for two cards (`board-turn-transition.ts`, through `applyBoardTurnResolveCommand`): the miss
//! path (`turn-mismatch-rules.ts`), the miss bank (`miss-bank.ts`) and the wrapper chain each turn passes through.
//!
//! A match, a Gambit's third card, Triples and the other match rules, and every wrapper whose own rule is not ported
//! are refused at their TS gate.

use serde_json::{json, Map, Value};

use crate::common::{calculate_rating, clear_resolve_state, normalize_session_stats, add_trait_counts, check_no_depth, uniq};
use crate::flip::tiles_are_pair_match;
use crate::realm::{apply_realm_turn_to_run, js_num, resolve_realm_turn, Outcome, RealmTurnInput};
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{nni, nni_value, string_array, Board, RunState, Tile};
use crate::study::normalize_recall_focus;
use crate::{unsupported, Step};

/// The relics whose every hook on the miss path is ported. Any other relic is refused.
const PORTED_RELICS: [&str; 12] = [
    "deep_pockets", "misers_purse", "gilded_chain", "long_look", "tallow_candle", "tide_heart", "moss_heart", "frenzy_dial",
    "second_wind", "lead_apron", "mend_thread", "lodestone",
];
/// Pool relics (`relic-pool-*.ts`) with no hook a miss reaches (`onMiss`, `missCost`, `waiveMiss`, `onComboBreak`; an
/// `onChainLink` fires only when the chain grows), and no other rule on the miss path reads them.
const MISS_INERT_POOL_RELICS: [&str; 29] = [
    "cinder_heart", "bone_heart", "chalk_mark", "whisper_coin", "spyglass", "cartographers_pin", "cornerstone", "keystone",
    "flint", "anvil", "quench_tongs", "scythe", "sickle", "gleaners_basket", "bellows", "fuse_cord", "pendulum",
    "surveyors_chain", "clean_sweep", "heavy_mallet", "conduit_lens", "conduit_coil", "stasis_anchor", "stasis_seal",
    "echo_bell", "compass_needle", "masons_square", "jewelers_loupe", "almanac",
];
/// Mutators that act on a miss and are not ported.
const MISS_MUTATORS: [(&str, &str); 1] = [("magpie_thief", "mutator.magpie_thief")];

const MISS_BANK_CAP: f64 = 4.0;
const MISS_BANK_COMBO_RUNG: f64 = 5.0;
const MISS_BANK_SCALES_FROM: f64 = 73.0;
const MISS_BANK_CAP_PAIRS: f64 = 6.0;
const CAMP_RULES_VERSION: f64 = 58.0;
const CAMP_UPGRADE_MAX_RANK: f64 = 3.0;
const CAMP_UPGRADES: [&str; 4] = ["long_look", "deep_pockets", "gilded_chain", "tallow_candle"];
const GILDED_CHAIN_GOLD: f64 = 2.0;
const RELIC_REWORK_FROM: f64 = 110.0;
const LONG_LOOK_MISSES: f64 = 2.0;
const RELIC_TRIGGER_LOG_MAX: usize = 12;
const RELIC_TRIGGER_TOTALS_MAX: usize = 600;
const VOID_SPEW_FROM: f64 = 16.0;
const FORGOTTEN_TILE_LEDGER_LIMIT: usize = 16;
const HOLD_METER_SEGMENTS: f64 = 6.0;
const REPRISE_FROM: f64 = 83.0;
const REPRISE_MEMORY: usize = 5;
const SLEEPER_RULES_FROM: f64 = 84.0;
const KEEPER_RULES_FROM: f64 = 81.0;
const CARTOGRAPHER_RULES_FROM: f64 = 82.0;
const SPIRAL_RULES_FROM: f64 = 85.0;

fn rules(run: &RunState) -> f64 {
    run.run_rules_version
}

fn arch(board: Option<&Board>) -> Option<&str> {
    board.and_then(|b| b.str("floorArchetypeId"))
}

/// What the whole two-card resolve reads that is not ported, checked on the run before the turn.
fn check_supported(run: &RunState, _board: &Board) -> Result<(), String> {
    check_no_depth(run)?;
    if let Some(id) = run.relics.iter().find(|id| !PORTED_RELICS.contains(&id.as_str()) && !MISS_INERT_POOL_RELICS.contains(&id.as_str())) {
        return unsupported(&format!("relic.{id}"));
    }
    if run.get("evolutions").is_some_and(|v| v.as_array().is_some_and(|a| !a.is_empty())) {
        return unsupported("relic.evolutions");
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
fn element_pair_match(board: &Board, a: &Tile, b: &Tile) -> bool {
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

pub fn resolve_board_turn(run: &RunState) -> Step {
    // `applyBoardTurnResolveCommand`: only a resolving board with two or three cards turned.
    let Some(board) = run.board.as_ref() else { return unsupported("resolve.no_board").map_err(Into::into) };
    if run.status != "resolving" {
        return Err(String::from("resolve.not_resolving").into());
    }
    let flipped = board.flipped_tile_ids.clone();
    if flipped.len() == 3 {
        return Err(String::from("resolve.gambit_three").into());
    }
    if flipped.len() != 2 {
        return Err(String::from("resolve.rejected").into());
    }
    let (Some(first), Some(second)) = (board.tile(&flipped[0]).cloned(), board.tile(&flipped[1]).cloned()) else {
        return Err(String::from("resolve.rejected").into());
    };
    // Two of a three resolved without the third are a miss (`pendingTripleKey`, `isTripleKey`). The Opposites rule acts
    // on the deal only; Element pairs makes two cards of one element a pair (`rekeyElementPair`, not ported).
    let two_of_three = first.pair_key == second.pair_key && string_array(board.rest.get("tripleKeys")).contains(&first.pair_key);
    if !two_of_three {
        if !tiles_are_pair_match(&first, &second) && element_pair_match(board, &first, &second) {
            return Err(String::from("match_rule.element_pairs.rekey").into());
        }
        if tiles_are_pair_match(&first, &second) {
            return Err(String::from("resolve.match").into());
        }
    }
    check_supported(run, board)?;
    let turned = resolve_mismatch(run, board, &flipped, &[first, second], 1.0)?;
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
        if crate::common::has_fold(&turned_back) {
            return unsupported("board.fold");
        }
        let swaps = skittish_swaps(run, &turned_back, tile_ids, &pinned_ids, turns_after);
        flinched = !swaps.is_empty();
        apply_swaps(&mut turned_back, &swaps);
    }
    let (mut spun_board, spotlight_nonce) = rotate_shifting_spotlight(run, turned_back);
    // `resolveRestlessDrift`: every third turn, a few face-down cards trade places.
    let mut drifted = false;
    if run.has_mutator("restless_floor") {
        let swaps = restless_swaps(run, &spun_board, &pinned_ids, turns_after);
        drifted = !swaps.is_empty();
        apply_swaps(&mut spun_board, &swaps);
    }
    let mismatches = nni_value(stats.get("mismatches"));
    let streak = nni_value(stats.get("currentStreak"));
    // `resolveVoidSpew`: only a combo of Inferno or more spews.
    if streak >= VOID_SPEW_FROM {
        return unsupported("void_spew");
    }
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
    missed.set("magpieTheftsThisFloor", json!(run.nni("magpieTheftsThisFloor")));
    missed.set("voidSpewsThisFloor", json!(run.nni("voidSpewsThisFloor")));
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
    let b = missed.board.as_ref().unwrap();
    if b.tiles.iter().any(|t| t.rest.get("turncoat").is_some_and(|v| !v.is_null())) {
        return unsupported("odd_cards.turncoat");
    }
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
fn apply_swaps(board: &mut Board, swaps: &[(usize, usize)]) {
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
        let neighbours: Vec<usize> = crate::common::orthogonal_neighbour_indices(a, crate::common::board_columns(board), board.tiles.len())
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
fn restless_swaps(run: &RunState, board: &Board, pinned: &[String], turns: f64) -> Vec<(usize, usize)> {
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
fn colossus_miss_turn(run: &mut RunState, turns_after: f64) -> Result<(), String> {
    let board = run.board.as_mut().unwrap();
    let Some(colossus) = board.rest.get("colossus").and_then(Value::as_object).cloned() else { return Ok(()) };
    if colossus.get("status").and_then(Value::as_str) != Some("standing") {
        return Ok(());
    }
    let num = |k: &str| colossus.get(k).and_then(Value::as_f64).unwrap_or(f64::NAN);
    let cycle: Vec<Value> = colossus.get("cycle").and_then(Value::as_array).cloned().unwrap_or_default();
    if cycle.is_empty() {
        return unsupported("colossus.cycle");
    }
    let step = num("step");
    let showing = cycle[(step as usize) % cycle.len()].clone();
    let key = format!("colossus:{}:{}", js_num(board.level), js_num(turns_after));
    let hits = num("hits");
    if hits == 0.0 {
        return unsupported("colossus.felled");
    }
    let turns_left = num("turnsLeft") - 1.0;
    if turns_left <= 0.0 {
        return unsupported("colossus.split");
    }
    let fixed = colossus.get("form").and_then(Value::as_str) == Some("fixed");
    let mut next = colossus.clone();
    next.insert("turnsLeft".into(), json!(turns_left));
    next.insert("step".into(), json!(if fixed { 0.0 } else { step + 1.0 }));
    board.rest.insert("colossus".into(), Value::Object(next));
    let event = json!({ "key": key, "kind": "turn", "element": showing, "hits": 0, "hitsLeft": hits, "turnsLeft": turns_left, "pairs": 0 });
    run.set("lastColossusEvent", event);
    let hits_floor = run.nni("colossusHitsThisFloor");
    run.set("colossusHitsThisFloor", json!(hits_floor));
    let splits = run.nni("colossusSplitsThisFloor");
    run.set("colossusSplitsThisFloor", json!(splits));
    let felled = run.nni("colossiFelledThisRun");
    run.set("colossiFelledThisRun", json!(felled));
    Ok(())
}

const HOURGLASS_GOLD: f64 = 3.0;
const HOURGLASS_SCORE: f64 = 60.0;

/// `resolveOddCardTurn` and `applyOddCardTurnToRun` with no Turncoat on the board (refused before): the Hourglasses run.
fn odd_card_turn(run: &mut RunState, turns_after: f64) {
    let board = run.board.as_mut().unwrap();
    if !board.tiles.iter().any(|t| t.rest.get("hourglass").is_some_and(|v| !v.is_null())) {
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
    let level = board.level;
    let key = format!("hourglass:{}:{}", js_num(level), js_num(turns_after));
    let turned = run.nni("turncoatTurnsThisFloor");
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
fn rotate_shifting_spotlight(run: &RunState, mut board: Board) -> (Board, Value) {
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

#[derive(Clone)]
struct Grant {
    floor: f64,
    misses: f64,
}

fn pairs_for_floor(level: f64) -> f64 {
    let floor = level.floor().max(1.0);
    let authored = [4.0, 6.0, 7.0];
    if floor <= 3.0 {
        return authored[floor as usize - 1];
    }
    if floor > 60.0 {
        return (24.0 * 2f64.powf((floor - 60.0) / 30.0)).round().min(4096.0);
    }
    let raw = (7.0 + 2.4 * (floor - 3.0).sqrt()).round();
    raw.max(2.0).min(24.0)
}

fn board_pairs(run: &RunState) -> f64 {
    if rules(run) >= MISS_BANK_SCALES_FROM {
        let level = run.board.as_ref().map(|b| b.level).unwrap_or(1.0);
        pairs_for_floor(nni(level).max(1.0))
    } else {
        0.0
    }
}

/// `relicRank`.
fn relic_rank(run: &RunState, id: &str) -> f64 {
    if !run.has_relic(id) {
        return 0.0;
    }
    let bought = match run.get("storePurchases").and_then(|p| p.get(id)) {
        None | Some(Value::Null) => 1.0,
        Some(v) => v.as_f64().unwrap_or(f64::NAN),
    };
    if rules(run) >= CAMP_RULES_VERSION && CAMP_UPGRADES.contains(&id) {
        CAMP_UPGRADE_MAX_RANK.min((if bought.is_finite() { bought.floor() } else { 1.0 }).max(1.0))
    } else {
        1.0
    }
}

/// `missBankCap` (no Depth, no Glass Crown: refused before).
fn miss_bank_cap(run: &RunState) -> f64 {
    MISS_BANK_CAP + (board_pairs(run) / MISS_BANK_CAP_PAIRS).floor() + relic_rank(run, "deep_pockets")
        - if run.has_relic("misers_purse") { 1.0 } else { 0.0 }
}

fn read_bank(run: &RunState) -> Option<Vec<Grant>> {
    match run.get("missBank") {
        None | Some(Value::Null) => None,
        Some(Value::Array(items)) => Some(
            items
                .iter()
                .map(|g| Grant { floor: g.get("floor").and_then(Value::as_f64).unwrap_or(f64::NAN), misses: g.get("misses").and_then(Value::as_f64).unwrap_or(f64::NAN) })
                .collect(),
        ),
        Some(_) => Some(Vec::new()),
    }
}

fn write_bank(grants: &[Grant]) -> Value {
    Value::Array(grants.iter().map(|g| json!({ "floor": g.floor, "misses": g.misses })).collect())
}

/// `normalizeMissBank`.
fn normalize_bank(grants: &[Grant]) -> Vec<Grant> {
    let mut by_floor: Vec<(f64, f64)> = Vec::new();
    for grant in grants {
        let misses = nni(grant.misses);
        if misses <= 0.0 {
            continue;
        }
        let floor = nni(grant.floor).max(1.0);
        if let Some(entry) = by_floor.iter_mut().find(|(f, _)| *f == floor) {
            entry.1 += misses;
        } else {
            by_floor.push((floor, misses));
        }
    }
    by_floor.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
    by_floor.into_iter().map(|(floor, misses)| Grant { floor, misses }).collect()
}

fn sum_misses(grants: &[Grant]) -> f64 {
    grants.iter().map(|g| nni(g.misses)).sum()
}

fn grant_misses(grants: &[Grant], floor: f64, misses: f64, cap: f64) -> Vec<Grant> {
    let mut all = grants.to_vec();
    all.push(Grant { floor, misses });
    let mut next = normalize_bank(&all);
    let mut over = sum_misses(&next) - cap;
    for grant in next.iter_mut() {
        if over <= 0.0 {
            break;
        }
        let taken = over.min(grant.misses);
        grant.misses -= taken;
        over -= taken;
    }
    normalize_bank(&next)
}

fn spend_miss(grants: &[Grant]) -> Vec<Grant> {
    let mut next = normalize_bank(grants);
    if let Some(first) = next.first_mut() {
        first.misses -= 1.0;
    }
    normalize_bank(&next)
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
fn record_relic_trigger(run: &mut RunState, trigger: Map<String, Value>) {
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

fn trigger(id: &str, effect: &str, amount: f64, tile_ids: Option<Vec<String>>) -> Map<String, Value> {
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
fn relic_miss_waiver(before: &RunState, after: &RunState) -> Option<RunState> {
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
    // `tideHeartFreeMisses`: one from rules 112.
    if after.has_relic("tide_heart") && relic_uses_this_floor(after, "tide_heart") < 1.0 && turned_tide {
        return Some(waive("tide_heart"));
    }
    if after.has_relic("moss_heart") && relic_lives_held(after, "moss_heart") > 0.0 {
        return Some(spend_held("moss_heart"));
    }
    if after.has_relic("frenzy_dial") && relic_lives_held(after, "frenzy_dial") > 0.0 {
        return Some(spend_held("frenzy_dial"));
    }
    // `frenzyDialLivesLeft` from rules 112 is the lives held: answered above. The Gambler's Purse is refused before.
    if after.has_relic("second_wind") && relic_uses_this_floor(after, "second_wind") < 1.0 {
        return Some(waive("second_wind"));
    }
    None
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
fn apply_miss_budget(before: &RunState, turned: RunState) -> Result<RunState, String> {
    if read_bank(&turned).is_none() {
        return Ok(turned);
    }
    let missed_turn = stat(&turned, "mismatches") > stat(before, "mismatches");
    let rank = relic_rank(&turned, "long_look");
    let mut after = if missed_turn { apply_long_look_miss(before, turned, rank) } else { turned };
    let bank = read_bank(&after).unwrap();
    let level = nni(after.board.as_ref().map(|b| b.level).or(before.board.as_ref().map(|b| b.level)).unwrap_or(1.0)).max(1.0);
    let earned = combo_misses_earned(stat(before, "currentStreak"), stat(&after, "currentStreak"));
    if earned > 0.0 {
        let gilded = gilded_chain_gold(&after) * earned;
        let cap = miss_bank_cap(&after);
        after.set("missBank", write_bank(&grant_misses(&bank, level, earned, cap)));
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
    // `chargeMiss`: a relic may forgive the miss (`relicMissWaiver`; no ported pool relic waives).
    if let Some(forgiven) = relic_miss_waiver(before, &after) {
        return Ok(forgiven);
    }
    let left = sum_misses(&normalize_bank(&bank));
    if left > 0.0 {
        let cost = charged; // the Gambler's Purse's wager is refused before
        let mut grants = bank;
        let spend = cost.min(left);
        let mut spent = 0.0;
        while spent < spend {
            grants = spend_miss(&grants);
            spent += 1.0;
        }
        let cap_without = miss_bank_cap(&after) - relic_rank(&after, "deep_pockets");
        if rules(&after) >= RELIC_REWORK_FROM && after.has_relic("deep_pockets") && left > cap_without {
            record_relic_trigger(&mut after, trigger("deep_pockets", "cap", 1.0, None));
        }
        after.set("missBank", write_bank(&grants));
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
    let links = HOLD_METER_SEGMENTS.min(before.nni("holdLinks"));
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
        after.set("holdLinks", json!(HOLD_METER_SEGMENTS.min(links + 1.0)));
    }
    after
}

fn turned(before: &RunState, after: &RunState) -> bool {
    after.nni("turnsThisFloor") != before.nni("turnsThisFloor")
}

/// `applySleeperTurn`: refused where a Sleeper would sleep or wake.
fn apply_sleeper_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    let (Some(bb), Some(ab)) = (before.board.as_ref(), after.board.as_ref()) else { return Ok(after) };
    if rules(&after) < SLEEPER_RULES_FROM || ab.level != bb.level || after.status != "playing" || !turned(before, &after) {
        return Ok(after);
    }
    let was_matched: Vec<&str> = bb.tiles.iter().filter(|t| t.state == "matched").map(|t| t.id.as_str()).collect();
    if ab.tiles.iter().any(|t| t.truthy("sleeper") && t.state == "matched" && !was_matched.contains(&t.id.as_str())) {
        return unsupported("sleepers");
    }
    if after.get("sleepingPairs").and_then(Value::as_array).is_some_and(|a| !a.is_empty()) {
        return unsupported("sleepers");
    }
    Ok(after)
}

fn apply_keeper_turn(_before: &RunState, after: RunState) -> Result<RunState, String> {
    if rules(&after) >= KEEPER_RULES_FROM && after.status == "playing" && arch(after.board.as_ref()) == Some("keeper_hall") {
        return unsupported("floor.keeper_hall");
    }
    Ok(after)
}

fn apply_cartographer_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    if rules(&after) >= CARTOGRAPHER_RULES_FROM
        && after.status == "playing"
        && arch(after.board.as_ref()) == Some("cartographer_hall")
        && after.nni("matchResolutionsThisFloor") != before.nni("matchResolutionsThisFloor")
    {
        return unsupported("floor.cartographer_hall");
    }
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
    if crate::common::has_fold(board) {
        return unsupported("board.fold");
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
        let cells: Vec<usize> = crate::common::orthogonal_neighbour_indices(walker, columns, board.tiles.len())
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
    // `applyWandererSteps`, a footprint of one turn (the Cartographer's Thread is an evolution, refused before).
    let count = steps.len() as f64;
    let board = after.board.as_mut().unwrap();
    for (from, to) in steps {
        let walker = board.tiles[from].clone();
        let mut other = board.tiles[to].clone();
        other.rest.insert("footprint".into(), json!(1));
        board.tiles[from] = other;
        board.tiles[to] = walker;
    }
    let walked = after.nni("wandererStepsThisFloor") + count;
    after.set("wandererStepsThisFloor", json!(walked));
    Ok(after)
}

/// `applyLayerTurn`: `promoteRunBeneath` while the floor plays.
fn apply_layer_turn(_before: &RunState, mut after: RunState) -> Result<RunState, String> {
    if after.status != "playing" && after.status != "resolving" {
        return Ok(after);
    }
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
    crate::realm::release_realm_holds_if_stuck(&mut tiles, &mut dirty);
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

fn apply_warden_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    if arch(after.board.as_ref()) == Some("warden_hall") && after.nni("turnsThisFloor") > before.nni("turnsThisFloor") {
        return unsupported("floor.warden_hall");
    }
    Ok(after)
}

fn live_carve(run: &RunState) -> bool {
    matches!(run.get("carveDirection").and_then(Value::as_str), Some("up" | "down" | "left" | "right"))
}

fn spend_carve_on_pop(before: &RunState, after: RunState) -> Result<RunState, String> {
    if live_carve(before) && live_carve(&after) && after.nni("chunkPairsBrokenThisFloor") > before.nni("chunkPairsBrokenThisFloor") {
        return unsupported("carve");
    }
    Ok(after)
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

fn apply_spiral_turn(before: &RunState, after: RunState) -> Result<RunState, String> {
    if rules(&after) >= SPIRAL_RULES_FROM && arch(after.board.as_ref()) == Some("spiral_hall") && after.status == "playing" && turned(before, &after) {
        return unsupported("floor.spiral_hall");
    }
    Ok(after)
}
