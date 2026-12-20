//! `chunk-break-rules.ts`: the chunk break, what a match does to the board around it.
//!
//! Entry points (TS names in brackets):
//! - `resolve_chunk_break(input: &ChunkBreakInput) -> ChunkBreakResult` [`resolveChunkBreak`, the kindling relics
//!   included]
//! - `find_suit_region(board: &Board, seed_ids: &[String], depth: f64, options: &SuitRegionOptions) -> Vec<usize>`
//!   [`findSuitRegion`]
//! - `suit_can_still_pop(board: &Board, suit: &str, diagonal: bool, ignore: &[String]) -> bool` [`suitCanStillPop`]
//! - `orthogonal_neighbours(index, columns, total, fold, cross_doors) -> Vec<usize>` [`orthogonalNeighbours`, order
//!   left, right, up, down], `diagonal_neighbours(index, columns, total, fold) -> Vec<usize>` [`diagonalNeighbours`]
//! - `chunk_break_score(level: f64, pairs: f64, tier: &str, waves: f64) -> f64` [`chunkBreakScore`],
//!   `chunk_score_per_pair(level: f64) -> f64`, `wave_mult(waves: f64) -> f64`, `chain_mult(tier: &str) -> f64`
//!   [`CHAIN_MULT[tier]`], `chunk_break_momentum_pairs(result: &ChunkBreakResult) -> f64`
//!   [`chunkBreakMomentumPairs`], `break_pair_cap(tier, floor_archetype_id) -> f64`, `ripple_waves(tier) -> f64`
//! - `tile_is_plain_apart_from_findable(tile: &Tile) -> bool`, `tile_can_break_in_chunk(tile: &Tile) -> bool`
//!
//! `ChunkBreakResult::to_value()` is the TS result object, `relicPop` only when a kindling relic added pairs.

use serde_json::{json, Map, Value};

use crate::board_fold_rules::{board_fold, fold_cuts_edge, fold_door_open_for, fold_room_of, BoardFold};
use crate::carve_rules::{carve_step, live_carve, on_carved_side, CARVE_BURST_EXTRA_PAIRS};
use crate::chain_tier_rules::get_chain_tier;
use crate::combo_heat_perks::run_combo_heat_perks;
use crate::element_resonance_rules::PopSpec;
use crate::relic_pool::live;
use crate::relic_pool_kindling::{fuse_cord_first_match, fuse_cord_tier, FUSE_CORD_REACTION_PAIRS, POWDER_KEG_PAIRS};
use crate::state::{nni, Board, RunState, Tile};
use crate::tile_identity::is_singleton_utility_pair_key;

pub const BOUNDED_BREAK_REACH: f64 = 1.0;
pub const CLEAN_BREAK_REACH: f64 = BOUNDED_BREAK_REACH * 2.0;
pub const BREATHER_BREAK_PAIR_BONUS: f64 = 1.0;
pub const WAVE_MULT_STEP: f64 = 0.75;
pub const WAVE_MULT_CAP: f64 = 6.0;
pub const RIPPLE_MAX_WAVES: f64 = 3.0;
pub const SHARP_WAVES: f64 = 2.0;
pub const POP_WAVES: f64 = 1.0;
pub const CLEAN_WAVES: f64 = 1.0;
pub const SEVERANCE_DROP_REACH: f64 = 2.0;
pub const SEVERANCE_DROP_MAX_PAIRS: usize = 1;

/// `CHAIN_MULT[tier]`.
pub fn chain_mult(tier: &str) -> f64 {
    match tier {
        "clean" => 2.0,
        "sharp" => 4.0,
        "fever" => 8.0,
        _ => 1.0,
    }
}

/// `BREAK_PAIR_CAP[tier]`.
fn break_pair_cap_of(tier: &str) -> f64 {
    match tier {
        "clean" => 1.0,
        "sharp" => 2.0,
        "fever" => 4.0,
        _ => 0.0,
    }
}

/// `breakPairCap`.
pub fn break_pair_cap(tier: &str, floor_archetype_id: Option<&str>) -> f64 {
    break_pair_cap_of(tier) + if floor_archetype_id == Some("breather") { BREATHER_BREAK_PAIR_BONUS } else { 0.0 }
}

