//! The realm's part of a turn: `resolveRealmTurn` and `applyRealmTurnToRun` (`realm-weather-rules.ts`), with what they
//! read from `realm-rules.ts`, `realm-sway-rules.ts`, `element-resonance-rules.ts`, `element-alchemy-rules.ts`,
//! `realm-hold-policy.ts` and `realm-carryover-rules.ts`.
//!
//! Ported: the sway, a miss's shed stacks and charges, frostbite, the clocks (frost and fuses, burnouts and their
//! spread), the hold policy, and the run fields the turn writes. Refused (fail closed): a match's realm answer and
//! cast, a sway tip, backlash, the weather clock (raging floors), a Fold.

use serde_json::{json, Map, Value};

use crate::common::{board_columns, has_fold, is_wild_pair_key, orthogonal_neighbour_indices, uniq};
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{js_truthy, nni, nni_value, string_array, Board, RunState, Tile};

pub const REALM_IDS: [&str; 5] = ["frost", "ember", "tide", "storm", "grove"];
const SUIT_ORDER: [&str; 4] = ["ember", "tide", "moss", "bone"];
const GROUND_SUITS: [&str; 4] = ["ember", "tide", "bone", "moss"];
const REALM_SWAY_TIP: f64 = 5.0;
const REALM_SWAY_TIPS_PER_FLOOR: f64 = 1.0;
const FROSTBITE_TURNS: f64 = 2.0;
const FROSTBITE_TURNS_RAGING: f64 = 3.0;
const WILDFIRE_FUSE: f64 = 3.0;
const WILDFIRE_MAX_BURNING: usize = 4;
const BURNOUT_GOLD: f64 = 1.0;
const DEPTH_BACKLASH_WILD: f64 = 3.0;
const DEPTH_BACKLASH_CALM: f64 = 6.0;
const DEPTH_PER_REACH: f64 = 4.0;
const MIN_HELD_PAIRS: usize = 2;
const FEATURED_RECIPE_WEATHER_GUARD_FROM: f64 = 65.0;
const ELEMENT_REACTION_KINDS: [&str; 6] = ["steam", "blaze", "melt", "freezeover", "flood", "frostbloom"];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Outcome {
    Match,
    Miss,
}

pub fn suit_realm(suit: &str) -> &'static str {
    match suit {
        "ember" => "ember",
        "tide" => "tide",
        "moss" => "grove",
        _ => "frost",
    }
}

/// `runRealmId`.
pub fn run_realm_id(run: &RunState) -> Option<String> {
    run.get("realmId").and_then(Value::as_str).filter(|id| REALM_IDS.contains(id)).map(str::to_string)
}

/// `runRealmSecondaryId`.
pub fn run_realm_secondary_id(run: &RunState) -> Option<String> {
    let secondary = run.get("realmSecondaryId").and_then(Value::as_str).filter(|id| REALM_IDS.contains(id))?;
    if Some(secondary) == run.get("realmId").and_then(Value::as_str) {
        return None;
    }
    Some(secondary.to_string())
}

/// `runRealmSeverity`.
pub fn run_realm_severity(run: &RunState) -> String {
    match run.get("realmSeverity").and_then(Value::as_str) {
        Some(s @ ("calm" | "wild" | "raging")) => s.to_string(),
        _ => "calm".to_string(),
    }
}

fn severity_reach(severity: &str) -> f64 {
    if severity == "raging" {
        2.0
    } else {
        1.0
    }
}

/// `realmAttunementLevel`.
pub fn realm_attunement_level(run: &RunState, realm: Option<&str>) -> f64 {
    match realm {
        Some(id) => nni_value(run.get("realmAttunement").and_then(|a| a.get(id))),
        None => 0.0,
    }
}

fn realm_backlash_runs(severity: &str, depth: f64) -> bool {
    severity == "raging" || (severity == "wild" && nni(depth) >= DEPTH_BACKLASH_WILD) || nni(depth) >= DEPTH_BACKLASH_CALM
}

/// `isRealmWeatherTurn`: the clock runs on raging floors only.
fn is_realm_weather_turn(realm_id: &str, severity: &str, turns: f64) -> bool {
    if severity != "raging" {
        return false;
    }
    let turns = nni(turns);
    turns > 0.0 && turns % realm_interval_for(realm_id, severity) == 0.0
}

/// `realmIntervalFor`: the realm's interval, less one when raging, never under two.
fn realm_interval_for(realm_id: &str, severity: &str) -> f64 {
    let base = match realm_id {
        "frost" | "storm" => 4.0,
        _ => 3.0,
    };
    let delta = match severity {
        "calm" => 1.0,
        "wild" => 0.0,
        _ => -1.0,
    };
    f64::max(2.0, base + delta)
}

const REALM_PEAK_EVERY: f64 = 3.0;
const FIRESTORM_MAX_BURNING: usize = 6;

fn has_fuse(t: &Tile) -> bool {
    t.rest.get("fuse").is_some_and(|v| !v.is_null())
}

fn burning_count(tiles: &[Tile]) -> usize {
    tiles.iter().filter(|t| t.state == "hidden" && has_fuse(t)).count()
}

/// `cycleTiles`: each moves one step along the list, the last to the first.
fn cycle_tiles(tiles: &mut [Tile], dirty: &mut [bool], indices: &[usize]) {
    if indices.len() < 2 {
        return;
    }
    let moved: Vec<Tile> = indices.iter().map(|&i| tiles[i].clone()).collect();
    let n = moved.len();
    for (at, &index) in indices.iter().enumerate() {
        tiles[index] = moved[(at + n - 1) % n].clone();
        dirty[index] = true;
    }
}

struct WeatherCtx<'a> {
    columns: f64,
    pinned: &'a [String],
}

fn blizzard(tiles: &mut [Tile], dirty: &mut [bool], ctx: &WeatherCtx, rng: &mut impl FnMut() -> f64, wind_east: bool, alchemy: &mut AlchemyLog) -> Vec<String> {
    let cols = ctx.columns.max(1.0) as usize;
    let mut rows: Vec<Vec<usize>> = Vec::new();
    let mut row = 0;
    while row * cols < tiles.len() {
        let mut indices = Vec::new();
        for col in 0..cols {
            let index = row * cols + col;
            if index < tiles.len() && movable(tiles, index, ctx.pinned) {
                indices.push(index);
            }
        }
        if indices.len() >= 2 {
            rows.push(indices);
        }
        row += 1;
    }
    if rows.is_empty() {
        return Vec::new();
    }
    let indices = rows[pick_rng_index(rng, rows.len())].clone();
    let order: Vec<usize> = if wind_east { indices.clone() } else { indices.iter().rev().cloned().collect() };
    cycle_tiles(tiles, dirty, &order);
    let ids: Vec<String> = indices.iter().map(|&i| tiles[i].id.clone()).collect();
    for &index in &indices {
        if element_lands(tiles, dirty, index, "bone", alchemy) {
            tiles[index].rest.insert("snowed".into(), json!(true));
            dirty[index] = true;
        }
    }
    ids
}

