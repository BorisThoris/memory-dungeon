//! The rules-114 relic pool (`relic-pool-rules.ts`, `relic-pool-hooks.ts`, the family files): the shared scratch and
//! trigger helpers, and the hooks ported so far. A hook acts only when its relic is held, ready (`*_POOL_READY`) and
//! the run's rules reach its `relicPoolFromFor`.

use serde_json::{json, Map, Value};

use crate::flip::WILD_PAIR_KEY;
use crate::jsmath::num_to_string;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{nni, nni_value, string_array, Board, RunState, Tile};

pub const RELIC_POOL_FROM: u32 = 114;
const RELIC_TRIGGER_LOG_MAX: usize = 12;
const RELIC_TRIGGER_TOTALS_MAX: usize = 600;

/// Every ready pool relic (`RELIC_POOL_READY`), with the rules it acts from (`relicPoolFromFor`), in hook order
/// (`RELIC_POOL_HOOKS`: trait, board, risk, wayfinding, kindling, workshop, loom, harvest, forge).
pub const READY: &[(&str, u32)] = &[
    ("lead_apron", 114),
    ("conduit_coil", 114),
    ("stasis_anchor", 114),
    ("cinder_heart", 114),
    ("bone_heart", 114),
    ("cartographers_pin", 114),
    ("hot_streak", 114),
    ("blood_price", 114),
    ("mend_thread", 114),
    ("compass_needle", 117),
    ("masons_square", 118),
    ("lodestone", 118),
    ("bellows", 119),
    ("jewelers_loupe", 120),
    ("gravediggers_spade", 120),
    ("pendulum", 123),
    ("scythe", 126),
    ("flint", 127),
];

/// The live pool relics on this run, in hook order (`live`).
pub fn live(run: &RunState) -> Vec<&'static str> {
    if run.rules() < RELIC_POOL_FROM {
        return Vec::new();
    }
    READY
        .iter()
        .filter(|(id, from)| run.has_relic(id) && run.rules() >= *from)
        .map(|(id, _)| *id)
        .collect()
}

/// `inStudy`: a card turned while the study's clock runs is a Flurry grab.
pub fn in_study(before: &RunState) -> bool {
    before.timer_state.memorize_remaining_ms.is_some()
}

fn showable(tile: &Tile) -> bool {
    tile.state == "hidden" && tile.pair_key != WILD_PAIR_KEY
}

fn real_card(tile: &Tile) -> bool {
    tile.pair_key != WILD_PAIR_KEY
}

fn object(run: &RunState, key: &str) -> Map<String, Value> {
    run.get(key).and_then(Value::as_object).cloned().unwrap_or_default()
}

/// `poolFloorScratch`.
pub fn floor_scratch(run: &RunState, id: &str) -> Map<String, Value> {
    object(run, "relicPoolFloorState").get(id).and_then(Value::as_object).cloned().unwrap_or_default()
}

/// `withPoolFloorScratch`.
pub fn with_floor_scratch(run: &mut RunState, id: &str, scratch: Map<String, Value>) {
    let mut state = object(run, "relicPoolFloorState");
    state.insert(id.to_string(), Value::Object(scratch));
    run.set("relicPoolFloorState", Value::Object(state));
}

/// `relicUsesThisFloor`.
pub fn uses_this_floor(run: &RunState, id: &str) -> f64 {
    nni_value(object(run, "relicUsesThisFloor").get(id))
}

/// `countRelicUse`.
pub fn count_use(run: &mut RunState, id: &str) {
    let mut uses = object(run, "relicUsesThisFloor");
    let next = uses_this_floor(run, id) + 1.0;
    uses.insert(id.to_string(), next.into());
    run.set("relicUsesThisFloor", Value::Object(uses));
}