/// `breakClumpReach`.
pub fn break_clump_reach(tier: &str) -> f64 {
    if tier == "none" || !matches!(tier, "clean" | "sharp" | "fever") {
        BOUNDED_BREAK_REACH
    } else {
        CLEAN_BREAK_REACH
    }
}

/// `breakWalksDiagonals`: every tier walks corners.
pub fn break_walks_diagonals(tier: &str) -> bool {
    matches!(tier, "none" | "clean" | "sharp" | "fever")
}

/// `breakBridgeClumps`.
pub fn break_bridge_clumps(tier: &str) -> f64 {
    if tier == "fever" {
        1.0
    } else {
        0.0
    }
}

/// `rippleWaves`.
pub fn ripple_waves(tier: &str) -> f64 {
    match tier {
        "fever" => RIPPLE_MAX_WAVES,
        "sharp" => SHARP_WAVES,
        "clean" => CLEAN_WAVES,
        _ => POP_WAVES,
    }
}

/// `waveMult`.
pub fn wave_mult(waves: f64) -> f64 {
    WAVE_MULT_CAP.min(1.0 + WAVE_MULT_STEP * (nni(waves) - 1.0).max(0.0))
}

/// `calculateMatchScore(level, 0)` (`scoring-rules.ts`), the base a broken pair is derived from.
fn base_match_score(level: f64) -> f64 {
    let level = if level.is_finite() { level } else { 0.0 };
    (20.0 + 5.0 * (level - 1.0).max(0.0)).floor()
}

/// `chunkScorePerPair`.
pub fn chunk_score_per_pair(level: f64) -> f64 {
    (base_match_score(level) * 0.6).floor()
}

/// `chunkBreakScore`.
pub fn chunk_break_score(level: f64, pairs: f64, tier: &str, waves: f64) -> f64 {
    let count = nni(pairs);
    if count == 0.0 {
        return 0.0;
    }
    (chunk_score_per_pair(level) * count * chain_mult(tier) * wave_mult(waves)).floor()
}

/// `getSafeBoardColumns`.
pub fn safe_columns(board: &Board) -> usize {
    match board.rest.get("columns").and_then(Value::as_f64) {
        Some(c) if c.is_finite() => c.floor().max(1.0) as usize,
        _ => 1,
    }
}

fn findable_kind(tile: &Tile) -> Option<&str> {
    tile.rest.get("findableKind").and_then(Value::as_str)
}

fn has_findable(tile: &Tile) -> bool {
    tile.rest.get("findableKind").is_some_and(|v| !v.is_null())
}

fn cursed_pair_key(board: &Board) -> Option<&str> {
    board.str("cursedPairKey")
}

/// `tileIsPlainApartFromFindable`.
pub fn tile_is_plain_apart_from_findable(tile: &Tile) -> bool {
    tile.state == "hidden" && !is_singleton_utility_pair_key(&tile.pair_key)
}

/// `tileCanBreakInChunk`.
pub fn tile_can_break_in_chunk(tile: &Tile) -> bool {
    tile_is_plain_apart_from_findable(tile) && !has_findable(tile)
}

/// `orthogonalNeighbours`: left, right, up, down; the Fold's wall cuts them, its door only when `cross_doors`.
pub fn orthogonal_neighbours(index: usize, columns: usize, total: usize, fold: Option<&BoardFold>, cross_doors: bool) -> Vec<usize> {
    let row = index / columns;
    let col = index % columns;
    let mut out = Vec::new();
    if col > 0 {
        out.push(index - 1);
    }
    if col + 1 < columns && index + 1 < total {
        out.push(index + 1);
    }
    if row > 0 {
        out.push(index - columns);
    }
    if index + columns < total {
        out.push(index + columns);
    }
    if fold.is_some() {
        out.retain(|&cell| !fold_cuts_edge(index, cell, columns as f64, fold, cross_doors));
    }
    out
}