fn current(tiles: &mut [Tile], dirty: &mut [bool], ctx: &WeatherCtx, sweep: f64, alchemy: &mut AlchemyLog) -> (Vec<String>, f64) {
    let cols = ctx.columns.max(1.0) as usize;
    for step in 0..cols {
        let col = ((sweep as usize) + step) % cols;
        let mut reached = Vec::new();
        let mut index = col;
        while index < tiles.len() {
            if movable(tiles, index, ctx.pinned) {
                reached.push(index);
            }
            index += cols;
        }
        let indices: Vec<usize> = reached.iter().cloned().filter(|&i| element_would_land(&tiles[i], "tide")).collect();
        if indices.len() >= 2 {
            for &index in &reached {
                if !indices.contains(&index) {
                    element_lands(tiles, dirty, index, "tide", alchemy);
                }
            }
            cycle_tiles(tiles, dirty, &indices);
            return (indices.iter().map(|&i| tiles[i].id.clone()).collect(), col as f64);
        }
    }
    (Vec::new(), -1.0)
}

fn thunderclap(tiles: &[Tile], ctx: &WeatherCtx) -> Vec<String> {
    let cols = ctx.columns.max(1.0) as usize;
    let mut best: Vec<String> = Vec::new();
    let mut row = 0;
    while row * cols < tiles.len() {
        let len = cols.min(tiles.len() - row * cols);
        let ids: Vec<String> = (0..len).map(|c| row * cols + c).filter(|&i| tiles[i].state == "hidden").map(|i| tiles[i].id.clone()).collect();
        if ids.len() > best.len() {
            best = ids;
        }
        row += 1;
    }
    best
}

fn spread_every_fire(tiles: &mut [Tile], dirty: &mut [bool], ctx: &WeatherCtx, rng: &mut impl FnMut() -> f64, alchemy: &mut AlchemyLog) -> Vec<String> {
    let mut spread = Vec::new();
    let burning: Vec<usize> = (0..tiles.len()).filter(|&i| tiles[i].state == "hidden" && has_fuse(&tiles[i])).collect();
    for index in burning {
        if burning_count(tiles) >= FIRESTORM_MAX_BURNING {
            break;
        }
        let near: Vec<usize> = orthogonal_neighbour_indices(index, ctx.columns, tiles.len())
            .into_iter()
            .filter(|&n| tiles[n].state == "hidden" && !has_fuse(&tiles[n]) && is_real_card(&tiles[n]))
            .collect();
        if near.is_empty() {
            continue;
        }
        let pick = near[pick_rng_index(rng, near.len())];
        if !element_lands(tiles, dirty, pick, "ember", alchemy) {
            continue;
        }
        tiles[pick].rest.insert("fuse".into(), json!(WILDFIRE_FUSE));
        dirty[pick] = true;
        spread.push(tiles[pick].id.clone());
    }
    spread
}

fn lightning(tiles: &mut [Tile], dirty: &mut [bool], ctx: &WeatherCtx, rng: &mut impl FnMut() -> f64, strikes: f64) -> Vec<String> {
    let mut pool: Vec<usize> = (0..tiles.len()).filter(|&i| movable(tiles, i, ctx.pinned)).collect();
    let mut lit = Vec::new();
    let mut strike = 0.0;
    while strike < strikes && pool.len() >= 2 {
        let a = pool.remove(pick_rng_index(rng, pool.len()));
        let others: Vec<usize> = pool.iter().cloned().filter(|&i| tiles[i].pair_key != tiles[a].pair_key).collect();
        let candidates = if others.is_empty() { pool.clone() } else { others };
        let b = candidates[pick_rng_index(rng, candidates.len())];
        let at = pool.iter().position(|&i| i == b).unwrap();
        pool.remove(at);
        tiles.swap(a, b);
        dirty[a] = true;
        dirty[b] = true;
        lit.push(tiles[a].id.clone());
        lit.push(tiles[b].id.clone());
        strike += 1.0;
    }
    lit
}

fn overgrowth(tiles: &mut [Tile], dirty: &mut [bool], ctx: &WeatherCtx, rng: &mut impl FnMut() -> f64, count: f64, alchemy: &mut AlchemyLog) -> Vec<String> {
    let mut grown = Vec::new();
    let mut n = 0.0;
    while n < count {
        n += 1.0;
        let open: Vec<usize> = (0..tiles.len())
            .filter(|&i| tiles[i].state == "hidden" && !vined(&tiles[i]) && !ctx.pinned.contains(&tiles[i].id) && is_real_card(&tiles[i]))
            .collect();
        if open.is_empty() {
            break;
        }
        let creeping: Vec<usize> = open
            .iter()
            .cloned()
            .filter(|&i| orthogonal_neighbour_indices(i, ctx.columns, tiles.len()).iter().any(|&near| vined(&tiles[near])))
            .collect();
        let pool = if creeping.is_empty() { open } else { creeping };
        let index = pool[pick_rng_index(rng, pool.len())];
        if !element_lands(tiles, dirty, index, "moss", alchemy) {
            continue;
        }
        tiles[index].rest.insert("vined".into(), json!(true));
        dirty[index] = true;
        grown.push(tiles[index].id.clone());
    }
    grown
}

fn wildfire(tiles: &mut [Tile], dirty: &mut [bool], rng: &mut impl FnMut() -> f64, count: f64, alchemy: &mut AlchemyLog) -> Vec<String> {
    let mut lit = Vec::new();
    let mut n = 0.0;
    while n < count {
        n += 1.0;
        if burning_count(tiles) >= WILDFIRE_MAX_BURNING {
            break;
        }
        let open: Vec<usize> = (0..tiles.len()).filter(|&i| tiles[i].state == "hidden" && !has_fuse(&tiles[i]) && is_real_card(&tiles[i])).collect();
        if open.is_empty() {
            break;
        }
        let index = open[pick_rng_index(rng, open.len())];
        if !element_lands(tiles, dirty, index, "ember", alchemy) {
            continue;
        }
        tiles[index].rest.insert("fuse".into(), json!(WILDFIRE_FUSE));
        dirty[index] = true;
        lit.push(tiles[index].id.clone());
    }
    lit
}

/// `strikeWeather` (a Fold board is refused before): the cards touched, the event's kind, the cards lit.
#[allow(clippy::too_many_arguments)]
fn strike_weather(
    weather_realm: &str,
    peak: bool,
    tiles: &mut [Tile],
    dirty: &mut [bool],
    ctx: &WeatherCtx,
    rng: &mut impl FnMut() -> f64,
    alchemy: &mut AlchemyLog,
    run: &RunState,
    level: f64,
    count: f64,
    reach: f64,
) -> (Vec<String>, &'static str, Vec<String>) {
    match weather_realm {
        "frost" => {
            if peak {
                for index in 0..tiles.len() {
                    if tiles[index].state == "hidden" && element_lands(tiles, dirty, index, "bone", alchemy) {
                        tiles[index].rest.insert("snowed".into(), json!(true));
                        dirty[index] = true;
                    }
                }
                let touched = tiles.iter().filter(|t| t.state == "hidden").map(|t| t.id.clone()).collect();
                return (touched, "whiteout", vec![]);
            }
            let wind_east = hash_string_to_seed(&format!("realm-wind:{}:{}", js_num(run.run_seed), js_num(level))) % 2 == 0;
            (blizzard(tiles, dirty, ctx, rng, wind_east, alchemy), "blizzard", vec![])
        }
        "ember" => {
            let mut touched = wildfire(tiles, dirty, rng, reach, alchemy);
            if peak {
                touched.extend(spread_every_fire(tiles, dirty, ctx, rng, alchemy));
                (touched, "firestorm", vec![])
            } else {
                (touched, "wildfire", vec![])
            }
        }
        "tide" => {
            let (first_ids, first_col) = current(tiles, dirty, ctx, count, alchemy);
            let next_col = first_col + 1.0;
            if peak && first_col >= 0.0 && next_col >= 0.0 {
                let (more, _) = current(tiles, dirty, ctx, next_col, alchemy);
                let mut touched = first_ids.clone();
                touched.extend(more.into_iter().filter(|id| !first_ids.contains(id)));
                (touched, "springtide", vec![])
            } else {
                (first_ids, "current", vec![])
            }
        }
        "storm" => {
            let touched = if peak { thunderclap(tiles, ctx) } else { lightning(tiles, dirty, ctx, rng, reach) };
            let lit = touched.clone();
            (touched, if peak { "thunderclap" } else { "lightning" }, lit)
        }
        _ => {
            let mut touched = overgrowth(tiles, dirty, ctx, rng, reach, alchemy);
            let mut kind = "overgrowth";
            if peak {
                for index in 0..tiles.len() {
                    if tiles[index].state == "hidden" && vined(&tiles[index]) {
                        tiles[index].rest.insert("bloom".into(), json!(true));
                        dirty[index] = true;
                    }
                }
                touched = tiles.iter().filter(|t| t.state == "hidden" && t.rest.get("bloom") == Some(&Value::Bool(true))).map(|t| t.id.clone()).collect();
                kind = "bloom";
            }
            (touched, kind, vec![])
        }
    }
}