/// `recordRelicTrigger`: `trigger` holds id, effect, amount and any extra fields, in the TS's order.
pub fn record_trigger(run: &mut RunState, mut trigger: Map<String, Value>, floor: Option<f64>) {
    let log: Vec<Value> = run.get("relicTriggers").and_then(Value::as_array).cloned().unwrap_or_default();
    let seq = log.last().map(|e| nni_value(e.get("seq"))).unwrap_or(0.0) + 1.0;
    let floor = floor.unwrap_or_else(|| run.board.as_ref().map(|b| b.level).unwrap_or(0.0));
    trigger.insert("seq".into(), seq.into());
    trigger.insert("floor".into(), floor.into());
    let entry = Value::Object(trigger);
    let mut log = log;
    log.push(entry.clone());
    let skip = log.len().saturating_sub(RELIC_TRIGGER_LOG_MAX);
    run.set("relicTriggers", Value::Array(log.split_off(skip)));
    // `countTrigger`.
    let mut totals: Vec<Value> = run.get("relicTriggerTotals").and_then(Value::as_array).cloned().unwrap_or_default();
    let amount = entry.get("amount").and_then(Value::as_f64).filter(|a| a.is_finite()).map(|a| a.max(0.0)).unwrap_or(0.0);
    let id = entry.get("id").cloned().unwrap_or(Value::Null);
    let at = totals.iter().position(|row| row.get("floor").and_then(Value::as_f64) == Some(floor) && row.get("id") == Some(&id));
    match at {
        None => {
            totals.push(json!({ "floor": floor, "id": id, "times": 1, "amount": amount }));
            let skip = totals.len().saturating_sub(RELIC_TRIGGER_TOTALS_MAX);
            totals = totals.split_off(skip);
        }
        Some(at) => {
            let row = totals[at].as_object_mut().expect("row");
            let times = row.get("times").and_then(Value::as_f64).unwrap_or(0.0) + 1.0;
            let total = row.get("amount").and_then(Value::as_f64).unwrap_or(0.0) + amount;
            row.insert("times".into(), times.into());
            row.insert("amount".into(), total.into());
        }
    }
    run.set("relicTriggerTotals", Value::Array(totals));
}

/// `lightPoolCards`: true when anything new was lit (the TS returns the same run otherwise).
pub fn light_cards(run: &mut RunState, id: &str, tile_ids: &[String], effect: &str) -> bool {
    let mut lit: Vec<String> = Vec::new();
    for tile_id in string_array(run.get("lanternLitTileIds")) {
        if !lit.contains(&tile_id) {
            lit.push(tile_id);
        }
    }
    let hidden: Vec<&str> =
        run.board.as_ref().map(|b| b.tiles.iter().filter(|t| t.state == "hidden").map(|t| t.id.as_str()).collect()).unwrap_or_default();
    let mut fresh: Vec<String> = Vec::new();
    for tile_id in tile_ids {
        if !fresh.contains(tile_id) && hidden.contains(&tile_id.as_str()) && !lit.contains(tile_id) {
            fresh.push(tile_id.clone());
        }
    }
    if fresh.is_empty() {
        return false;
    }
    lit.extend(fresh.iter().cloned());
    run.set("lanternLitTileIds", lit.into());
    let mut trigger = Map::new();
    trigger.insert("id".into(), id.into());
    trigger.insert("effect".into(), effect.into());
    trigger.insert("amount".into(), (fresh.len() as f64).into());
    trigger.insert("tileIds".into(), fresh.into());
    record_trigger(run, trigger, None);
    true
}

/// The ids of the face-down partners of `tile` (`partnersHidden`, `pairedHidden`).
fn partners_hidden(board: &Board, tile: &Tile) -> Vec<String> {
    board.tiles.iter().filter(|o| o.id != tile.id && o.pair_key == tile.pair_key && showable(o)).map(|o| o.id.clone()).collect()
}

fn first_card_of_turn(run: &RunState, tile_id: &str) -> bool {
    run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.len() == 1 && b.flipped_tile_ids[0] == tile_id)
}

fn turned_tile<'a>(run: &'a RunState, tile_id: &str) -> Option<&'a Tile> {
    run.board.as_ref()?.tile(tile_id).filter(|t| t.state == "flipped")
}