/// `diagonalNeighbours`.
pub fn diagonal_neighbours(index: usize, columns: usize, total: usize, fold: Option<&BoardFold>) -> Vec<usize> {
    let row = (index / columns) as i64;
    let col = (index % columns) as i64;
    let cols = columns as i64;
    let mut out = Vec::new();
    for (dr, dc) in [(-1i64, -1i64), (-1, 1), (1, -1), (1, 1)] {
        let (r, c) = (row + dr, col + dc);
        let cell = r * cols + c;
        if r >= 0 && c >= 0 && c < cols && cell < total as i64 && !fold_cuts_edge(index, cell as usize, columns as f64, fold, true) {
            out.push(cell as usize);
        }
    }
    out
}

#[derive(Clone, Debug, Default)]
pub struct SuitRegionOptions<'a> {
    pub diagonal: bool,
    pub exclude: &'a [String],
    /// `crossDoors`, open unless said (`None` is open).
    pub cross_doors: Option<bool>,
    pub carve: Option<&'a str>,
}

/// `findSuitRegion`: the connected same-suit region around the seeds, through hidden tiles only; seeds excluded.
pub fn find_suit_region(board: &Board, seed_ids: &[String], depth: f64, options: &SuitRegionOptions) -> Vec<usize> {
    let columns = safe_columns(board);
    let total = board.tiles.len();
    let fold = board_fold(board);
    let cross = options.cross_doors.unwrap_or(true);
    let seeds: Vec<usize> = seed_ids.iter().filter_map(|id| board.tile_index(id)).collect();
    let mut suits: Vec<&str> = Vec::new();
    for &index in &seeds {
        if let Some(suit) = board.tiles[index].suit().filter(|s| !s.is_empty()) {
            if !suits.contains(&suit) {
                suits.push(suit);
            }
        }
    }
    if seeds.is_empty() || suits.is_empty() {
        return Vec::new();
    }
    let neighbours_of = |cell: usize| -> Vec<usize> {
        let mut out = orthogonal_neighbours(cell, columns, total, fold.as_ref(), cross);
        if options.diagonal {
            out.extend(diagonal_neighbours(cell, columns, total, fold.as_ref()));
        }
        out
    };
    let of_suit = |cell: usize| -> bool {
        let tile = &board.tiles[cell];
        tile.state == "hidden" && tile.suit().is_some_and(|s| !s.is_empty() && suits.contains(&s))
    };
    let mut seen = vec![false; total];
    for &s in &seeds {
        seen[s] = true;
    }
    for id in options.exclude {
        if let Some(index) = board.tile_index(id) {
            seen[index] = true;
        }
    }
    let mut region: Vec<usize> = Vec::new();
    let mut frontier = seeds.clone();
    let mut step = 0.0;
    while step < depth && !frontier.is_empty() {
        let mut next = Vec::new();
        for &from in &frontier {
            for cell in neighbours_of(from) {
                if seen[cell] || !of_suit(cell) {
                    continue;
                }
                seen[cell] = true;
                region.push(cell);
                next.push(cell);
            }
        }
        frontier = next;
        step += 1.0;
    }
    if let Some(direction) = options.carve {
        let starts: Vec<usize> = seeds.iter().chain(region.iter()).copied().collect();
        for from in starts {
            let Some(cell) = carve_step(from, columns, total, direction) else { continue };
            if seen[cell] || !of_suit(cell) {
                continue;
            }
            if fold.is_some() && !orthogonal_neighbours(from, columns, total, fold.as_ref(), cross).contains(&cell) {
                continue;
            }
            seen[cell] = true;
            region.push(cell);
        }
    }
    region
}