/// `isRealCard`.
fn is_real_card(tile: &Tile) -> bool {
    !crate::common::is_singleton_utility_pair_key(&tile.pair_key)
}

/// `isElemental` (element-alchemy-rules.ts).
fn is_elemental(tile: &Tile) -> bool {
    tile.suit().is_some() && !crate::common::is_singleton_utility_pair_key(&tile.pair_key) && !is_wild_pair_key(&tile.pair_key)
}

/// `tileCharge`.
pub fn tile_charge(tile: &Tile) -> f64 {
    match tile.rest.get("empowered") {
        Some(Value::Bool(true)) => 1.0,
        Some(Value::Number(n)) => n.as_f64().filter(|x| x.is_finite()).map(|x| x.floor().max(0.0)).unwrap_or(0.0),
        _ => 0.0,
    }
}

fn element_neutralizes(suit: &str) -> &'static str {
    match suit {
        "tide" => "ember",
        "ember" => "bone",
        "bone" => "moss",
        _ => "tide",
    }
}

#[derive(Default)]
struct AlchemyLog {
    empowered: Vec<String>,
    neutralized: Vec<String>,
}

/// `elementAlchemy`.
fn element_alchemy(tile: &Tile, element: &str) -> Option<&'static str> {
    if !is_elemental(tile) {
        return None;
    }
    let suit = tile.suit().unwrap();
    if suit == element {
        return Some("empowered");
    }
    if element_neutralizes(suit) == element {
        return Some("neutralized");
    }
    None
}

/// `elementWouldLand`.
fn element_would_land(tile: &Tile, element: &str) -> bool {
    element_alchemy(tile, element).is_none()
}

/// `elementLands` (mutates `tiles`).
fn element_lands(tiles: &mut [Tile], dirty: &mut [bool], index: usize, element: &str, log: &mut AlchemyLog) -> bool {
    let Some(tile) = tiles.get(index) else { return false };
    match element_alchemy(tile, element) {
        None => true,
        Some("empowered") => {
            if !log.empowered.contains(&tile.id) {
                let id = tile.id.clone();
                let charge = tile_charge(tile) + 1.0;
                tiles[index].rest.insert("empowered".into(), json!(charge));
                dirty[index] = true;
                log.empowered.push(id);
            }
            false
        }
        Some(_) => {
            if !log.neutralized.contains(&tile.id) {
                log.neutralized.push(tile.id.clone());
            }
            false
        }
    }
}

fn frost_of(tile: &Tile) -> Option<&Value> {
    tile.rest.get("frost").filter(|v| !v.is_null())
}

fn vined(tile: &Tile) -> bool {
    tile.rest.get("vined") == Some(&Value::Bool(true))
}

/// `(tile.frost ?? 0) > 0`, compared as JS compares (a non-number reads through `>`; only numbers occur).
fn frost_positive(tile: &Tile) -> bool {
    frost_of(tile).and_then(Value::as_f64).is_some_and(|f| f > 0.0)
}

/// `featuredRecipePairKeys`.
fn featured_recipe_pair_keys(board: &Board) -> Vec<String> {
    let id = board.str("featuredObjectiveId");
    let (primer, catalyst) = match id {
        Some("calm_reaction") => ("tide", "bone"),
        Some("amplified_reaction") => ("ember", "tide"),
        _ => return Vec::new(),
    };
    // `new Map(tiles.map(t => [t.pairKey, t.suit]))`: first-seen key order, last suit wins.
    let mut pairs: Vec<(String, Option<String>)> = Vec::new();
    for tile in &board.tiles {
        let suit = tile.suit().map(str::to_string);
        if let Some(entry) = pairs.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            entry.1 = suit;
        } else {
            pairs.push((tile.pair_key.clone(), suit));
        }
    }
    let mut keys: Vec<String> = pairs.iter().filter(|(_, s)| s.as_deref() == Some(primer)).take(2).map(|(k, _)| k.clone()).collect();
    keys.extend(pairs.iter().filter(|(_, s)| s.as_deref() == Some(catalyst)).take(1).map(|(k, _)| k.clone()));
    uniq(keys)
}

/// `weatherGuardedRecipeTileIds`.
fn weather_guarded_recipe_tile_ids(board: &Board, rules: f64) -> Vec<String> {
    if rules < FEATURED_RECIPE_WEATHER_GUARD_FROM {
        return Vec::new();
    }
    let keys = featured_recipe_pair_keys(board);
    if keys.is_empty() {
        return Vec::new();
    }
    board.tiles.iter().filter(|t| keys.contains(&t.pair_key)).map(|t| t.id.clone()).collect()
}

/// `readElementalGround`.
fn read_elemental_ground(board: &Board) -> Vec<Option<String>> {
    let ground = board.rest.get("elementalGround").and_then(Value::as_array);
    board
        .tiles
        .iter()
        .enumerate()
        .map(|(i, _)| {
            ground
                .and_then(|g| g.get(i))
                .and_then(Value::as_str)
                .filter(|s| GROUND_SUITS.contains(s))
                .map(str::to_string)
        })
        .collect()
}

/// `groundAnchoredTileIds`.
fn ground_anchored_tile_ids(tiles: &[Tile], ground: &[Option<String>]) -> Vec<String> {
    tiles
        .iter()
        .enumerate()
        .filter(|(i, t)| t.state == "hidden" && (ground.get(*i).and_then(|g| g.as_deref()) == Some("bone") || t.truthy("rime")))
        .map(|(_, t)| t.id.clone())
        .collect()
}

/// `boardHasTurnablePair`.
fn board_has_turnable_pair(tiles: &[Tile]) -> bool {
    let blocked = |t: &Tile| t.state == "hidden" && (nni_value(t.rest.get("frost")) > 0.0 || vined(t));
    let open: Vec<&Tile> = tiles.iter().filter(|t| t.state == "hidden" && !blocked(t)).collect();
    let hidden = tiles.iter().filter(|t| t.state == "hidden").count();
    if hidden == 0 {
        return true;
    }
    if open.iter().any(|t| is_wild_pair_key(&t.pair_key)) && open.len() >= 2 {
        return true;
    }
    let mut seen: Vec<&str> = Vec::new();
    for tile in open {
        if crate::common::is_singleton_utility_pair_key(&tile.pair_key) {
            continue;
        }
        if seen.contains(&tile.pair_key.as_str()) {
            return true;
        }
        seen.push(&tile.pair_key);
    }
    false
}

