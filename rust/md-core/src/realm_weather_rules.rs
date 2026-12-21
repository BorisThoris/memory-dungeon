//! The realm's part of a turn: `resolveRealmTurn` and `applyRealmTurnToRun` (`realm-weather-rules.ts`).
//!
//! Entry point: `resolve_realm_turn(RealmTurnInput) -> Result<RealmTurnResult, String>` (its doc lists what a caller
//! passes). Both outcomes are ported in TS order: the sway and its tip, a miss's shed stacks, frostbite and
//! backlash, a match's answer (seed harvest, released charge, rime calm, resonance and the streak, doused fires, cut
//! vines, thaw), the matched group's ground and cast (`element_ground_rules`, `element_group_rules`, the forged
//! focus), a primed streak's reaction, the clocks, the weather, the hold policy and the cast's receipt
//! (`element_cast_feedback`). Refused (fail closed): a Fold board on a match, and a Fold board where fuses spread
//! or the weather strikes.

use serde_json::{json, Map, Value};

use crate::board_fold_rules::BoardFold;
use crate::common::{board_columns, is_wild_pair_key, orthogonal_neighbour_indices, uniq};
use crate::element_alchemy_rules::{element_lands, element_would_land, is_elemental, AlchemyLog};
pub use crate::element_alchemy_rules::tile_charge;
use crate::realm_hold_policy::reconcile_realm_holds_tracked;
use crate::chain_tier_rules::run_chain_tier;
use crate::chunk_break_rules::chain_mult;
use crate::element_alchemy_rules::empowered_match_gold;
use crate::element_cast_feedback::finish_element_cast;
use crate::element_ground_rules::{cast_elemental_ground, ground_anchored_tile_ids, read_elemental_ground};
use crate::element_group_rules::{cards_within_reach, cast_element, CastInput};
use crate::element_resonance_match_rules::{
    element_reaction_summary, resolve_element_reaction, resonance_after_match, resonance_of, resonance_tier, run_element_resonance,
    run_element_streak, ResonanceTurn, Streak,
};
use crate::elemental_loot_rules::{apply_forged_cast, focus_of};
pub use crate::realm_rules::run_realm_id;
use crate::realm_rules::featured_recipe_pair_keys;
use crate::rng::{hash_string_to_seed, mulberry, pick_rng_index};
use crate::state::{js_truthy, nni, nni_value, string_array, Board, RunState, Tile};

pub const REALM_IDS: [&str; 5] = ["frost", "ember", "tide", "storm", "grove"];
const SUIT_ORDER: [&str; 4] = ["ember", "tide", "moss", "bone"];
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
const FEATURED_RECIPE_WEATHER_GUARD_FROM: f64 = 65.0;
const DOUSE_GOLD: f64 = 2.0;
const VINE_CUT_GOLD: f64 = 1.0;
const BLOOM_CUT_GOLD: f64 = 3.0;
const DEPTH_PER_RESONANCE: f64 = 3.0;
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
    // The tiles move as they are (TS moves the objects): whether each is a rebuilt one moves with it.
    let moved: Vec<Tile> = indices.iter().map(|&i| tiles[i].clone()).collect();
    let rebuilt: Vec<bool> = indices.iter().map(|&i| dirty[i]).collect();
    let n = moved.len();
    for (at, &index) in indices.iter().enumerate() {
        tiles[index] = moved[(at + n - 1) % n].clone();
        dirty[index] = rebuilt[(at + n - 1) % n];
    }
}

/// `FOLD_WEATHER_FROM`: the Fold's rooms keep their own weather.
const FOLD_WEATHER_FROM: f64 = 87.0;

struct WeatherCtx<'a> {
    columns: f64,
    pinned: &'a [String],
    fold: Option<&'a BoardFold>,
    roomed: bool,
}