/// `suitCanStillPop`: two whole hidden pairs of the suit within a chain-zero pop's reach of each other.
pub fn suit_can_still_pop(board: &Board, suit: &str, diagonal: bool, ignore: &[String]) -> bool {
    let mut by_pair_key: Vec<(&str, Vec<&Tile>)> = Vec::new();
    for tile in &board.tiles {
        if tile.suit() != Some(suit) || tile.state != "hidden" || ignore.contains(&tile.pair_key) {
            continue;
        }
        match by_pair_key.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(tile),
            None => by_pair_key.push((&tile.pair_key, vec![tile])),
        }
    }
    let whole: Vec<&(&str, Vec<&Tile>)> = by_pair_key.iter().filter(|(_, halves)| halves.len() == 2).collect();
    if whole.len() < 2 {
        return false;
    }
    let cursed = cursed_pair_key(board);
    let can_be_taken = |(key, halves): &(&str, Vec<&Tile>)| Some(*key) != cursed && halves.iter().all(|h| tile_is_plain_apart_from_findable(h));
    for (seed_key, seed_halves) in whole.iter().map(|e| (e.0, &e.1)) {
        let seed_ids: Vec<String> = seed_halves.iter().map(|h| h.id.clone()).collect();
        let region: Vec<&str> = find_suit_region(
            board,
            &seed_ids,
            SEVERANCE_DROP_REACH,
            &SuitRegionOptions { diagonal, exclude: &seed_ids, cross_doors: None, carve: None },
        )
        .into_iter()
        .map(|index| board.tiles[index].id.as_str())
        .collect();
        for entry in &whole {
            if entry.0 == seed_key || !can_be_taken(entry) {
                continue;
            }
            if entry.1.iter().all(|h| region.contains(&h.id.as_str())) {
                return true;
            }
        }
    }
    false
}

#[derive(Clone, Debug, PartialEq)]
pub struct ChunkBreakResult {
    pub board: Board,
    pub tier: &'static str,
    pub broken_pair_keys: Vec<String>,
    pub broken_tile_ids: Vec<String>,
    pub score: f64,
    pub claimed_findable_kind: Option<String>,
    pub dropped_pair_keys: Vec<String>,
    pub waves: f64,
    pub wave_pair_keys: Vec<Vec<String>>,
    /// `relicPop`: the kindling relic that added pairs, and how many.
    pub relic_pop: Option<(&'static str, f64)>,
}

impl ChunkBreakResult {
    fn nothing(board: &Board, tier: &'static str) -> Self {
        ChunkBreakResult {
            board: board.clone(),
            tier,
            broken_pair_keys: Vec::new(),
            broken_tile_ids: Vec::new(),
            score: 0.0,
            claimed_findable_kind: None,
            dropped_pair_keys: Vec::new(),
            waves: 0.0,
            wave_pair_keys: Vec::new(),
            relic_pop: None,
        }
    }

    /// The TS `ChunkBreakResult`, as JSON.
    pub fn to_value(&self) -> Value {
        let mut out = Map::new();
        out.insert("board".into(), serde_json::to_value(&self.board).unwrap_or(Value::Null));
        out.insert("tier".into(), json!(self.tier));
        out.insert("brokenPairKeys".into(), json!(self.broken_pair_keys));
        out.insert("brokenTileIds".into(), json!(self.broken_tile_ids));
        out.insert("score".into(), json!(self.score));
        out.insert("claimedFindableKind".into(), json!(self.claimed_findable_kind));
        out.insert("droppedPairKeys".into(), json!(self.dropped_pair_keys));
        out.insert("waves".into(), json!(self.waves));
        out.insert("wavePairKeys".into(), json!(self.wave_pair_keys));
        if let Some((id, pairs)) = self.relic_pop {
            out.insert("relicPop".into(), json!({ "id": id, "pairs": pairs }));
        }
        Value::Object(out)
    }
}

/// `chunkBreakMomentumPairs`: half credit (rounded up) for the pop's own wave, whole credit for the rest.
pub fn chunk_break_momentum_pairs(result: &ChunkBreakResult) -> f64 {
    let pop = result.wave_pair_keys.first().map(|w| w.len()).unwrap_or(0) as f64;
    let rest = (result.broken_pair_keys.len() as f64 - pop).max(0.0);
    (pop / 2.0).ceil() + rest
}

/// What `resolveChunkBreak` is given.
pub struct ChunkBreakInput<'a> {
    pub board: &'a Board,
    pub run: &'a RunState,
    pub matched_tile_ids: &'a [String],
    pub chain: f64,
    /// `spec`: `PopSpec::NoRealm` where TS leaves it out (`undefined`), `Nothing` for `null`.
    pub spec: PopSpec,
}