#[derive(Clone, Copy, PartialEq)]
enum Hold {
    Frost,
    Vined,
}

fn has_hold(tile: &Tile, kind: Hold) -> bool {
    match kind {
        Hold::Frost => frost_positive(tile),
        Hold::Vined => vined(tile),
    }
}

fn held(tile: &Tile) -> bool {
    frost_positive(tile) || vined(tile)
}

fn real_for_holds(tile: &Tile) -> bool {
    !crate::common::is_singleton_utility_pair_key(&tile.pair_key) && !is_wild_pair_key(&tile.pair_key)
}

fn free_pair(tiles: &[Tile]) -> bool {
    let mut keys: Vec<&str> = Vec::new();
    for tile in tiles {
        if tile.state != "hidden" || held(tile) || !real_for_holds(tile) {
            continue;
        }
        if keys.contains(&tile.pair_key.as_str()) {
            return true;
        }
        keys.push(&tile.pair_key);
    }
    false
}

struct HoldResult {
    added: Vec<String>,
    freed: Vec<String>,
}

/// `reconcileRealmHolds` (realm-hold-policy.ts). Tiles are compared by their hold fields, which is what the TS
/// identity restore at its end amounts to; `dirty` marks a tile replaced.
fn reconcile_realm_holds(tiles: &mut Vec<Tile>, dirty: &mut [bool], columns: f64, before: Option<&[Tile]>, pinned: &[String]) -> HoldResult {
    let original: Vec<Tile> = tiles.clone();
    let original_dirty: Vec<bool> = dirty.to_vec();
    let prior = |id: &str| before.and_then(|b| b.iter().find(|t| t.id == id));
    let mut pairs: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, tile) in tiles.iter().enumerate() {
        if tile.state == "hidden" && real_for_holds(tile) {
            if let Some(entry) = pairs.iter_mut().find(|(k, _)| *k == tile.pair_key) {
                entry.1.push(index);
            } else {
                pairs.push((tile.pair_key.clone(), vec![index]));
            }
        }
    }
    let clear = |tiles: &mut Vec<Tile>, kind: Hold| {
        for tile in tiles.iter_mut() {
            if tile.state != "hidden" || !has_hold(tile, kind) {
                continue;
            }
            match kind {
                Hold::Frost => {
                    tile.rest.shift_remove("frost");
                }
                Hold::Vined => {
                    tile.rest.shift_remove("vined");
                    tile.rest.shift_remove("bloom");
                }
            }
        }
    };
    let established = |kind: Hold| original.iter().any(|t| has_hold(t, kind) && prior(&t.id).is_some_and(|p| has_hold(p, kind)));
    let mut kinds = vec![Hold::Frost, Hold::Vined];
    // `kinds.sort((a, b) => Number(est(b)) - Number(est(a)))`: stable, established first.
    kinds.sort_by_key(|k| -(established(*k) as i32));
    clear(tiles, Hold::Frost);
    clear(tiles, Hold::Vined);
    for kind in kinds {
        let requested: Vec<usize> =
            original.iter().enumerate().filter(|(_, t)| t.state == "hidden" && has_hold(t, kind)).map(|(i, _)| i).collect();
        if requested.is_empty() {
            continue;
        }
        let fresh = before.is_some()
            && requested.iter().any(|&cell| prior(&tiles[cell].id).map_or(true, |p| !has_hold(p, kind)));
        let requested_keys: Vec<String> = uniq(requested.iter().map(|&c| tiles[c].pair_key.clone()));
        let existing_durations: Vec<f64> = requested
            .iter()
            .filter(|&&cell| prior(&tiles[cell].id).is_some_and(|p| frost_of(p).is_some_and(js_truthy)))
            .map(|&cell| frost_of(&original[cell]).and_then(Value::as_f64).unwrap_or(0.0))
            .filter(|n| *n > 0.0)
            .collect();
        let duration = if !existing_durations.is_empty() {
            existing_durations.iter().cloned().fold(f64::INFINITY, f64::min)
        } else {
            requested.iter().map(|&c| frost_of(&original[c]).and_then(Value::as_f64).unwrap_or(0.0)).fold(1.0, f64::max)
        };
        let bloom = requested.iter().any(|&c| original[c].truthy("bloom"));
        let width = columns.max(1.0);
        let other = if kind == Hold::Frost { Hold::Vined } else { Hold::Frost };
        let existing_pair = |tiles: &Vec<Tile>, cells: &[usize]| {
            cells.iter().all(|&cell| {
                prior(&tiles[cell].id).is_some_and(|old| has_hold(old, kind)) && has_hold(&original[cell], kind)
            })
        };
        let distance = |cells: &[usize]| {
            let mut best = f64::INFINITY;
            for &cell in cells {
                for &from in &requested {
                    let d = ((cell as f64 / width).floor() - (from as f64 / width).floor()).abs()
                        + ((cell as f64 % width) - (from as f64 % width)).abs();
                    best = best.min(d);
                }
            }
            best
        };
        let element = if kind == Hold::Frost { "bone" } else { "moss" };
        let mut candidates: Vec<Vec<usize>> = pairs
            .iter()
            .map(|(_, cells)| cells.clone())
            .filter(|cells| {
                cells.len() == 2
                    && cells.iter().all(|&cell| {
                        let tile = &tiles[cell];
                        let established_other = has_hold(&original[cell], other)
                            && (before.is_none() || prior(&tile.id).is_some_and(|p| has_hold(p, other)));
                        !established_other
                            && !pinned.contains(&tile.id)
                            && element_would_land(tile, element)
                            && !has_hold(tile, other)
                            && (fresh || has_hold(&original[cell], kind))
                    })
            })
            .collect();
        {
            let snapshot = tiles.clone();
            candidates.sort_by(|a, b| {
                let ka = (existing_pair(&snapshot, b) as i32) - (existing_pair(&snapshot, a) as i32);
                if ka != 0 {
                    return ka.cmp(&0);
                }
                let kb = (requested_keys.contains(&snapshot[b[0]].pair_key) as i32)
                    - (requested_keys.contains(&snapshot[a[0]].pair_key) as i32);
                if kb != 0 {
                    return kb.cmp(&0);
                }
                distance(a).partial_cmp(&distance(b)).unwrap_or(std::cmp::Ordering::Equal)
            });
        }
        let target = if fresh { MIN_HELD_PAIRS.max(requested_keys.len()) } else { candidates.len() };
        let mut chosen = 0;
        for cells in &candidates {
            if chosen >= target {
                break;
            }
            let saved: Vec<Tile> = cells.iter().map(|&c| tiles[c].clone()).collect();
            for &cell in cells {
                match kind {
                    Hold::Frost => {
                        tiles[cell].rest.insert("frost".into(), json!(duration));
                    }
                    Hold::Vined => {
                        tiles[cell].rest.insert("vined".into(), json!(true));
                        if bloom {
                            tiles[cell].rest.insert("bloom".into(), json!(true));
                        }
                    }
                }
            }
            if free_pair(tiles) {
                chosen += 1;
            } else {
                for (i, &cell) in cells.iter().enumerate() {
                    tiles[cell] = saved[i].clone();
                }
            }
        }
        if chosen < MIN_HELD_PAIRS {
            clear(tiles, kind);
        }
    }
    // Identity restore: a tile whose frost, vined and bloom are as they were is the tile it was.
    for (index, tile) in tiles.iter_mut().enumerate() {
        let old = &original[index];
        let same = tile.rest.get("frost") == old.rest.get("frost")
            && tile.rest.get("vined") == old.rest.get("vined")
            && tile.rest.get("bloom") == old.rest.get("bloom");
        if same {
            *tile = old.clone();
            dirty[index] = original_dirty[index];
        } else {
            dirty[index] = true;
        }
    }
    HoldResult {
        added: tiles.iter().zip(&original).filter(|(t, o)| held(t) && !held(o)).map(|(t, _)| t.id.clone()).collect(),
        freed: tiles.iter().zip(&original).filter(|(t, o)| !held(t) && held(o)).map(|(t, _)| t.id.clone()).collect(),
    }
}