/// `noteTurned` (forge: unchanged when already noted).
fn note_turned_forge(run: &mut RunState, id: &str, tile_id: &str) {
    let mut scratch = floor_scratch(run, id);
    let mut turned = string_array(scratch.get("tileIds"));
    if turned.iter().any(|t| t == tile_id) {
        return;
    }
    turned.push(tile_id.to_string());
    scratch.insert("tileIds".into(), turned.into());
    with_floor_scratch(run, id, scratch);
}

/// `noteTurned` (harvest: always rewrites the scratch).
fn note_turned_harvest(run: &mut RunState, id: &str, tile_id: &str) {
    let mut scratch = floor_scratch(run, id);
    let mut turned = string_array(scratch.get("tileIds"));
    if !turned.iter().any(|t| t == tile_id) {
        turned.push(tile_id.to_string());
    }
    scratch.insert("tileIds".into(), turned.into());
    with_floor_scratch(run, id, scratch);
}

/// `onPoolPeek`: the live relics answer a peek; only the Jeweler's Loupe does (`relic-pool-workshop.ts`), showing the
/// peeked card's partners, twice a floor.
pub fn on_pool_peek(before: &RunState, run: &mut RunState, tile_id: &str) {
    for id in live(before) {
        if id != "jewelers_loupe" || uses_this_floor(run, id) >= 2.0 {
            continue;
        }
        let Some(peeked) = run.board.as_ref().and_then(|b| b.tile(tile_id)).filter(|t| real_card(t)).cloned() else { continue };
        let board = run.board.as_ref().unwrap();
        let paired: Vec<String> = board.tiles.iter().filter(|o| o.id != peeked.id && o.pair_key == peeked.pair_key && showable(o)).map(|o| o.id.clone()).collect();
        if light_cards(run, id, &paired, "reveal") {
            count_use(run, id);
        }
    }
}

/// `onPoolFlip`: the live relics answer a card the player turned. `before` is the run before the flip.
pub fn on_pool_flip(before: &RunState, run: &mut RunState, tile_id: &str) -> Result<(), String> {
    for id in live(before) {
        if run.board.is_none() {
            continue;
        }
        match id {
            "bone_heart" => {
                if uses_this_floor(run, "bone_heart") >= 1.0 {
                    continue;
                }
                if turned_tile(run, tile_id).and_then(Tile::suit) != Some("bone") {
                    continue;
                }
                let bones: Vec<String> = run.board.as_ref().unwrap().tiles.iter().filter(|t| t.suit() == Some("bone") && showable(t)).map(|t| t.id.clone()).collect();
                if light_cards(run, "bone_heart", &bones, "reveal") {
                    count_use(run, "bone_heart");
                }
            }
            "compass_needle" => {
                // Rules 118: it stands aside on the turns a Zone's close replays.
                if replaying(run) && run.run_rules_version >= 118.0 {
                    continue;
                }
                if in_study(before) || !first_card_of_turn(run, tile_id) {
                    continue;
                }
                let board = run.board.as_ref().unwrap();
                let index = board.tile_index(tile_id).unwrap();
                let Some(turned) = turned_tile(run, tile_id).filter(|t| real_card(t)).cloned() else { continue };
                let cols = board.rest.get("columns").and_then(Value::as_f64).unwrap_or(1.0).floor().max(1.0) as usize;
                let share = |a: usize, b: usize| a != b && (a / cols == b / cols || a % cols == b % cols);
                let partners: Vec<String> = board
                    .tiles
                    .iter()
                    .enumerate()
                    .filter(|(cell, t)| *cell != index && t.pair_key == turned.pair_key && showable(t) && share(index, *cell))
                    .map(|(_, t)| t.id.clone())
                    .collect();
                light_cards(run, "compass_needle", &partners, "reveal");
            }
            "lodestone" => {
                if in_study(before) || replaying(run) || floor_scratch(run, "lodestone").get("armed") != Some(&Value::Bool(true)) {
                    continue;
                }
                if !first_card_of_turn(run, tile_id) {
                    continue;
                }
                let Some(turned) = turned_tile(run, tile_id).filter(|t| real_card(t)).cloned() else { continue };
                let partners = partners_hidden(run.board.as_ref().unwrap(), &turned);
                if partners.is_empty() {
                    continue;
                }
                light_cards(run, "lodestone", &partners, "reveal");
                with_floor_scratch(run, "lodestone", Map::new());
                count_use(run, "lodestone");
            }
            "pendulum" => {
                if in_study(before) || replaying(run) {
                    continue;
                }
                let Some(turned) = turned_tile(run, tile_id).cloned() else { continue };
                let count = nni_value(floor_scratch(run, "pendulum").get("count")) + 1.0;
                let open = uses_this_floor(run, "pendulum") < 4.0;
                let mut scratch = Map::new();
                scratch.insert("count".into(), count.into());
                with_floor_scratch(run, "pendulum", scratch);
                if count % 3.0 != 0.0 || !open || !real_card(&turned) {
                    continue;
                }
                let partners = partners_hidden(run.board.as_ref().unwrap(), &turned);
                if light_cards(run, "pendulum", &partners, "reveal") {
                    count_use(run, "pendulum");
                }
            }
            "scythe" => {
                if !in_study(before) {
                    note_turned_harvest(run, "scythe", tile_id);
                }
            }
            "flint" => {
                if !in_study(before) {
                    note_turned_forge(run, "flint", tile_id);
                }
            }
            // Live relics with no flip hook.
            _ => {}
        }
    }
    Ok(())
}