/// Mark the broken pairs removed (`{...tile, state: 'removed', brokenByChunk, brokenAtTier, brokenAtWave, findableKind: undefined}`).
fn break_tiles(board: &Board, broken: &[String], tier: &str, wave_of: impl Fn(&str) -> f64) -> Board {
    let mut next = board.clone();
    next.matched_pairs = nni(board.matched_pairs) + broken.len() as f64;
    for tile in &mut next.tiles {
        if broken.contains(&tile.pair_key) {
            tile.state = "removed".into();
            tile.rest.insert("brokenByChunk".into(), json!(true));
            tile.rest.insert("brokenAtTier".into(), json!(tier));
            let wave = wave_of(&tile.pair_key);
            tile.rest.insert("brokenAtWave".into(), json!(wave));
            tile.rest.shift_remove("findableKind");
        }
    }
    next
}

fn broken_tile_ids(board: &Board, broken: &[String]) -> Vec<String> {
    board.tiles.iter().filter(|t| broken.contains(&t.pair_key)).map(|t| t.id.clone()).collect()
}

/// `resolveReactionBurst`: the nearest pairs of the two elements that met, as many of each as the reaction allows.
fn resolve_reaction_burst(
    board: &Board,
    tier: &'static str,
    matched_tile_ids: &[String],
    suits: &[String],
    pairs_per_suit: f64,
    bonus_pairs: f64,
    carve: Option<&str>,
) -> Option<ChunkBreakResult> {
    let columns = safe_columns(board);
    let origins: Vec<usize> = board.tiles.iter().enumerate().filter(|(_, t)| matched_tile_ids.contains(&t.id)).map(|(i, _)| i).collect();
    let steps = |index: usize| -> f64 {
        origins
            .iter()
            .map(|&o| ((index % columns) as f64 - (o % columns) as f64).abs() + ((index / columns) as f64 - (o / columns) as f64).abs())
            .fold(f64::INFINITY, f64::min)
    };
    let fold = board_fold(board);
    let origin_f: Vec<f64> = origins.iter().map(|&o| o as f64).collect();
    let door_open = fold_door_open_for(board, &origin_f);
    let rooms: Vec<u8> = origins.iter().map(|&o| fold_room_of(board, o)).collect();
    let reachable = |index: usize| -> bool { fold.is_none() || door_open || rooms.contains(&fold_room_of(board, index)) };
    let mut halves: Vec<(&str, Vec<usize>)> = Vec::new();
    for (index, tile) in board.tiles.iter().enumerate() {
        if matched_tile_ids.contains(&tile.id) {
            continue;
        }
        match halves.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(index),
            None => halves.push((&tile.pair_key, vec![index])),
        }
    }
    let cursed = cursed_pair_key(board);
    let mut broken: Vec<String> = Vec::new();
    for suit in suits {
        let cap = nni(pairs_per_suit) + nni(bonus_pairs) + if carve.is_some() { CARVE_BURST_EXTRA_PAIRS } else { 0.0 };
        let mut pairs: Vec<(&str, f64, usize, u8)> = halves
            .iter()
            .filter(|(key, indexes)| {
                indexes.len() == 2
                    && Some(*key) != cursed
                    && indexes.iter().all(|&i| board.tiles[i].suit() == Some(suit.as_str()) && tile_can_break_in_chunk(&board.tiles[i]) && reachable(i))
            })
            .map(|(key, indexes)| {
                let near = indexes.iter().map(|&i| steps(i)).fold(f64::INFINITY, f64::min);
                let first = *indexes.iter().min().unwrap();
                let carved = match carve {
                    Some(dir) if indexes.iter().all(|&i| on_carved_side(i, &origins, columns, dir)) => 0,
                    _ => 1,
                };
                (*key, near, first, carved)
            })
            .collect();
        pairs.sort_by(|a, b| a.3.cmp(&b.3).then(a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal)).then(a.2.cmp(&b.2)));
        broken.extend(pairs.iter().take(cap as usize).map(|p| p.0.to_string()));
    }
    if origins.is_empty() || broken.is_empty() {
        return None;
    }
    Some(ChunkBreakResult {
        board: break_tiles(board, &broken, tier, |_| 0.0),
        tier,
        broken_tile_ids: broken_tile_ids(board, &broken),
        score: chunk_break_score(board.level, broken.len() as f64, tier, 1.0),
        claimed_findable_kind: None,
        dropped_pair_keys: Vec::new(),
        waves: 1.0,
        wave_pair_keys: vec![broken.clone()],
        broken_pair_keys: broken,
        relic_pop: None,
    })
}