/// `releaseRealmHoldsIfStuck`.
pub fn release_realm_holds_if_stuck(tiles: &mut Vec<Tile>, dirty: &mut [bool]) -> Vec<String> {
    let mut freed = reconcile_realm_holds(tiles, dirty, 1.0, None, &[]).freed;
    if board_has_turnable_pair(tiles) {
        return freed;
    }
    for (index, tile) in tiles.iter_mut().enumerate() {
        let has = |k: &str| tile.rest.get(k).is_some_and(|v| !v.is_null());
        if tile.state == "hidden" && (has("frost") || has("vined")) {
            tile.rest.shift_remove("frost");
            tile.rest.shift_remove("vined");
            tile.rest.shift_remove("bloom");
            dirty[index] = true;
            freed.push(tile.id.clone());
        }
    }
    freed
}

pub struct RealmTurnInput<'a> {
    pub run: &'a RunState,
    pub board: Board,
    pub outcome: Outcome,
    pub tile_ids: Vec<String>,
    pub source_tiles: Vec<Tile>,
    pub turns_this_floor: f64,
    pub pinned_tile_ids: Vec<String>,
    /// Pairs matched by suit, in insertion order.
    pub pairs_by_suit: Vec<(String, f64)>,
    pub group_tile_ids: Vec<String>,
}

pub struct RealmTurnResult {
    pub board: Board,
    pub realm_id: Option<String>,
    pub gold_delta: f64,
    pub lit_tile_ids: Vec<String>,
    pub events: Vec<Value>,
    pub weather: f64,
    pub peaks: f64,
    pub secondary_id: Option<String>,
    pub reactions: f64,
    pub doused: f64,
    pub burnouts: f64,
    pub vines_cut: f64,
    pub frozen: f64,
    pub backlashes: f64,
    pub sway: Value,
    pub tips: f64,
    pub casts: f64,
    pub empowered: f64,
    pub neutralized: f64,
    pub resonance: Value,
    pub streak: Value,
    pub score_delta: f64,
    pub element_reactions: f64,
    pub still_turns: f64,
}

/// `runElementResonance`: `run.elementResonance ?? {}`.
fn run_element_resonance(run: &RunState) -> Value {
    match run.get("elementResonance") {
        Some(v) if !v.is_null() => v.clone(),
        _ => json!({}),
    }
}

/// `runElementStreak`.
fn run_element_streak(run: &RunState) -> Value {
    match run.get("elementStreak") {
        Some(s) if s.get("suit").is_some_and(js_truthy) && nni_value(s.get("links")) > 0.0 => {
            json!({ "suit": s.get("suit").unwrap(), "links": nni_value(s.get("links")) })
        }
        _ => Value::Null,
    }
}

/// `runRealmSway`: `run.realmSway ?? {}`.
fn run_realm_sway(run: &RunState) -> Value {
    match run.get("realmSway") {
        Some(v) if !v.is_null() => v.clone(),
        _ => json!({}),
    }
}

/// `swayAfterTurn`.
fn sway_after_turn(sway: &Value, realm: Option<&str>, outcome: Outcome, pairs_by_suit: &[(String, f64)]) -> Value {
    if outcome == Outcome::Miss {
        return json!({});
    }
    let mut next = sway.as_object().cloned().unwrap_or_default();
    for suit in SUIT_ORDER {
        let pairs = nni(pairs_by_suit.iter().find(|(s, _)| s == suit).map(|(_, n)| *n).unwrap_or(0.0));
        if pairs == 0.0 || Some(suit_realm(suit)) == realm {
            continue;
        }
        let have = nni_value(next.get(suit));
        next.insert(suit.into(), json!(have + pairs));
    }
    Value::Object(next)
}

/// `swayTip`.
fn sway_tip(sway: &Value, realm: Option<&str>, tips: f64) -> Option<&'static str> {
    let realm = realm?;
    if nni(tips) >= REALM_SWAY_TIPS_PER_FLOOR {
        return None;
    }
    let mut lead: Option<(&'static str, f64)> = None;
    for suit in SUIT_ORDER {
        let pairs = nni_value(sway.get(suit));
        if pairs == 0.0 || suit_realm(suit) == realm {
            continue;
        }
        if lead.map_or(true, |(_, p)| pairs > p) {
            lead = Some((suit_realm(suit), pairs));
        }
    }
    lead.filter(|(_, p)| *p >= REALM_SWAY_TIP).map(|(r, _)| r)
}

/// `resonanceAfterMiss`: a missed elemental card sheds a stack of its element.
fn resonance_after_miss(resonance: &Value, missed: &[Tile]) -> Value {
    let mut next = resonance.as_object().cloned().unwrap_or_default();
    let mut shed = 0;
    for tile in missed {
        if !is_elemental(tile) {
            continue;
        }
        let suit = tile.suit().unwrap().to_string();
        let stacks = nni_value(next.get(&suit));
        if stacks == 0.0 {
            continue;
        }
        next.insert(suit, json!(stacks - 1.0));
        shed += 1;
    }
    if shed > 0 {
        Value::Object(next)
    } else {
        resonance.clone()
    }
}

fn event_key(run: &RunState, level: f64, turns: f64, kind: &str) -> String {
    format!("{}:{}:{}:{}", js_num(run.run_seed), js_num(level), js_num(turns), kind)
}

/// A number as JS prints it in a template literal (integers without a fraction).
pub fn js_num(x: f64) -> String {
    if x.fract() == 0.0 && x.abs() < 1e21 {
        format!("{}", x as i64)
    } else {
        format!("{x}")
    }
}

fn rng_for(kind: &str, run: &RunState, level: f64, turns: f64) -> impl FnMut() -> f64 {
    mulberry(hash_string_to_seed(&format!(
        "realm:{}:{}:{}:{}:{}",
        kind,
        js_num(run.run_seed),
        js_num(run.run_rules_version),
        js_num(level),
        js_num(turns)
    )))
}

const SCALD_FUSE: f64 = 2.0;

/// `movable`: face down and not pinned.
fn movable(tiles: &[Tile], index: usize, pinned: &[String]) -> bool {
    tiles.get(index).is_some_and(|t| t.state == "hidden" && !pinned.contains(&t.id))
}