// ---- onMatch (`onPoolMatch`), the ready relics that answer a match, in hook order ----

/// `PoolMatchContext` minus `before` and `takePair` (the take is `takePairOffBoard`, as the match passes it).
pub struct PoolMatch<'a> {
    pub tiles: [&'a Tile; 2],
    pub clears: bool,
    pub pop_pairs: f64,
}

const CONDUIT_COIL_CARDS: usize = 2;
const CINDER_HEART_LIT_FROM_114: f64 = 2.0;
const CARTOGRAPHERS_PIN_CARDS: usize = 1;
const HOT_STREAK_MATCH_GOLD: f64 = 1.0;
const MEND_THREAD_MISSES: f64 = 1.0;
const MEND_THREAD_LIVES: f64 = 1.0;
const GRAVEDIGGERS_SPADE_PER_FLOOR: f64 = 2.0;
const SCYTHE_EVERY: f64 = 2.0;
const SCYTHE_PER_FLOOR: f64 = 3.0;
const FLINT_PER_FLOOR: f64 = 3.0;

fn carries(tiles: &[&Tile; 2], kind: &str) -> bool {
    tiles.iter().any(|t| t.rest.get("tileTraitKind").and_then(Value::as_str) == Some(kind))
}

fn index_of(board: &Board, id: &str) -> Option<usize> {
    board.tiles.iter().position(|t| t.id == id)
}

fn cols_of(board: &Board) -> usize {
    crate::common::board_columns(board).floor().max(1.0) as usize
}

/// `sidesTouching`.
fn sides_touching(board: &Board, index: usize) -> usize {
    let count = board.tiles.len();
    let cols = cols_of(board);
    let col = index % cols;
    (index >= cols) as usize + (index + cols < count) as usize + (col > 0) as usize + (col + 1 < cols && index + 1 < count) as usize
}

fn on_board_edge(board: &Board, index: usize) -> bool {
    index < board.tiles.len() && sides_touching(board, index) <= 3
}

/// `acrossBoard`.
fn across_board(board: &Board, index: usize) -> Option<usize> {
    if index >= board.tiles.len() {
        return None;
    }
    let cols = cols_of(board);
    let rows = board.tiles.len().div_ceil(cols);
    let across = (rows - 1 - index / cols) * cols + (cols - 1 - index % cols);
    (across != index && across < board.tiles.len()).then_some(across)
}

fn matched_cells(before: &Board, tiles: &[&Tile; 2]) -> Vec<usize> {
    tiles.iter().filter_map(|t| index_of(before, &t.id)).collect()
}