fn pool_relic_live(run: &RunState, id: &str) -> bool {
    live(run).contains(&id)
}

/// `resolveChunkBreak`, with the kindling relics of rules 119 (the Fuse Cord and the Powder Keg, neither ready yet).
pub fn resolve_chunk_break(input: &ChunkBreakInput) -> ChunkBreakResult {
    let pair_count = input.board.rest.get("pairCount").and_then(Value::as_f64);
    let real_tier = get_chain_tier(input.chain, pair_count);
    let fuse = real_tier != "fever" && pool_relic_live(input.run, "fuse_cord") && fuse_cord_first_match(input.run);
    let keg = real_tier == "fever" && input.run.get("zoneReplaying") != Some(&Value::Bool(true)) && pool_relic_live(input.run, "powder_keg");
    if !fuse && !keg {
        return resolve_chunk_break_at(input, real_tier, 0.0);
    }
    // `fuse && input.spec`: only a reaction's burst is truthy (`null` and `undefined` are not).
    let spec_given = matches!(input.spec, PopSpec::Burst { .. });
    let extra = (if keg { POWDER_KEG_PAIRS } else { 0.0 }) + if fuse && spec_given { FUSE_CORD_REACTION_PAIRS } else { 0.0 };
    let kindled = resolve_chunk_break_at(input, if fuse { fuse_cord_tier(real_tier) } else { real_tier }, extra);
    let plain = resolve_chunk_break_at(input, real_tier, 0.0);
    let pairs = kindled.broken_pair_keys.len() as f64 - plain.broken_pair_keys.len() as f64;
    if pairs > 0.0 {
        ChunkBreakResult { relic_pop: Some((if fuse { "fuse_cord" } else { "powder_keg" }, pairs)), ..kindled }
    } else {
        kindled
    }
}