/// `resolveRealmBacklash` (mutates `tiles`): the realm answers a miss on the missed cards.
#[allow(clippy::too_many_arguments)]
fn resolve_realm_backlash(
    realm_id: &str,
    tiles: &mut [Tile],
    dirty: &mut [bool],
    columns: f64,
    pinned: &[String],
    missed_ids: &[String],
    rng: &mut impl FnMut() -> f64,
    alchemy: &mut AlchemyLog,
) -> Option<(&'static str, Vec<String>)> {
    let at = |tiles: &[Tile], id: &str| tiles.iter().position(|t| t.id == id);
    let missed: Vec<String> = missed_ids
        .iter()
        .filter(|id| at(tiles, id).is_some_and(|i| tiles[i].state == "hidden" && is_real_card(&tiles[i])))
        .cloned()
        .collect();
    if missed.is_empty() {
        return None;
    }
    let mut touched: Vec<String> = Vec::new();
    let has_fuse = |t: &Tile| t.rest.get("fuse").is_some_and(|v| !v.is_null());
    match realm_id {
        "ember" => {
            for id in &missed {
                let index = at(tiles, id).unwrap();
                let burning = tiles.iter().filter(|t| t.state == "hidden" && has_fuse(t)).count();
                if has_fuse(&tiles[index]) || burning >= WILDFIRE_MAX_BURNING {
                    continue;
                }
                if !element_lands(tiles, dirty, index, "ember", alchemy) {
                    continue;
                }
                tiles[index].rest.insert("fuse".into(), json!(SCALD_FUSE));
                dirty[index] = true;
                touched.push(id.clone());
            }
            (!touched.is_empty()).then_some(("scald", touched))
        }
        "tide" => {
            let cols = columns.max(1.0);
            for id in &missed {
                let index = at(tiles, id).unwrap();
                if !movable(tiles, index, pinned) {
                    continue;
                }
                let mut below = index as f64 + cols;
                if below >= tiles.len() as f64 {
                    below = index as f64 % cols;
                }
                let below = below as usize;
                if below == index || !movable(tiles, below, pinned) {
                    continue;
                }
                if !element_would_land(&tiles[below], "tide") {
                    continue;
                }
                if !element_lands(tiles, dirty, index, "tide", alchemy) {
                    continue;
                }
                let other_id = tiles[below].id.clone();
                tiles.swap(index, below);
                dirty[index] = true;
                dirty[below] = true;
                touched.push(id.clone());
                touched.push(other_id);
            }
            (!touched.is_empty()).then(|| ("undertow", uniq(touched)))
        }
        "storm" => {
            for id in &missed {
                let index = at(tiles, id).unwrap();
                if !movable(tiles, index, pinned) {
                    continue;
                }
                let pool: Vec<usize> = (0..tiles.len())
                    .filter(|&n| {
                        n != index && movable(tiles, n, pinned) && !missed.contains(&tiles[n].id) && tiles[n].pair_key != tiles[index].pair_key
                    })
                    .collect();
                if pool.is_empty() {
                    continue;
                }
                let far = pool[pick_rng_index(rng, pool.len())];
                let other_id = tiles[far].id.clone();
                tiles.swap(index, far);
                dirty[index] = true;
                dirty[far] = true;
                touched.push(id.clone());
                touched.push(other_id);
            }
            (!touched.is_empty()).then(|| ("static", uniq(touched)))
        }
        "grove" => {
            for id in &missed {
                let index = at(tiles, id).unwrap();
                if pinned.contains(id) || vined(&tiles[index]) {
                    continue;
                }
                if !element_lands(tiles, dirty, index, "moss", alchemy) {
                    continue;
                }
                tiles[index].rest.insert("vined".into(), json!(true));
                dirty[index] = true;
                touched.push(id.clone());
            }
            (!touched.is_empty()).then_some(("snare", touched))
        }
        _ => None,
    }
}