fn pay_gold(run: &mut RunState, id: &str, amount: f64) {
    let paid = nni(amount);
    if paid > 0.0 {
        let gold = run.nni("gold") + paid;
        run.set("gold", json!(gold));
        let mut t = Map::new();
        t.insert("id".into(), id.into());
        t.insert("effect".into(), "gold".into());
        t.insert("amount".into(), json!(paid));
        record_trigger(run, t, None);
    }
}

fn trigger_map(id: &str, effect: &str, amount: f64, tile_ids: Option<&[String]>) -> Map<String, Value> {
    let mut t = Map::new();
    t.insert("id".into(), id.into());
    t.insert("effect".into(), effect.into());
    t.insert("amount".into(), json!(amount));
    if let Some(ids) = tile_ids {
        t.insert("tileIds".into(), ids.to_vec().into());
    }
    t
}

/// `traitLightBeside`. Folded boards are refused before a match resolves.
fn trait_light_beside(run: &RunState, matched: &[String], max: usize, salt: &str) -> Vec<String> {
    let Some(board) = run.board.as_ref() else { return vec![] };
    if max == 0 {
        return vec![];
    }
    let lit = string_array(run.get("lanternLitTileIds"));
    let columns = crate::common::board_columns(board);
    let mut touching: Vec<usize> = Vec::new();
    for id in matched {
        let Some(index) = index_of(board, id) else { continue };
        for nb in crate::common::orthogonal_neighbour_indices(index, columns, board.tiles.len(), crate::common::fold_of(board).as_ref()) {
            if let Some(t) = board.tiles.get(nb) {
                if t.state == "hidden" && !lit.contains(&t.id) && !touching.contains(&nb) {
                    touching.push(nb);
                }
            }
        }
    }
    touching.sort_unstable();
    if touching.len() <= max {
        return touching.iter().map(|&i| board.tiles[i].id.clone()).collect();
    }
    let seed = format!(
        "{salt}:{}:{}:{}:{}",
        num_to_string(run.run_seed),
        num_to_string(run.run_rules_version),
        num_to_string(board.level),
        num_to_string(run.nni("turnsThisFloor"))
    );
    let mut rng = mulberry(hash_string_to_seed(&seed));
    let mut picked = Vec::new();
    while picked.len() < max && !touching.is_empty() {
        let i = touching.remove(pick_rng_index(&mut rng, touching.len()));
        picked.push(board.tiles[i].id.clone());
    }
    picked
}

fn pairs_left(board: &Board) -> usize {
    let mut keys: Vec<&str> = Vec::new();
    for t in board.tiles.iter().filter(|t| real_card(t) && (t.state == "hidden" || t.state == "flipped")) {
        if !keys.contains(&t.pair_key.as_str()) {
            keys.push(&t.pair_key);
        }
    }
    keys.len()
}

/// Real pairs still on the board, by first appearance (a JS `Map` keeps insertion order).
fn by_key(board: &Board) -> Vec<(String, Vec<usize>)> {
    let mut out: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, t) in board.tiles.iter().enumerate() {
        if !real_card(t) || t.state == "removed" || t.state == "matched" {
            continue;
        }
        match out.iter_mut().find(|(k, _)| *k == t.pair_key) {
            Some((_, v)) => v.push(index),
            None => out.push((t.pair_key.clone(), vec![index])),
        }
    }
    out
}