/// `rowSegments`: a row's cells, split at the Fold's wall when the rooms keep their weather.
fn row_segments(indices: Vec<usize>, ctx: &WeatherCtx) -> Vec<Vec<usize>> {
    match ctx.fold {
        Some(fold) if ctx.roomed => {
            let cols = ctx.columns.floor().max(1.0) as usize;
            let room = |i: &usize| (i % cols) as f64 > fold.after_column;
            vec![indices.iter().cloned().filter(|i| !room(i)).collect(), indices.into_iter().filter(|i| room(i)).collect()]
        }
        _ => vec![indices],
    }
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
        for segment in row_segments(indices, ctx) {
            if segment.len() >= 2 {
                rows.push(segment);
            }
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
        for segment in row_segments((0..len).map(|c| row * cols + c).collect(), ctx) {
            let ids: Vec<String> = segment.into_iter().filter(|&i| tiles[i].state == "hidden").map(|i| tiles[i].id.clone()).collect();
            if ids.len() > best.len() {
                best = ids;
            }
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
        let near: Vec<usize> = orthogonal_neighbour_indices(index, ctx.columns, tiles.len(), ctx.fold)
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
        // A swap moves the tile objects: whether each is a rebuilt one moves with it.
        dirty.swap(a, b);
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
            .filter(|&i| orthogonal_neighbour_indices(i, ctx.columns, tiles.len(), ctx.fold).iter().any(|&near| vined(&tiles[near])))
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
            // The springtide's second column stays in the first one's room on a Fold floor.
            let next_col = match ctx.fold {
                Some(fold) if ctx.roomed && first_col == fold.after_column => first_col - 1.0,
                _ => first_col + 1.0,
            };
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

/// `releaseRealmHoldsIfStuck`.
pub fn release_realm_holds_if_stuck(tiles: &mut Vec<Tile>, dirty: &mut [bool]) -> Vec<String> {
    let mut freed = reconcile_realm_holds_tracked(tiles, dirty, 1.0, None, &[]).freed;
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
pub use crate::i18n_en::js_num;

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
                dirty.swap(index, below);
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
                dirty.swap(index, far);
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

/// `resolveRealmTurn`: the realm's answer to a resolved turn, on the board the turn produced.
///
/// Preconditions (fail closed otherwise): rules 127; a match on a board without a Fold. For a match the caller
/// passes, as `board-turn-transition.ts` does: `board` = the board after the drift, `tile_ids` = the two matched
/// cards, `source_tiles` = those cards as they were turned, `pairs_by_suit` = the pair matched and every pair the
/// pop took, by suit in insertion order, `group_tile_ids` = every card of those pairs (source board order),
/// `pinned_tile_ids` = the cleanup's pins.
pub fn resolve_realm_turn(input: RealmTurnInput) -> Result<RealmTurnResult, String> {
    let RealmTurnInput { run, board, outcome, tile_ids, source_tiles, turns_this_floor, pinned_tile_ids, pairs_by_suit, group_tile_ids } =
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
        streak: Streak::to_value(&run_element_streak(run)),
        score_delta: 0.0,
        element_reactions: 0.0,
        still_turns: still_before,
    };
    let Some(start_realm_id) = start_realm.clone() else { return Ok(empty(board)) };
    // The Fold's wall (`board-fold-rules.ts`): every neighbour step stops at it; from rules 87 its rooms keep their weather.
    let fold = crate::board_fold_rules::board_fold(&board);
    let roomed = run.run_rules_version >= FOLD_WEATHER_FROM && fold.is_some();
    let severity = run_realm_severity(run);
    let mut still = still_before > 0.0;
    let level = board.level;
    let turns = nni(turns_this_floor);
    let mut ground = read_elemental_ground(&board);
    // `castImpact`: None is `undefined`; `cast_changed` is `castImpact !== board.elementCast`.
    let mut cast_impact: Option<Value> = board.rest.get("elementCast").cloned();
    let mut cast_changed = false;
    let recipe_guard = weather_guarded_recipe_tile_ids(&board, nni(run.run_rules_version));
    let columns = board_columns(&board);
    let mut pinned: Vec<String> = pinned_tile_ids.clone();
    pinned.extend(ground_anchored_tile_ids(&board.tiles, &ground));
    pinned.extend(recipe_guard.iter().cloned());
    let mut tiles: Vec<Tile> = board.tiles.clone();
    let mut dirty = vec![false; tiles.len()];
    let index_of = |id: &str, tiles: &[Tile]| tiles.iter().position(|t| t.id == id);
    let mut events: Vec<Value> = Vec::new();
    let mut realm_id = start_realm_id.clone();
    let mut secondary_id = run_realm_secondary_id(run);
    let mut gold_delta = 0.0;
    let mut reactions = 0.0;
    let mut doused = 0.0;
    let mut burnouts = 0.0;
    let mut vines_cut = 0.0;
    let mut tips = 0.0;
    let mut casts = 0.0;
    let mut touched_this_turn: Vec<String> = Vec::new();
    let mut alchemy = AlchemyLog::default();
    let mut resonance = run_element_resonance(run);
    // `resonanceAfterMiss(resonance, [])`: no stacks shed, the streak broken, no reaction.
    let mut resonance_turn = ResonanceTurn { resonance: resonance.clone(), streak: None, score: 0.0, reaction: None };
    let mut score_delta = 0.0;
    let mut element_reactions = 0.0;
    let mut still_turns = (still_before - 1.0).max(0.0);

    // 1. The sway, and at its tip the floor turns.
    let mut sway = sway_after_turn(&run_realm_sway(run), Some(&realm_id), outcome, &pairs_by_suit);
    if let Some(tip_to) = sway_tip(&sway, Some(&realm_id), run.nni("realmTipsThisFloor")) {
        let from = realm_id.clone();
        realm_id = tip_to.to_string();
        secondary_id = None;
        tips += 1.0;
        reactions += 1.0;
        sway = json!({});
        events.push(json!({
            "key": event_key(run, level, turns, "tip"), "kind": "reaction", "tileIds": tile_ids,
            "reaction": realm_reaction_name(&from, tip_to), "from": from, "to": tip_to, "cause": "sway", "gold": 0
        }));
    }
    let depth = realm_attunement_level(run, Some(&realm_id));
    let reach = severity_reach(&severity) + if severity == "raging" { (nni(depth) / DEPTH_PER_REACH).floor() } else { 0.0 };

    // 1b. A miss sheds stacks and charges.
    if outcome == Outcome::Miss {
        resonance = resonance_after_miss(&resonance, &source_tiles);
        resonance_turn = ResonanceTurn { resonance: resonance.clone(), streak: None, score: 0.0, reaction: None };
        for id in &tile_ids {
            let Some(at) = index_of(id, &tiles) else { continue };
            if tile_charge(&tiles[at]) == 0.0 {
                continue;
            }
            tiles[at].rest.shift_remove("empowered");
            dirty[at] = true;
        }
    }

    // 2. The realm answers the turn.
    if outcome == Outcome::Match {
        let mut matched: Vec<Tile> = Vec::new();
        let mut seen: Vec<&String> = Vec::new();
        for id in tile_ids.iter().chain(group_tile_ids.iter()) {
            if seen.contains(&id) {
                continue;
            }
            seen.push(id);
            if let Some(t) = source_tiles.iter().find(|t| t.id == *id).or_else(|| index_of(id, &tiles).map(|i| &tiles[i])) {
                matched.push(t.clone());
            }
        }
        let released = empowered_match_gold(&matched);
        let harvest: f64 = matched.iter().map(|t| nni_value(t.rest.get("seeded")).min(2.0)).sum();
        if harvest > 0.0 {
            gold_delta += harvest;
            let ids: Vec<String> = matched.iter().filter(|t| t.truthy("seeded")).map(|t| t.id.clone()).collect();
            events.push(json!({ "key": event_key(run, level, turns, "seed-harvest"), "kind": "harvest", "tileIds": ids, "gold": harvest }));
        }
        if matched.iter().any(|t| t.truthy("rime")) {
            still_turns = still_turns.max(1.0 + focus_of(run, "bone"));
        }
        if released > 0.0 {
            gold_delta += released;
            let ids: Vec<String> = matched.iter().filter(|t| tile_charge(t) > 0.0).map(|t| t.id.clone()).collect();
            events.push(json!({ "key": event_key(run, level, turns, "released"), "kind": "released", "tileIds": ids, "gold": released }));
        }
        let cast_suit = pairs_by_suit.first().map(|(s, _)| s.clone());
        let extra = match &cast_suit {
            Some(s) if Some(suit_realm(s)) == Some(realm_id.as_str()) || Some(suit_realm(s)) == secondary_id.as_deref() => {
                (nni(realm_attunement_level(run, Some(suit_realm(s)))) / DEPTH_PER_RESONANCE).floor()
            }
            _ => 0.0,
        };
        resonance_turn = resonance_after_match(
            &resonance,
            run_element_streak(run).as_ref(),
            &pairs_by_suit,
            &matched,
            extra,
            realm_attunement_level(run, Some("storm")),
        );
        resonance = resonance_turn.resonance.clone();
        score_delta += resonance_turn.score;
        if resonance_turn.reaction.as_ref().is_some_and(|r| r.definition.kind == "freezeover") {
            still = true;
        }
        if source_tiles.iter().any(|t| t.has("fuse")) {
            doused += 1.0;
            gold_delta += DOUSE_GOLD;
            events.push(json!({ "key": event_key(run, level, turns, "doused"), "kind": "doused", "tileIds": tile_ids, "gold": DOUSE_GOLD }));
        }
        let mut cut: Vec<String> = Vec::new();
        let mut cut_gold = 0.0;
        let mut thawed: Vec<String> = Vec::new();
        for id in &tile_ids {
            let Some(at) = index_of(id, &tiles) else { continue };
            for near in orthogonal_neighbour_indices(at, columns, tiles.len(), fold.as_ref()) {
                let tile = &tiles[near];
                if tile.state != "hidden" {
                    continue;
                }
                if tile.rest.get("vined") == Some(&Value::Bool(true)) {
                    let id = tile.id.clone();
                    cut_gold += if tile.rest.get("bloom") == Some(&Value::Bool(true)) { BLOOM_CUT_GOLD } else { VINE_CUT_GOLD };
                    tiles[near].rest.shift_remove("vined");
                    tiles[near].rest.shift_remove("bloom");
                    dirty[near] = true;
                    cut.push(id);
                } else if nni_value(tile.rest.get("frost")) > 0.0 {
                    let id = tile.id.clone();
                    tiles[near].rest.shift_remove("frost");
                    dirty[near] = true;
                    thawed.push(id);
                }
            }
        }
        if !cut.is_empty() {
            vines_cut += cut.len() as f64;
            gold_delta += cut_gold;
            events.push(json!({ "key": event_key(run, level, turns, "harvest"), "kind": "harvest", "tileIds": cut, "gold": cut_gold }));
        }
        if !thawed.is_empty() {
            events.push(json!({ "key": event_key(run, level, turns, "shatter"), "kind": "thaw", "tileIds": thawed }));
        }
    } else if !still && (realm_id == "frost" || secondary_id.as_deref() == Some("frost")) {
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
    if outcome == Outcome::Miss && !still {
        for answering in [Some(realm_id.clone()), secondary_id.clone()].into_iter().flatten() {
            if answering == "frost" || !realm_backlash_runs(&severity, realm_attunement_level(run, Some(&answering))) {
                continue;
            }
            let kind = if answering == realm_id { "backlash".to_string() } else { format!("backlash:{answering}") };
            let mut rng = rng_for(&kind, run, level, turns);
            if let Some((kind, ids)) = resolve_realm_backlash(&answering, &mut tiles, &mut dirty, columns, &pinned, &tile_ids, &mut rng, &mut alchemy) {
                backlashes += 1.0;
                for id in &ids {
                    touched_this_turn.push(id.clone());
                }
                events.push(json!({ "key": event_key(run, level, turns, kind), "kind": kind, "tileIds": ids }));
            }
        }
    }

    let mut lit_tile_ids: Vec<String> = Vec::new();
    // 2b. The matched group casts its element (`element-group-rules.ts`).
    if outcome == Outcome::Match && !group_tile_ids.is_empty() {
        let cast_suit = pairs_by_suit.first().map(|(s, _)| s.clone());
        let tier = cast_suit.as_deref().map_or(0.0, |s| resonance_tier(resonance_of(&resonance, s)) + focus_of(run, s));
        let cast_group: Vec<String> = group_tile_ids
            .iter()
            .filter(|id| index_of(id, &tiles).and_then(|i| tiles[i].suit()).map(str::to_string) == cast_suit)
            .cloned()
            .collect();
        let field = cast_suit.as_deref().map(|s| {
            cast_elemental_ground(&mut tiles, &mut dirty, columns, &ground, &cast_group, &tile_ids, s, &realm_id, secondary_id.as_deref(), &mut alchemy, fold.as_ref())
        });
        if let Some(f) = &field {
            ground = f.ground.clone();
            gold_delta += f.gold;
            score_delta += f.score;
            still_turns = still_turns.max(f.still_turns);
            if f.still_turns > 0.0 {
                still = true;
            }
            if f.resonance_gain > 0.0 {
                let mut next = resonance.as_object().cloned().unwrap_or_default();
                for suit in &f.reaction_elements {
                    let have = resonance_of(&Value::Object(next.clone()), suit);
                    next.insert(suit.clone(), json!(have + f.resonance_gain));
                }
                resonance = Value::Object(next);
            }
            lit_tile_ids.extend(f.lit_tile_ids.iter().cloned());
            touched_this_turn.extend(f.touched_tile_ids.iter().cloned());
            pinned = pinned_tile_ids.clone();
            pinned.extend(ground_anchored_tile_ids(&tiles, &ground));
        }
        let mut cast_pinned: Vec<String> = pinned_tile_ids.clone();
        cast_pinned.extend(recipe_guard.iter().cloned());
        let quench = field.as_ref().is_some_and(|f| f.quench_fire)
            || resonance_turn.reaction.as_ref().is_some_and(|r| r.definition.kind == "steam" || r.definition.kind == "melt");
        let anchored = pinned.clone();
        let cast = cast_element(
            &mut tiles,
            &mut dirty,
            &mut alchemy,
            CastInput {
                columns,
                fold: fold.as_ref(),
                group_tile_ids: &cast_group,
                realm_id: Some(&realm_id),
                secondary_id: secondary_id.as_deref(),
                pinned: &cast_pinned,
                anchored: &anchored,
                tier,
                combo: run.stats.get("currentStreak").and_then(Value::as_f64).unwrap_or(0.0),
                quench_fire: quench,
                multiplier: chain_mult(run_chain_tier(run)),
            },
        );
        if let Some(mut cast) = cast {
            let forged = apply_forged_cast(&mut tiles, &mut dirty, &cast.touched_tile_ids, &cast.suit, focus_of(run, &cast.suit));
            lit_tile_ids.extend(forged.lit.iter().cloned());
            alchemy.empowered.extend(forged.charged.iter().cloned());
            for contact in cast.contacts.iter_mut() {
                if contact.get("tileId").and_then(Value::as_str).is_some_and(|id| forged.charged.iter().any(|c| c == id)) {
                    contact["outcome"] = json!("charged");
                }
            }
            let focus_calm = if cast.suit == "bone" { focus_of(run, "bone") } else { 0.0 };
            if focus_calm > 0.0 {
                still_turns = still_turns.max(focus_calm);
                still = true;
            }
            let forge_detail = [
                if focus_calm > 0.0 { format!("{} calm turns banked by Frost focus", js_num(focus_calm)) } else { String::new() },
                if !forged.charged.is_empty() { format!("{} fires converted to charge", forged.charged.len()) } else { String::new() },
                if !forged.lit.is_empty() { format!("{} faces revealed by the current", forged.lit.len()) } else { String::new() },
                if !forged.bloomed.is_empty() { format!("{} seeds ripened", forged.bloomed.len()) } else { String::new() },
            ]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" · ");
            if !forge_detail.is_empty() {
                cast.summary += &format!(" · Focus: {forge_detail}");
            }
            pinned = pinned_tile_ids.clone();
            pinned.extend(ground_anchored_tile_ids(&tiles, &ground));
            let key = event_key(run, level, turns, cast.kind);
            let reactions_list: Vec<Value> = match field.as_ref().and_then(|f| f.reaction_impact.clone()) {
                Some(mut impact) => {
                    impact["eventKey"] = json!(format!("{key}:ground"));
                    vec![impact]
                }
                None => vec![],
            };
            let detail = [field.as_ref().map(|f| f.detail.clone()).unwrap_or_default(), forge_detail.clone()]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" · ");
            cast_impact = Some(json!({
                "key": key, "suit": cast.suit, "sourceCells": cast.source_cells, "contacts": cast.contacts,
                "multiplier": cast.multiplier, "power": cast.power, "groupPairs": cast.group_pairs,
                "reactions": reactions_list, "reaction": field.as_ref().and_then(|f| f.reaction.clone()), "detail": detail
            }));
            cast_changed = true;
            casts += 1.0;
            touched_this_turn.extend(cast.touched_tile_ids.iter().cloned());
            let mut ids: Vec<String> = Vec::new();
            for id in cast.group_tile_ids.iter().chain(cast.touched_tile_ids.iter()).chain(field.iter().flat_map(|f| f.touched_tile_ids.iter())) {
                if !ids.contains(id) {
                    ids.push(id.clone());
                }
            }
            let mut event = json!({ "key": key, "kind": cast.kind, "tileIds": ids });
            if let Some(f) = &field {
                event["ground"] = json!({ "cells": f.cells, "reaction": f.reaction, "detail": format!("{} · {}", cast.summary, f.detail) });
                event["gold"] = json!(f.gold);
            }
            events.push(event);
        }
    }

    // 2c. A primed streak meets a different element: the two react.
    if let Some(pending) = resonance_turn.reaction.clone() {
        let def = pending.definition;
        let potency = pending.potency;
        let group: Vec<usize> = group_tile_ids.iter().filter_map(|id| index_of(id, &tiles)).collect();
        let nearest = cards_within_reach(&tiles, columns.max(1.0), &group, tiles.len() as f64, None);
        let reaction = resolve_element_reaction(def.kind, potency, &mut tiles, &mut dirty, &nearest, Some(&mut alchemy));
        touched_this_turn.extend(reaction.touched_tile_ids.iter().cloned());
        if cast_impact.as_ref().is_some_and(js_truthy) {
            let detail = format!("Amplified {} ×{}: {}", def.name, js_num(potency), element_reaction_summary(def.kind, potency));
            let mut ci = cast_impact.clone().unwrap();
            let mut list = ci.get("reactions").and_then(Value::as_array).cloned().unwrap_or_default();
            list.push(json!({
                "eventKey": event_key(run, level, turns, def.kind), "kind": def.kind, "scope": "streak", "potency": potency,
                "sourceCells": group, "changes": reaction.changes, "gold": reaction.gold, "score": reaction.score,
                "stillTurns": reaction.still_turns, "resonanceGain": reaction.resonance_gain
            }));
            ci["reaction"] = json!(def.name);
            ci["reactions"] = json!(list);
            let old_detail = ci.get("detail").map(js_template).unwrap_or_else(|| "undefined".into());
            ci["detail"] = json!(format!("{old_detail} · {detail}"));
            let key = ci.get("key").cloned();
            cast_impact = Some(ci);
            cast_changed = true;
            if let Some(ev) = events.iter_mut().find(|e| e.get("key") == key.as_ref() && key.is_some()) {
                if ev.get("ground").is_some_and(js_truthy) {
                    let gd = ev["ground"].get("detail").map(js_template).unwrap_or_else(|| "undefined".into());
                    ev["ground"]["detail"] = json!(format!("{gd} · {detail}"));
                }
            }
        }
        element_reactions += 1.0;
        gold_delta += reaction.gold;
        score_delta += reaction.score;
        lit_tile_ids.extend(reaction.lit_tile_ids.iter().cloned());
        still_turns = still_turns.max(reaction.still_turns);
        if reaction.resonance_gain > 0.0 {
            let mut next = resonance.as_object().cloned().unwrap_or_default();
            for suit in def.elements {
                let have = resonance_of(&Value::Object(next.clone()), suit);
                next.insert(suit.to_string(), json!(have + reaction.resonance_gain));
            }
            resonance = Value::Object(next);
        }
        let mut ids = tile_ids.clone();
        ids.extend(reaction.touched_tile_ids.iter().cloned());
        let mut event = json!({
            "key": event_key(run, level, turns, def.kind), "kind": def.kind, "tileIds": ids, "reaction": def.name,
            "potency": reaction.potency, "from": suit_realm(&pending.spent.suit)
        });
        if reaction.gold > 0.0 {
            event["gold"] = json!(reaction.gold);
        }
        events.push(event);
    }

    // A reaction can remove rime after the cast; weather reads the anchors as they are now.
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
        for &index in &burnt_out {
            let mut near: Vec<usize> = orthogonal_neighbour_indices(index, columns, tiles.len(), fold.as_ref())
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
    if !still && is_realm_weather_turn(&realm_id, &severity, turns) {
        let count = run.nni("realmWeatherThisFloor");
        let weather_realm = match &secondary_id {
            Some(secondary) if count % 2.0 == 1.0 => secondary.clone(),
            _ => realm_id.clone(),
        };
        let weather_reach = severity_reach(&severity)
            + if severity == "raging" { (nni(realm_attunement_level(run, Some(&weather_realm))) / DEPTH_PER_REACH).floor() } else { 0.0 };
        let peak = (count + 1.0) % REALM_PEAK_EVERY == 0.0;
        let mut rng = rng_for(&weather_realm, run, level, turns);
        let ctx = WeatherCtx { columns, pinned: &weather_pinned, fold: fold.as_ref(), roomed };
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
    let hold_policy = reconcile_realm_holds_tracked(&mut tiles, &mut dirty, columns, Some(&board.tiles), &hold_pins);
    let stuck = release_realm_holds_if_stuck(&mut tiles, &mut dirty);
    let freed = uniq(hold_policy.freed.iter().cloned().chain(stuck));
    let frozen = tiles
        .iter()
        .filter(|t| t.state == "hidden" && frost_positive(t) && board.tiles.iter().find(|o| o.id == t.id).map_or(true, |o| !frost_positive(o)))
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
            .filter(|id| tiles.iter().find(|t| t.id == *id).is_some_and(|t| t.state == "hidden" && if frost_event { frost_positive(t) } else { vined(t) }))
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

    // TS asks whether a cell holds another tile object than it started with (`tile !== board.tiles[index]`): a rebuilt
    // tile (`dirty`, which follows its tile through a swap) or another cell's tile. Two swaps that undo each other (the
    // undertow takes two missed cards of one column down and back) leave every cell its own tile, and the board unchanged.
    let changed = dirty.iter().enumerate().any(|(i, d)| *d || tiles.get(i).map(|t| &t.id) != board.tiles.get(i).map(|t| &t.id));
    if cast_changed && cast_impact.as_ref().is_some_and(js_truthy) {
        let finished = finish_element_cast(cast_impact.as_ref().unwrap(), &tiles);
        let key = finished.get("key").cloned();
        let detail = finished.get("detail").cloned().unwrap_or(Value::Null);
        if let Some(ev) = events.iter_mut().find(|e| key.is_some() && e.get("key") == key.as_ref()) {
            if ev.get("ground").is_some_and(js_truthy) {
                ev["ground"]["detail"] = detail;
            }
        }
        cast_impact = Some(finished);
    }
    let ground_differs = ground.iter().enumerate().any(|(i, cell)| {
        let old = board.rest.get("elementalGround").and_then(|g| g.get(i)).filter(|v| !v.is_null());
        match (cell, old) {
            (None, None) => false,
            (Some(c), Some(o)) => o.as_str() != Some(c.as_str()),
            _ => true,
        }
    });
    let mut out_board = board.clone();
    if changed || cast_changed || ground_differs {
        out_board.tiles = tiles;
        out_board.rest.insert(
            "elementalGround".into(),
            Value::Array(ground.iter().map(|g| g.clone().map(Value::String).unwrap_or(Value::Null)).collect()),
        );
        match &cast_impact {
            Some(ci) => {
                out_board.rest.insert("elementCast".into(), ci.clone());
            }
            None => {
                out_board.rest.shift_remove("elementCast");
            }
        }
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
        reactions,
        doused,
        burnouts,
        vines_cut,
        frozen,
        backlashes,
        sway,
        tips,
        casts,
        empowered: alchemy.empowered.len() as f64,
        neutralized: alchemy.neutralized.len() as f64,
        resonance,
        streak: Streak::to_value(&resonance_turn.streak),
        score_delta,
        element_reactions,
        still_turns,
    })
}

/// A value as a JS template literal prints it (strings bare).
fn js_template(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => js_num(n.as_f64().unwrap_or(0.0)),
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        _ => "[object Object]".into(),
    }
}

/// `realmReactionName` (`realm-omen-rules.ts`, English).
fn realm_reaction_name(from: &str, to: &str) -> &'static str {
    match (from, to) {
        ("frost", "frost") => "Deep Freeze",
        ("frost", "ember") => "Thaw",
        ("frost", "tide") => "Meltwater",
        ("frost", "storm") => "Hailstorm",
        ("frost", _) => "First Spring",
        ("ember", "frost") => "Quench",
        ("ember", "ember") => "Flare",
        ("ember", "tide") => "Steam",
        ("ember", "storm") => "Firestorm",
        ("ember", _) => "Ashbloom",
        ("tide", "frost") => "Freeze-over",
        ("tide", "ember") => "Boil",
        ("tide", "tide") => "Surge",
        ("tide", "storm") => "Downpour",
        ("tide", _) => "Mire",
        ("storm", "frost") => "Whiteout",
        ("storm", "ember") => "Kindled Sky",
        ("storm", "tide") => "Deluge",
        ("storm", "storm") => "Squall",
        ("storm", _) => "Thornstorm",
        (_, "frost") => "Frostbloom",
        (_, "ember") => "Wildfire",
        (_, "tide") => "Flood",
        (_, "storm") => "Green Lightning",
        _ => "Overrun",
    }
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

/// How many seeded strikes a called storm gets to find something to land on (`CALLED_WEATHER_ATTEMPTS`).
const CALLED_WEATHER_ATTEMPTS: usize = 4;
/// Weathers that move cards: the ones whose cards a called storm lights (`MOVING_WEATHER`).
const MOVING_WEATHER: [&str; 4] = ["blizzard", "current", "springtide", "lightning"];

/// `CalledWeather`: the board after the storm, its event, and the cards it lit.
pub struct CalledWeather {
    pub board: Board,
    pub event: Value,
    pub lit_tile_ids: Vec<String>,
}

/// `callRealmWeather`: the realm's weather, called now (the Storm Glass, the Still Bell's answer), on top of its own clock,
/// with the holds reconciled after it. None off a realm floor, or when the weather found nothing to touch.
pub fn call_realm_weather(run: &RunState, salt: &str, peak: bool, light_moved: bool) -> Option<CalledWeather> {
    let realm_id = run_realm_id(run)?;
    let board = run.board.as_ref()?;
    let severity = run_realm_severity(run);
    let level = board.level;
    let turns = run.nni("turnsThisFloor");
    let ground = read_elemental_ground(board);
    let recipe_guard = weather_guarded_recipe_tile_ids(board, nni(run.run_rules_version));
    let pinned_tile_ids = string_array(run.get("pinnedTileIds"));
    let mut pinned: Vec<String> = pinned_tile_ids.clone();
    pinned.extend(ground_anchored_tile_ids(&board.tiles, &ground));
    pinned.extend(recipe_guard.iter().cloned());
    let reach = severity_reach("raging").max(
        severity_reach(&severity) + if severity == "raging" { (nni(realm_attunement_level(run, Some(&realm_id))) / DEPTH_PER_REACH).floor() } else { 0.0 },
    );
    let fold = crate::board_fold_rules::board_fold(board);
    let roomed = run.run_rules_version >= FOLD_WEATHER_FROM && fold.is_some();
    let columns = board_columns(board);
    let ctx = WeatherCtx { columns, pinned: &pinned, fold: fold.as_ref(), roomed };
    let count = run.nni("realmWeatherThisFloor");
    let mut tiles = board.tiles.clone();
    let mut dirty = vec![false; tiles.len()];
    let mut strike: (Vec<String>, &'static str, Vec<String>) = (Vec::new(), "blizzard", Vec::new());
    let mut alchemy = AlchemyLog::default();
    for attempt in 0..CALLED_WEATHER_ATTEMPTS {
        if !strike.0.is_empty() || !alchemy.empowered.is_empty() {
            break;
        }
        tiles = board.tiles.clone();
        dirty = vec![false; tiles.len()];
        alchemy = AlchemyLog::default();
        let mut rng = rng_for(&format!("glass:{salt}:{attempt}"), run, level, turns);
        strike = strike_weather(&realm_id, peak, &mut tiles, &mut dirty, &ctx, &mut rng, &mut alchemy, run, level, count, reach);
    }
    if strike.0.is_empty() && alchemy.empowered.is_empty() {
        return None;
    }
    // Weather that only met its own kind fed it.
    if strike.0.is_empty() {
        strike = (alchemy.empowered.clone(), "empowered", Vec::new());
    }
    let mut hold_pins = pinned_tile_ids;
    hold_pins.extend(recipe_guard.iter().cloned());
    hold_pins.extend(tiles.iter().filter(|t| t.truthy("rime")).map(|t| t.id.clone()));
    reconcile_realm_holds_tracked(&mut tiles, &mut dirty, columns, Some(&board.tiles), &hold_pins);
    release_realm_holds_if_stuck(&mut tiles, &mut dirty);
    let hidden: Vec<&str> = tiles.iter().filter(|t| t.state == "hidden").map(|t| t.id.as_str()).collect();
    let cell = |list: &[Tile], id: &str| list.iter().position(|t| t.id == id);
    let moved: Vec<String> = if light_moved && MOVING_WEATHER.contains(&strike.1) {
        strike.0.iter().filter(|id| cell(&tiles, id) != cell(&board.tiles, id)).cloned().collect()
    } else {
        Vec::new()
    };
    let lit: Vec<String> = uniq(strike.2.iter().cloned().chain(moved)).into_iter().filter(|id| hidden.contains(&id.as_str())).collect();
    let mut next = board.clone();
    next.tiles = tiles;
    Some(CalledWeather {
        board: next,
        event: json!({ "key": event_key(run, level, turns, &format!("glass-{salt}-{}", strike.1)), "kind": strike.1, "tileIds": strike.0 }),
        lit_tile_ids: lit,
    })
}