/// `resolveRealmTurn`.
pub fn resolve_realm_turn(input: RealmTurnInput) -> Result<RealmTurnResult, String> {
    let RealmTurnInput { run, board, outcome, tile_ids, source_tiles, turns_this_floor, pinned_tile_ids, pairs_by_suit, group_tile_ids: _ } =
        input;
    let start_realm = run_realm_id(run);
    let still_before = nni_value(run.get("realmStillTurns"));
    let empty = |board: Board| RealmTurnResult {
        board,
        realm_id: start_realm.clone(),
        gold_delta: 0.0,
        lit_tile_ids: vec![],
        events: vec![],
        weather: 0.0,
        peaks: 0.0,
        secondary_id: run_realm_secondary_id(run),
        reactions: 0.0,
        doused: 0.0,
        burnouts: 0.0,
        vines_cut: 0.0,
        frozen: 0.0,
        backlashes: 0.0,
        sway: run_realm_sway(run),
        tips: 0.0,
        casts: 0.0,
        empowered: 0.0,
        neutralized: 0.0,
        resonance: run_element_resonance(run),
        streak: run_element_streak(run),
        score_delta: 0.0,
        element_reactions: 0.0,
        still_turns: still_before,
    };
    let Some(start_realm_id) = start_realm.clone() else { return Ok(empty(board)) };
    if outcome == Outcome::Match {
        return Err("realm.match".into());
    }
    let severity = run_realm_severity(run);
    let still = still_before > 0.0;
    let level = board.level;
    let turns = nni(turns_this_floor);
    let ground = read_elemental_ground(&board);
    let recipe_guard = weather_guarded_recipe_tile_ids(&board, nni(run.run_rules_version));
    let mut pinned: Vec<String> = pinned_tile_ids.clone();
    pinned.extend(ground_anchored_tile_ids(&board.tiles, &ground));
    pinned.extend(recipe_guard.iter().cloned());
    let mut tiles: Vec<Tile> = board.tiles.clone();
    let mut dirty = vec![false; tiles.len()];
    let index_of = |id: &str, tiles: &[Tile]| tiles.iter().position(|t| t.id == id);
    let mut events: Vec<Value> = Vec::new();
    let realm_id = start_realm_id.clone();
    let secondary_id = run_realm_secondary_id(run);
    let mut gold_delta = 0.0;
    let frozen;
    let mut burnouts = 0.0;
    let mut touched_this_turn: Vec<String> = Vec::new();
    let mut alchemy = AlchemyLog::default();
    let mut resonance = run_element_resonance(run);
    let still_turns = (still_before - 1.0).max(0.0);

    // 1. The sway.
    let sway = sway_after_turn(&run_realm_sway(run), Some(&realm_id), outcome, &pairs_by_suit);
    if sway_tip(&sway, Some(&realm_id), run.nni("realmTipsThisFloor")).is_some() {
        return Err("realm.sway_tip".into());
    }
    let depth = realm_attunement_level(run, Some(&realm_id));
    let reach = severity_reach(&severity) + if severity == "raging" { (nni(depth) / DEPTH_PER_REACH).floor() } else { 0.0 };

    // 1b. A miss sheds stacks and charges.
    resonance = resonance_after_miss(&resonance, &source_tiles);
    let streak_after = Value::Null; // a miss breaks the streak (`resonanceAfterMiss` gives `streak: null`)
    for id in &tile_ids {
        let Some(at) = index_of(id, &tiles) else { continue };
        if tile_charge(&tiles[at]) == 0.0 {
            continue;
        }
        tiles[at].rest.shift_remove("empowered");
        dirty[at] = true;
    }

    // 2. The realm answers the miss: frostbite.
    if !still && (realm_id == "frost" || secondary_id.as_deref() == Some("frost")) {
        let turns_frozen = if severity == "raging" { FROSTBITE_TURNS_RAGING } else { FROSTBITE_TURNS };
        let mut froze: Vec<String> = Vec::new();
        for id in &tile_ids {
            let Some(at) = index_of(id, &tiles) else { continue };
            if tiles[at].state != "hidden" || !is_real_card(&tiles[at]) {
                continue;
            }
            if !element_lands(&mut tiles, &mut dirty, at, "bone", &mut alchemy) {
                continue;
            }
            tiles[at].rest.insert("frost".into(), json!(turns_frozen));
            dirty[at] = true;
            froze.push(id.clone());
            touched_this_turn.push(id.clone());
        }
        if !froze.is_empty() {
            events.push(json!({ "key": event_key(run, level, turns, "frostbite"), "kind": "frostbite", "tileIds": froze }));
        }
    }
    let mut backlashes = 0.0;
    if !still {
        for answering in [Some(realm_id.clone()), secondary_id.clone()].into_iter().flatten() {
            if answering == "frost" || !realm_backlash_runs(&severity, realm_attunement_level(run, Some(&answering))) {
                continue;
            }
            let kind = if answering == realm_id { "backlash".to_string() } else { format!("backlash:{answering}") };
            let mut rng = rng_for(&kind, run, level, turns);
            if let Some((kind, ids)) =
                resolve_realm_backlash(&answering, &mut tiles, &mut dirty, board_columns(&board), &pinned, &tile_ids, &mut rng, &mut alchemy)
            {
                backlashes += 1.0;
                for id in &ids {
                    touched_this_turn.push(id.clone());
                }
                events.push(json!({ "key": event_key(run, level, turns, kind), "kind": kind, "tileIds": ids }));
            }
        }
    }

    // A reaction can remove rime after the ordinary cast; weather reads the anchors as they are now.
    let mut weather_pinned: Vec<String> = pinned_tile_ids.clone();
    weather_pinned.extend(ground_anchored_tile_ids(&tiles, &ground));

    // 3. The clocks tick.
    let mut burnt_out: Vec<usize> = Vec::new();
    for index in 0..tiles.len() {
        let tile = &tiles[index];
        if tile.state != "hidden" || touched_this_turn.contains(&tile.id) {
            continue;
        }
        let mut next = tile.clone();
        let mut changed = false;
        if let Some(f) = frost_of(tile) {
            let frost = nni_value(Some(f));
            if frost <= 1.0 {
                next.rest.shift_remove("frost");
            } else {
                next.rest.insert("frost".into(), json!(frost - 1.0));
            }
            changed = true;
        }
        if tile.rest.get("fuse").is_some_and(|v| !v.is_null()) && !still {
            let fuse = nni_value(tile.rest.get("fuse")) - 1.0;
            if fuse <= 0.0 {
                next.rest.shift_remove("fuse");
                burnt_out.push(index);
            } else {
                next.rest.insert("fuse".into(), json!(fuse));
            }
            changed = true;
        }
        if changed {
            tiles[index] = next;
            dirty[index] = true;
        }
    }
    if !burnt_out.is_empty() {
        burnouts += burnt_out.len() as f64;
        gold_delta -= burnt_out.len() as f64 * BURNOUT_GOLD;
        let mut spread_rng = rng_for("spread", run, level, turns);
        let mut spread: Vec<String> = Vec::new();
        let columns = board_columns(&board);
        if has_fold(&board) {
            return Err("board.fold".into());
        }
        for &index in &burnt_out {
            let mut near: Vec<usize> = orthogonal_neighbour_indices(index, columns, tiles.len())
                .into_iter()
                .filter(|&n| {
                    let t = &tiles[n];
                    t.state == "hidden" && t.rest.get("fuse").map_or(true, Value::is_null) && is_real_card(t)
                })
                .collect();
            let mut n = 0.0;
            while n < reach && !near.is_empty() {
                let burning = tiles.iter().filter(|t| t.state == "hidden" && t.rest.get("fuse").is_some_and(|v| !v.is_null())).count();
                if burning >= WILDFIRE_MAX_BURNING {
                    break;
                }
                let pick = near.remove(pick_rng_index(&mut spread_rng, near.len()));
                n += 1.0;
                if !element_lands(&mut tiles, &mut dirty, pick, "ember", &mut alchemy) {
                    continue;
                }
                tiles[pick].rest.insert("fuse".into(), json!(WILDFIRE_FUSE));
                dirty[pick] = true;
                spread.push(tiles[pick].id.clone());
            }
        }
        let mut ids: Vec<String> = burnt_out.iter().map(|&i| tiles[i].id.clone()).collect();
        ids.extend(spread);
        events.push(json!({ "key": event_key(run, level, turns, "burnout"), "kind": "burnout", "tileIds": ids, "gold": -(burnt_out.len() as f64) * BURNOUT_GOLD }));
    }

    // 4. The weather.
    let mut weather = 0.0;
    let mut peaks = 0.0;
    let mut lit_tile_ids: Vec<String> = Vec::new();
    if !still && is_realm_weather_turn(&realm_id, &severity, turns) {
        if has_fold(&board) {
            return Err("board.fold".into());
        }
        let count = run.nni("realmWeatherThisFloor");
        let weather_realm = match &secondary_id {
            Some(secondary) if count % 2.0 == 1.0 => secondary.clone(),
            _ => realm_id.clone(),
        };
        let weather_reach = severity_reach(&severity)
            + if severity == "raging" { (nni(realm_attunement_level(run, Some(&weather_realm))) / DEPTH_PER_REACH).floor() } else { 0.0 };
        let peak = (count + 1.0) % REALM_PEAK_EVERY == 0.0;
        let mut rng = rng_for(&weather_realm, run, level, turns);
        let ctx = WeatherCtx { columns: board_columns(&board), pinned: &weather_pinned };
        let (touched, kind, lit) =
            strike_weather(&weather_realm, peak, &mut tiles, &mut dirty, &ctx, &mut rng, &mut alchemy, run, level, count, weather_reach);
        lit_tile_ids.extend(lit);
        if !touched.is_empty() {
            weather += 1.0;
            if peak {
                peaks += 1.0;
            }
            events.push(json!({ "key": event_key(run, level, turns, kind), "kind": kind, "tileIds": touched }));
        }
    }

    if !alchemy.neutralized.is_empty() {
        events.push(json!({ "key": event_key(run, level, turns, "neutralized"), "kind": "neutralized", "tileIds": alchemy.neutralized }));
    }
    if !alchemy.empowered.is_empty() {
        events.push(json!({ "key": event_key(run, level, turns, "empowered"), "kind": "empowered", "tileIds": alchemy.empowered }));
    }

    // 5. Holds.
    let mut hold_pins: Vec<String> = pinned_tile_ids.clone();
    hold_pins.extend(recipe_guard.iter().cloned());
    hold_pins.extend(tiles.iter().filter(|t| t.truthy("rime")).map(|t| t.id.clone()));
    let columns = board_columns(&board);
    let hold_policy = reconcile_realm_holds(&mut tiles, &mut dirty, columns, Some(&board.tiles), &hold_pins);
    let stuck = release_realm_holds_if_stuck(&mut tiles, &mut dirty);
    let freed = uniq(hold_policy.freed.iter().cloned().chain(stuck));
    frozen = tiles
        .iter()
        .filter(|t| {
            t.state == "hidden"
                && frost_positive(t)
                && board.tiles.iter().find(|o| o.id == t.id).map_or(true, |o| !frost_positive(o))
        })
        .count() as f64;
    let mut index = events.len();
    while index > 0 {
        index -= 1;
        let kind = events[index]["kind"].as_str().unwrap_or("").to_string();
        let frost_event = kind == "frostbite";
        if !frost_event && !["overgrowth", "snare", "bloom"].contains(&kind.as_str()) {
            continue;
        }
        let mut ids = string_array(events[index].get("tileIds"));
        ids.extend(hold_policy.added.iter().cloned());
        let ids: Vec<String> = uniq(ids)
            .into_iter()
            .filter(|id| {
                tiles.iter().find(|t| t.id == *id).is_some_and(|t| {
                    t.state == "hidden" && if frost_event { frost_positive(t) } else { vined(t) }
                })
            })
            .collect();
        if !ids.is_empty() {
            events[index]["tileIds"] = json!(ids);
        } else {
            events.remove(index);
        }
    }
    if !freed.is_empty() {
        events.push(json!({ "key": event_key(run, level, turns, "thaw"), "kind": "thaw", "tileIds": freed }));
    }

    let changed = dirty.iter().any(|d| *d);
    let ground_differs = ground.iter().enumerate().any(|(i, cell)| {
        let old = board.rest.get("elementalGround").and_then(|g| g.get(i)).filter(|v| !v.is_null());
        match (cell, old) {
            (None, None) => false,
            (Some(c), Some(o)) => o.as_str() != Some(c.as_str()),
            _ => true,
        }
    });
    let mut out_board = board.clone();
    if changed || ground_differs {
        out_board.tiles = tiles;
        out_board.rest.insert(
            "elementalGround".into(),
            Value::Array(ground.iter().map(|g| g.clone().map(Value::String).unwrap_or(Value::Null)).collect()),
        );
        // `elementCast: castImpact`, unchanged on a miss: an absent field stays absent.
    }
    Ok(RealmTurnResult {
        board: out_board,
        realm_id: Some(realm_id),
        gold_delta,
        lit_tile_ids: uniq(lit_tile_ids),
        events,
        weather,
        peaks,
        secondary_id,
        reactions: 0.0,
        doused: 0.0,
        burnouts,
        vines_cut: 0.0,
        frozen,
        backlashes,
        sway,
        tips: 0.0,
        casts: 0.0,
        empowered: alchemy.empowered.len() as f64,
        neutralized: alchemy.neutralized.len() as f64,
        resonance,
        streak: streak_after,
        score_delta: 0.0,
        element_reactions: 0.0,
        still_turns,
    })
}