/// `reapTarget` (harvest) and the Spade's `spadeTarget` (`suit` set): the pair to take, nearest the match (or widest).
fn reap_target(board: &Board, cells: &[usize], turned: &[String], lay: &Board, widest: bool, suit: Option<Option<&str>>) -> Option<String> {
    if pairs_left(board) <= 1 {
        return None;
    }
    let cols = cols_of(board);
    let steps = |a: usize, b: usize| (a / cols).abs_diff(b / cols) + (a % cols).abs_diff(b % cols);
    let mut best: Option<(String, usize, usize, usize)> = None; // key, distance, first, span
    // The Fold (`board-fold-rules.ts`): nothing is taken through the wall, and through the door only from a match in it.
    let seeds: Vec<f64> = cells.iter().map(|&c| c as f64).collect();
    let rooms: Option<Vec<u8>> = (crate::board_fold_rules::board_fold(board).is_some() && !crate::board_fold_rules::fold_door_open_for(board, &seeds))
        .then(|| cells.iter().map(|&c| crate::board_fold_rules::fold_room_of(board, c)).collect());
    for (key, indexes) in by_key(board) {
        if indexes.len() != 2 {
            continue;
        }
        let bad = indexes.iter().any(|&i| {
            let t = &board.tiles[i];
            t.state != "hidden" || if let Some(s) = suit { t.suit() != s } else { turned.contains(&t.id) }
        });
        if bad {
            continue;
        }
        let laid: Vec<Option<usize>> = indexes.iter().map(|&i| index_of(lay, &board.tiles[i].id)).collect();
        if laid.iter().any(|l| l.map_or(true, |l| lay.tiles[l].state != "hidden")) {
            continue;
        }
        // The rooms are read where the cards lay as the turn began.
        if let Some(rooms) = &rooms {
            if laid.iter().any(|l| l.map_or(true, |l| !rooms.contains(&crate::board_fold_rules::fold_room_of(board, l)))) {
                continue;
            }
        }
        let distance: usize = indexes.iter().map(|&i| cells.iter().map(|&c| steps(i, c)).sum::<usize>()).sum();
        let first = *indexes.iter().min().unwrap();
        if suit.is_some() {
            if best.as_ref().map_or(true, |b| distance < b.1 || (distance == b.1 && first < b.2)) {
                best = Some((key, distance, first, 0));
            }
            continue;
        }
        let span = if widest { steps(indexes[0], indexes[1]) } else { 0 };
        let closer = best.as_ref().map_or(true, |b| distance < b.1 || (distance == b.1 && first < b.2));
        if best.as_ref().map_or(true, |b| span > b.3 || (span == b.3 && closer)) {
            best = Some((key, distance, first, span));
        }
    }
    best.map(|b| b.0)
}

/// A pair taken by a relic: as a bomb takes it, but no power spent, and a light on it goes with it.
fn relic_take(run: &RunState, id: &str, key: &str) -> Result<RunState, String> {
    let board = run.board.as_ref().expect("board");
    let ids: Vec<String> = board.tiles.iter().filter(|t| t.pair_key == key).map(|t| t.id.clone()).collect();
    let mut taken = crate::powers::take_pair_off_board(run, key).map_err(|r| match r {
        crate::Refusal::Unsupported(f) => f,
    })?;
    match run.get("powersUsedThisRun") {
        Some(v) => taken.set("powersUsedThisRun", v.clone()),
        None => {
            taken.rest.remove("powersUsedThisRun");
        }
    }
    if let Some(Value::Array(_)) = run.get("lanternLitTileIds") {
        let kept: Vec<String> = string_array(run.get("lanternLitTileIds")).into_iter().filter(|i| !ids.contains(i)).collect();
        taken.set("lanternLitTileIds", kept.into());
    }
    record_trigger(&mut taken, trigger_map(id, "pop", 1.0, Some(&ids)), None);
    count_use(&mut taken, id);
    Ok(taken)
}

/// A turn a Zone's close replays (`zoneReplaying`).
fn replaying(run: &RunState) -> bool {
    run.get("zoneReplaying") == Some(&Value::Bool(true))
}

fn player_match(before: &RunState, run: &RunState, ctx: &PoolMatch) -> bool {
    !ctx.clears
        && !in_study(before)
        && run.get("zoneReplaying") != Some(&Value::Bool(true))
        && !before.get("holding").is_some_and(crate::state::js_truthy)
        && run.board.is_some()
        && before.board.is_some()
}

fn scratch_ids(run: &RunState, id: &str) -> Vec<String> {
    string_array(floor_scratch(run, id).get("tileIds"))
}