fn resolve_chunk_break_at(input: &ChunkBreakInput, tier: &'static str, relic_pairs: f64) -> ChunkBreakResult {
    let board = input.board;
    let run = input.run;
    let matched_tile_ids = input.matched_tile_ids;
    let perks = run_combo_heat_perks(run);
    let nothing = || ChunkBreakResult::nothing(board, tier);
    let carve = live_carve(run);
    match &input.spec {
        PopSpec::Nothing => return nothing(),
        PopSpec::Burst { suits, pairs_per_suit } => {
            return resolve_reaction_burst(board, tier, matched_tile_ids, suits, *pairs_per_suit, perks.break_pair_bonus + relic_pairs, carve)
                .unwrap_or_else(nothing);
        }
        PopSpec::NoRealm => {}
    }
    let waves_allowed = ripple_waves(tier);
    let diagonal = run.get("floorCurioId").and_then(Value::as_str) == Some("sticky_toffee") || break_walks_diagonals(tier);
    let mut by_pair_key: Vec<(&str, Vec<&Tile>)> = Vec::new();
    for tile in &board.tiles {
        match by_pair_key.iter_mut().find(|(k, _)| *k == tile.pair_key) {
            Some(entry) => entry.1.push(tile),
            None => by_pair_key.push((&tile.pair_key, vec![tile])),
        }
    }
    let pair_of = |key: &str| -> Vec<&Tile> { by_pair_key.iter().find(|(k, _)| *k == key).map(|(_, v)| v.clone()).unwrap_or_default() };
    let mut broken: Vec<String> = Vec::new();
    let mut wave_pair_keys: Vec<Vec<String>> = Vec::new();
    let mut region_tile_ids: Vec<String> = Vec::new();
    let mut claimed_findable_kind: Option<String> = None;

    let mut seeds: Vec<String> = matched_tile_ids.to_vec();
    let reach = break_clump_reach(tier) + perks.break_reach_bonus;
    let pair_cap = break_pair_cap(tier, board.str("floorArchetypeId")) + perks.break_pair_bonus + relic_pairs;
    let bridge_clumps = break_bridge_clumps(tier);
    let mut bridges_left = if bridge_clumps > 0.0 { 1 } else { 0 };
    let columns = safe_columns(board);
    let total = board.tiles.len();
    let fold = board_fold(board);
    let index_by_id = |id: &str| board.tiles.iter().rposition(|t| t.id == id);
    let seed_f: Vec<f64> = matched_tile_ids.iter().map(|id| index_by_id(id).map(|i| i as f64).unwrap_or(-1.0)).collect();
    let door_open = fold_door_open_for(board, &seed_f);
    let neighbours_of_index = |index: usize| -> Vec<usize> {
        let mut out = orthogonal_neighbours(index, columns, total, fold.as_ref(), door_open);
        if diagonal {
            out.extend(diagonal_neighbours(index, columns, total, fold.as_ref()));
        }
        out
    };
    let cursed = cursed_pair_key(board);
    let origins: Vec<usize> = matched_tile_ids.iter().filter_map(|id| index_by_id(id)).collect();
    let mut wave = 0.0;
    while wave < waves_allowed && !seeds.is_empty() {
        let seed_indexes: Vec<usize> = seeds
            .iter()
            .filter(|id| !matched_tile_ids.contains(id))
            .filter_map(|id| index_by_id(id))
            .filter(|&i| board.tiles[i].state == "hidden")
            .collect();
        let found = find_suit_region(
            board,
            &seeds,
            reach,
            &SuitRegionOptions {
                diagonal,
                exclude: matched_tile_ids,
                cross_doors: Some(door_open),
                carve: if wave == 0.0 { carve } else { None },
            },
        );
        let mut walked: Vec<usize> = Vec::new();
        for index in seed_indexes.into_iter().chain(found) {
            if !walked.contains(&index) {
                walked.push(index);
            }
        }
        let region: Vec<usize> = match carve {
            Some(dir) if wave == 0.0 => {
                let (on, off): (Vec<usize>, Vec<usize>) = walked.iter().partition(|&&i| on_carved_side(i, &origins, columns, dir));
                on.into_iter().chain(off).collect()
            }
            _ => walked,
        };
        let region_ids: Vec<&str> = region.iter().map(|&i| board.tiles[i].id.as_str()).collect();
        let mut taken: Vec<String> = Vec::new();
        for &index in &region {
            let tile = &board.tiles[index];
            if !region_tile_ids.contains(&tile.id) {
                region_tile_ids.push(tile.id.clone());
            }
            if (broken.len() + taken.len()) as f64 >= pair_cap {
                continue;
            }
            if broken.contains(&tile.pair_key) || taken.contains(&tile.pair_key) {
                continue;
            }
            if cursed.is_some_and(|c| !c.is_empty() && tile.pair_key == c) {
                continue;
            }
            let pair = pair_of(&tile.pair_key);
            if !pair.iter().all(|half| region_ids.contains(&half.id.as_str())) {
                continue;
            }
            let kind = findable_kind(tile).filter(|k| !k.is_empty());
            if (claimed_findable_kind.is_none() || kind == Some("meteor_shard"))
                && kind.is_some()
                && pair.len() == 2
                && pair.iter().all(|half| tile_is_plain_apart_from_findable(half) && findable_kind(half).is_some_and(|k| !k.is_empty()))
            {
                if kind == Some("score_glint") {
                    claimed_findable_kind = kind.map(str::to_string);
                }
                taken.push(tile.pair_key.clone());
                continue;
            }
            if !tile_can_break_in_chunk(tile) {
                continue;
            }
            if pair.len() != 2 || !pair.iter().all(|h| tile_can_break_in_chunk(h)) {
                continue;
            }
            taken.push(tile.pair_key.clone());
        }
        if taken.is_empty() {
            break;
        }
        wave_pair_keys.push(taken.clone());
        broken.extend(taken.iter().cloned());
        let taken_ids: Vec<String> = taken.iter().flat_map(|key| pair_of(key).into_iter().map(|h| h.id.clone())).collect();
        let mut bridged: Vec<String> = Vec::new();
        let mut bridged_suits: Vec<String> = Vec::new();
        if bridges_left > 0 {
            bridges_left -= 1;
            for id in &taken_ids {
                let Some(index) = index_by_id(id) else { continue };
                for cell in neighbours_of_index(index) {
                    let neighbour = &board.tiles[cell];
                    if neighbour.state != "hidden" || region_tile_ids.contains(&neighbour.id) {
                        continue;
                    }
                    if matched_tile_ids.contains(&neighbour.id) || broken.contains(&neighbour.pair_key) {
                        continue;
                    }
                    let Some(suit) = neighbour.suit().filter(|s| !s.is_empty()) else { continue };
                    if bridged.contains(&neighbour.id) {
                        continue;
                    }
                    if bridged_suits.len() as f64 >= bridge_clumps && !bridged_suits.iter().any(|s| s == suit) {
                        continue;
                    }
                    if !bridged_suits.iter().any(|s| s == suit) {
                        bridged_suits.push(suit.to_string());
                    }
                    bridged.push(neighbour.id.clone());
                }
            }
        }
        seeds = taken_ids.into_iter().chain(bridged).collect();
        wave += 1.0;
    }
    // The drop: a suit the leaving pairs leave unable to pop loses its last plain pair.
    let mut dropped: Vec<String> = Vec::new();
    let mut leaving: Vec<String> = broken.clone();
    for tile in &board.tiles {
        if matched_tile_ids.contains(&tile.id) && !leaving.contains(&tile.pair_key) {
            leaving.push(tile.pair_key.clone());
        }
    }
    let mut suits_left: Vec<&str> = Vec::new();
    for tile in &board.tiles {
        if leaving.contains(&tile.pair_key) {
            if let Some(suit) = tile.suit().filter(|s| !s.is_empty()) {
                if !suits_left.contains(&suit) {
                    suits_left.push(suit);
                }
            }
        }
    }
    for suit in suits_left {
        if suit_can_still_pop(board, suit, diagonal, &leaving) {
            continue;
        }
        let mut plain: Vec<String> = Vec::new();
        for (key, halves) in &by_pair_key {
            if leaving.iter().any(|l| l == key) || halves.len() != 2 {
                continue;
            }
            if halves[0].suit() != Some(suit) || !halves.iter().all(|h| h.state == "hidden" && tile_can_break_in_chunk(h)) {
                continue;
            }
            if cursed == Some(*key) {
                continue;
            }
            plain.push(key.to_string());
        }
        if plain.is_empty() || plain.len() > SEVERANCE_DROP_MAX_PAIRS {
            continue;
        }
        dropped.extend(plain.iter().cloned());
        broken.extend(plain);
    }
    if broken.is_empty() {
        return nothing();
    }
    let last_wave = (wave_pair_keys.len() as f64 - 1.0).max(0.0);
    let wave_of = |key: &str| -> f64 {
        let mut found = None;
        for (w, keys) in wave_pair_keys.iter().enumerate() {
            if keys.iter().any(|k| k == key) {
                found = Some(w as f64);
            }
        }
        found.unwrap_or(last_wave)
    };
    let waves = wave_pair_keys.len() as f64;
    ChunkBreakResult {
        board: break_tiles(board, &broken, tier, wave_of),
        tier,
        broken_tile_ids: broken_tile_ids(board, &broken),
        score: chunk_break_score(board.level, broken.len() as f64, tier, waves.max(1.0)),
        claimed_findable_kind,
        dropped_pair_keys: dropped,
        waves,
        wave_pair_keys,
        broken_pair_keys: broken,
        relic_pop: None,
    }
}