fn add(run: &RunState, key: &str, delta: f64) -> Value {
    json!(nni_value(run.get(key)) + delta)
}

/// `applyRealmTurnToRun`: the run fields a realm turn writes, merged over `target` (the TS spreads them over the run
/// the seam built). `run` is the run the turn started from.
pub fn apply_realm_turn_to_run(run: &RunState, result: &RealmTurnResult, target: &mut RunState) {
    if run_realm_id(run).is_none() {
        return;
    }
    let mut fields: Map<String, Value> = Map::new();
    target.board = Some(result.board.clone());
    fields.insert("realmId".into(), json!(result.realm_id));
    fields.insert("realmSecondaryId".into(), json!(result.secondary_id));
    fields.insert("realmPeaksThisFloor".into(), add(run, "realmPeaksThisFloor", result.peaks));
    fields.insert("gold".into(), json!((nni_value(run.get("gold")) + result.gold_delta).max(0.0)));
    fields.insert("realmWeatherThisFloor".into(), add(run, "realmWeatherThisFloor", result.weather));
    fields.insert("realmReactionsThisFloor".into(), add(run, "realmReactionsThisFloor", result.reactions));
    fields.insert("realmReactionsThisRun".into(), add(run, "realmReactionsThisRun", result.reactions));
    fields.insert("realmDousedThisFloor".into(), add(run, "realmDousedThisFloor", result.doused));
    fields.insert("realmBurnoutsThisFloor".into(), add(run, "realmBurnoutsThisFloor", result.burnouts));
    fields.insert("realmVinesCutThisFloor".into(), add(run, "realmVinesCutThisFloor", result.vines_cut));
    fields.insert("realmFrozenThisFloor".into(), add(run, "realmFrozenThisFloor", result.frozen));
    fields.insert("realmBacklashesThisFloor".into(), add(run, "realmBacklashesThisFloor", result.backlashes));
    fields.insert("realmSway".into(), result.sway.clone());
    fields.insert("realmTipsThisFloor".into(), add(run, "realmTipsThisFloor", result.tips));
    fields.insert("elementCastsThisFloor".into(), add(run, "elementCastsThisFloor", result.casts));
    fields.insert("elementEmpoweredThisFloor".into(), add(run, "elementEmpoweredThisFloor", result.empowered));
    fields.insert("elementNeutralizedThisFloor".into(), add(run, "elementNeutralizedThisFloor", result.neutralized));
    fields.insert("elementResonance".into(), result.resonance.clone());
    fields.insert("elementStreak".into(), result.streak.clone());
    fields.insert("elementReactionsThisFloor".into(), add(run, "elementReactionsThisFloor", result.element_reactions));
    let reactions: Vec<Value> = result
        .board
        .rest
        .get("elementCast")
        .and_then(|c| c.get("reactions"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let or = |key: &str, b: bool| -> Value {
        match run.get(key) {
            Some(v) if js_truthy(v) => v.clone(),
            _ => json!(b),
        }
    };
    fields.insert("amplifiedGoalThisFloor".into(), or("amplifiedGoalThisFloor", result.element_reactions > 0.0));
    fields.insert(
        "calmGoalThisFloor".into(),
        or(
            "calmGoalThisFloor",
            reactions.iter().any(|r| r.get("scope").and_then(Value::as_str) == Some("streak") && r.get("kind").and_then(Value::as_str) == Some("freezeover")),
        ),
    );
    let mut strongest = run.get("strongestReactionThisRun").and_then(Value::as_f64).unwrap_or(0.0);
    for r in &reactions {
        strongest = strongest.max(r.get("potency").and_then(Value::as_f64).unwrap_or(f64::NAN));
    }
    fields.insert("strongestReactionThisRun".into(), json!(strongest));
    fields.insert("elementReactionsThisRun".into(), add(run, "elementReactionsThisRun", result.element_reactions));
    fields.insert("realmStillTurns".into(), json!(result.still_turns));
    if result.score_delta > 0.0 {
        let mut stats = run.stats.as_object().cloned().unwrap_or_default();
        let total = nni_value(run.stats.get("totalScore")) + result.score_delta;
        stats.insert("totalScore".into(), json!(total));
        stats.insert("currentLevelScore".into(), json!(nni_value(run.stats.get("currentLevelScore")) + result.score_delta));
        stats.insert("bestScore".into(), json!(nni_value(run.stats.get("bestScore")).max(total)));
        target.stats = Value::Object(stats);
    }
    let not_null = |v: Option<&Value>| v.filter(|v| !v.is_null()).cloned();
    fields.insert(
        "lastElementCastEvent".into(),
        result
            .events
            .iter()
            .find(|e| e.get("ground").is_some_and(js_truthy))
            .cloned()
            .or_else(|| not_null(run.get("lastElementCastEvent")))
            .unwrap_or(Value::Null),
    );
    let kind = |e: &Value| e.get("kind").and_then(Value::as_str).unwrap_or("").to_string();
    let last_realm = result
        .events
        .iter()
        .find(|e| kind(e) == "reaction")
        .or_else(|| result.events.iter().find(|e| ELEMENT_REACTION_KINDS.contains(&kind(e).as_str())))
        .or_else(|| result.events.iter().rev().find(|e| !["empowered", "neutralized"].contains(&kind(e).as_str())))
        .or_else(|| result.events.last())
        .cloned()
        .or_else(|| not_null(run.get("lastRealmEvent")))
        .unwrap_or(Value::Null);
    fields.insert("lastRealmEvent".into(), last_realm);
    if !result.lit_tile_ids.is_empty() {
        let mut lit = string_array(run.get("realmLitTileIds"));
        lit.extend(result.lit_tile_ids.iter().cloned());
        fields.insert("realmLitTileIds".into(), json!(uniq(lit)));
    }
    for (k, v) in fields {
        target.set(&k, v);
    }
}