/// `onPoolMatch(before, run, ctx)`.
pub fn on_pool_match(before: &RunState, run: &mut RunState, ctx: &PoolMatch) -> Result<(), String> {
    let matched: Vec<String> = ctx.tiles.iter().map(|t| t.id.clone()).collect();
    for id in live(before) {
        match id {
            "conduit_coil" => {
                if carries(&ctx.tiles, "conduit") {
                    let ids = trait_light_beside(run, &matched, CONDUIT_COIL_CARDS, "conduit-coil");
                    light_cards(run, id, &ids, "light");
                }
            }
            "cinder_heart" => {
                if ctx.clears || ctx.tiles[0].suit() != Some("ember") || run.board.is_none() {
                    continue;
                }
                let lit = string_array(run.get("lanternLitTileIds"));
                let mut board = run.board.clone().unwrap();
                for t in board.tiles.iter_mut() {
                    if lit.contains(&t.id) && t.state == "hidden" {
                        t.state = "flipped".into();
                    }
                }
                let fresh = crate::match_turn_rules::resolve_lantern_light(&board, &matched, run.nni("turnsThisFloor"), run.run_seed, run.run_rules_version, CINDER_HEART_LIT_FROM_114);
                light_cards(run, id, &fresh, "light");
            }
            "cartographers_pin" => {
                let (Some(bb), Some(rb)) = (before.board.as_ref(), run.board.clone()) else { continue };
                if ctx.clears {
                    continue;
                }
                let lit = string_array(run.get("lanternLitTileIds"));
                for index in matched_cells(bb, &ctx.tiles) {
                    if !on_board_edge(bb, index) {
                        continue;
                    }
                    let target = across_board(&rb, index).and_then(|a| rb.tiles.get(a));
                    if let Some(t) = target {
                        if t.state == "hidden" && !lit.contains(&t.id) && showable(t) {
                            let ids: Vec<String> = vec![t.id.clone()].into_iter().take(CARTOGRAPHERS_PIN_CARDS).collect();
                            light_cards(run, id, &ids, "light");
                            break;
                        }
                    }
                }
            }
            "hot_streak" => {
                if crate::chain_tier_rules::run_chain_tier(before) == "fever" {
                    pay_gold(run, id, HOT_STREAK_MATCH_GOLD);
                }
            }
            "mend_thread" => {
                let s = floor_scratch(run, id);
                let misses = nni_value(s.get("count"));
                if misses >= MEND_THREAD_MISSES && uses_this_floor(run, id) < MEND_THREAD_LIVES {
                    let mut n = Map::new();
                    n.insert("count".into(), json!(misses));
                    n.insert("armed".into(), true.into());
                    with_floor_scratch(run, id, n);
                }
            }
            "masons_square" => {
                let (Some(bb), Some(rb)) = (before.board.as_ref(), run.board.clone()) else { continue };
                if ctx.clears || run.get("zoneReplaying") == Some(&Value::Bool(true)) {
                    continue;
                }
                let cells: Vec<Option<usize>> = ctx.tiles.iter().map(|t| index_of(bb, &t.id)).collect();
                let (Some(a), Some(b)) = (cells[0], cells[1]) else { continue };
                let cols = cols_of(bb);
                let (ra, ca, rbw, cb) = (a / cols, a % cols, b / cols, b % cols);
                let corners: Vec<usize> = if ra == rbw || ca == cb { vec![] } else { vec![ra * cols + cb, rbw * cols + ca] };
                let ids: Vec<String> = corners.iter().filter_map(|&i| rb.tiles.get(i)).filter(|t| showable(t)).map(|t| t.id.clone()).collect();
                light_cards(run, id, &ids, "light");
            }
            "bellows" => {
                if ctx.clears || run.get("zoneReplaying") == Some(&Value::Bool(true)) {
                    continue;
                }
                let combo = nni_value(before.stats.get("currentStreak"));
                let stage = crate::combo_heat_rules::combo_heat_stage(combo);
                // `bellowsHeatStage` is the stage one up, except Cold and the top stage, which stay.
                if stage == "cold" || stage == "legendary" {
                    continue;
                }
                let was = string_array(before.get("lanternLitTileIds"));
                let lit: Vec<String> = string_array(run.get("lanternLitTileIds")).into_iter().filter(|i| !was.contains(i)).collect();
                if !lit.is_empty() {
                    let n = lit.len() as f64;
                    record_trigger(run, trigger_map(id, "light", n, Some(&lit)), None);
                }
            }
            "gravediggers_spade" => {
                if ctx.clears
                    || in_study(before)
                    || run.get("zoneReplaying") == Some(&Value::Bool(true))
                    || before.get("holding").is_some_and(crate::state::js_truthy)
                    || run.board.is_none()
                    || before.board.is_none()
                {
                    continue;
                }
                let first = ctx.tiles[0];
                if !real_card(first) {
                    continue;
                }
                let row_tile = scratch_ids(run, id).first().cloned();
                let row_suit = row_tile.as_ref().and_then(|tid| run.board.as_ref().unwrap().tile(tid)).map(|t| t.suit().map(str::to_string));
                let row_scratch = |run: &mut RunState| {
                    let mut n = Map::new();
                    n.insert("tileIds".into(), vec![first.id.clone()].into());
                    with_floor_scratch(run, id, n);
                };
                let open = uses_this_floor(run, id) < GRAVEDIGGERS_SPADE_PER_FLOOR;
                // `rowSuit == null`: no row, or its card's suit is null/absent.
                let row_suit = row_suit.flatten();
                if row_suit.is_none() || row_suit.as_deref() != first.suit() || !open {
                    row_scratch(run);
                    continue;
                }
                let bb = before.board.as_ref().unwrap();
                let cells: Vec<usize> = ctx.tiles.iter().filter_map(|t| index_of(bb, &t.id)).collect();
                let key = reap_target(run.board.as_ref().unwrap(), &cells, &[], bb, false, Some(first.suit()));
                let Some(key) = key else {
                    row_scratch(run);
                    continue;
                };
                let mut dug = relic_take(run, id, &key)?;
                with_floor_scratch(&mut dug, id, Map::new());
                *run = dug;
            }
            "scythe" => {
                if !player_match(before, run, ctx) {
                    continue;
                }
                let mut s = floor_scratch(run, id);
                let count = s.get("count").and_then(Value::as_f64).unwrap_or(0.0) + 1.0;
                s.insert("count".into(), json!(count));
                with_floor_scratch(run, id, s);
                if count % SCYTHE_EVERY == 0.0 && uses_this_floor(run, id) < SCYTHE_PER_FLOOR {
                    let bb = before.board.as_ref().unwrap();
                    let cells: Vec<usize> = ctx.tiles.iter().filter_map(|t| index_of(bb, &t.id)).collect();
                    if let Some(key) = reap_target(run.board.as_ref().unwrap(), &cells, &scratch_ids(run, id), bb, false, None) {
                        *run = relic_take(run, id, &key)?;
                    }
                }
            }
            "flint" => {
                if !player_match(before, run, ctx) || nni(ctx.pop_pairs) != 0.0 {
                    continue;
                }
                if uses_this_floor(run, id) < FLINT_PER_FLOOR {
                    let bb = before.board.as_ref().unwrap();
                    let cells: Vec<usize> = ctx.tiles.iter().filter_map(|t| index_of(bb, &t.id)).collect();
                    if let Some(key) = reap_target(run.board.as_ref().unwrap(), &cells, &scratch_ids(run, id), bb, true, None) {
                        *run = relic_take(run, id, &key)?;
                    }
                }
            }
            _ => {}
        }
    }
    Ok(())
}

/// `onPoolFloorClear`: on a floor clear, with `lastLevelResult` written. Of the pool's hooks only Clean Sweep answers a
/// clear, and it is held back (not in `READY`), so no live relic acts: the run is the one it was.
pub fn on_pool_floor_clear(_before: &RunState, run: RunState) -> RunState {
    debug_assert!(!READY.iter().any(|(id, _)| *id == "clean_sweep"), "Clean Sweep became ready: port its onFloorClear");
    run
}
