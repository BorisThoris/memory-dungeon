//! `element-group-rules.ts`: every matched group casts its element on the cards around it. Fire ignites, Water
//! moves, Frost freezes and Grove binds; kin drink it, counters resist it. A Fold board is refused by the caller.

use serde_json::{json, Value};

use crate::common::orthogonal_neighbour_indices;
use crate::board_fold_rules::BoardFold;
use crate::element_alchemy_rules::{charge_kin, element_alchemy, element_lands, element_would_land, AlchemyLog};
use crate::i18n_en::js_num;
use crate::realm_hold_policy::reconcile_realm_holds_tracked;
use crate::realm_weather_rules::suit_realm;
use crate::state::{nni, Tile};
use crate::tile_identity::{is_singleton_utility_pair_key, is_wild_pair_key};

pub const ELEMENT_REACH: f64 = 2.0;
pub const ELEMENT_REACH_IN_OWN_REALM: f64 = 3.0;
pub const ELEMENT_HOLD_CAP: f64 = 2.0;
pub const ELEMENT_HOLD_CAP_GROUP: f64 = 6.0;
pub const ELEMENT_WASH_CAP: f64 = 6.0;
pub const ELEMENT_WASH_PER_TIER: f64 = 2.0;

/// `ELEMENT_CAST_KIND`.
pub fn element_cast_kind(suit: &str) -> &'static str {
    match suit {
        "ember" => "scorch",
        "tide" => "wash",
        "bone" => "freeze",
        _ => "entangle",
    }
}

pub struct CastPower {
    pub extra_reach: f64,
    pub targets: f64,
    pub blooming: bool,
}

/// `elementCastPower`.
pub fn element_cast_power(combo: f64, tier: f64, group_pairs: f64, multiplier: f64) -> CastPower {
    let combo = nni(combo);
    let tier = nni(tier);
    CastPower {
        extra_reach: (combo / 3.0).floor() + tier,
        targets: ELEMENT_HOLD_CAP_GROUP.min(
            ELEMENT_HOLD_CAP + (combo / 6.0).floor() + (tier / 2.0).floor() + (group_pairs - 1.0).max(0.0) + nni(multiplier).max(1.0).log2().floor(),
        ),
        blooming: combo >= 6.0 || tier >= 2.0,
    }
}

/// `elementWashCapacity`.
pub fn element_wash_capacity(power: &CastPower) -> f64 {
    ELEMENT_WASH_CAP + ELEMENT_WASH_PER_TIER * (power.extra_reach + power.targets - ELEMENT_HOLD_CAP)
}

fn is_real(tile: &Tile) -> bool {
    !is_singleton_utility_pair_key(&tile.pair_key) && !is_wild_pair_key(&tile.pair_key)
}

fn frost(tile: &Tile) -> f64 {
    tile.rest.get("frost").and_then(Value::as_f64).unwrap_or(0.0)
}

/// `cardsWithinReach`: face-down real cards within `reach` steps of any of `from`, nearest first.
pub fn cards_within_reach(tiles: &[Tile], columns: f64, from: &[usize], reach: f64, fold: Option<&BoardFold>) -> Vec<usize> {
    let mut seen: Vec<(usize, f64)> = Vec::new();
    let set = |seen: &mut Vec<(usize, f64)>, i: usize, step: f64| {
        if let Some(e) = seen.iter_mut().find(|(k, _)| *k == i) {
            e.1 = step;
        } else {
            seen.push((i, step));
        }
    };
    for &i in from {
        set(&mut seen, i, 0.0);
    }
    let mut frontier: Vec<usize> = from.to_vec();
    let mut step = 1.0;
    while step <= reach {
        let mut next = Vec::new();
        for &index in &frontier {
            for near in orthogonal_neighbour_indices(index, columns, tiles.len(), fold) {
                if seen.iter().any(|(k, _)| *k == near) {
                    continue;
                }
                seen.push((near, step));
                next.push(near);
            }
        }
        frontier = next;
        step += 1.0;
    }
    let mut out: Vec<(usize, f64)> =
        seen.into_iter().filter(|(i, s)| *s > 0.0 && tiles.get(*i).is_some_and(|t| t.state == "hidden" && is_real(t))).collect();
    out.sort_by(|a, b| a.1.partial_cmp(&b.1).unwrap().then(a.0.cmp(&b.0)));
    out.into_iter().map(|(i, _)| i).collect()
}

/// `elementalContactGroups`.
pub fn elemental_contact_groups(tiles: &[Tile], columns: f64, reached: &[usize], fold: Option<&BoardFold>) -> Vec<Vec<usize>> {
    let mut remaining: Vec<usize> = (0..tiles.len()).filter(|&i| tiles[i].state == "hidden" && is_real(&tiles[i])).collect();
    let mut groups = Vec::new();
    for &start in reached {
        let Some(pos) = remaining.iter().position(|&r| r == start) else { continue };
        remaining.remove(pos);
        let mut group = vec![start];
        let mut at = 0;
        while at < group.len() {
            for next in orthogonal_neighbour_indices(group[at], columns, tiles.len(), fold) {
                if let Some(p) = remaining.iter().position(|&r| r == next) {
                    if tiles[next].rest.get("suit") == tiles[start].rest.get("suit") {
                        remaining.remove(p);
                        group.push(next);
                    }
                }
            }
            at += 1;
        }
        groups.push(group);
    }
    groups
}

/// `wholeBlockTargets`: spend the budget on the nearest eligible blocks, always finishing the last one.
fn whole_block_targets(groups: &[Vec<usize>], budget: f64, eligible: impl Fn(usize) -> bool) -> Vec<usize> {
    let mut selected = Vec::new();
    for block in groups {
        if selected.len() as f64 >= budget {
            break;
        }
        selected.extend(block.iter().copied().filter(|&i| eligible(i)));
    }
    selected
}

/// `ElementCast`.
#[derive(Clone, Debug)]
pub struct ElementCast {
    pub kind: &'static str,
    pub suit: String,
    pub group_tile_ids: Vec<String>,
    pub touched_tile_ids: Vec<String>,
    pub summary: String,
    pub source_cells: Vec<usize>,
    /// `{ tileId, cell, suit, outcome, effect, group, attempt?, reason? }`.
    pub contacts: Vec<Value>,
    pub power: f64,
    pub multiplier: f64,
    pub group_pairs: f64,
}

/// An insertion-ordered map with JS `Map#set` semantics.
#[derive(Default)]
struct OrderedMap(Vec<(String, String)>);
impl OrderedMap {
    fn set(&mut self, k: &str, v: &str) {
        if let Some(e) = self.0.iter_mut().find(|(key, _)| key == k) {
            e.1 = v.to_string();
        } else {
            self.0.push((k.to_string(), v.to_string()));
        }
    }
    fn has(&self, k: &str) -> bool {
        self.0.iter().any(|(key, _)| key == k)
    }
    fn get(&self, k: &str) -> Option<&str> {
        self.0.iter().find(|(key, _)| key == k).map(|(_, v)| v.as_str())
    }
}

pub struct CastInput<'a> {
    pub columns: f64,
    /// The Fold's wall: a cast reaches through the doorway, never the wall.
    pub fold: Option<&'a BoardFold>,
    pub group_tile_ids: &'a [String],
    pub realm_id: Option<&'a str>,
    pub secondary_id: Option<&'a str>,
    pub pinned: &'a [String],
    pub anchored: &'a [String],
    pub tier: f64,
    pub combo: f64,
    pub quench_fire: bool,
    pub multiplier: f64,
}

/// `castElement` (mutates `tiles`). None when the group has no element.
pub fn cast_element(tiles: &mut Vec<Tile>, dirty: &mut [bool], alchemy: &mut AlchemyLog, input: CastInput) -> Option<ElementCast> {
    let CastInput { columns, fold, group_tile_ids, realm_id, secondary_id, pinned, anchored, tier, combo, quench_fire, multiplier } = input;
    let cols = columns.max(1.0);
    let pinned_has = |id: &str| pinned.iter().any(|p| p == id);
    let group: Vec<usize> = group_tile_ids.iter().filter_map(|id| tiles.iter().position(|t| t.id == *id)).collect();
    let suit = group.iter().map(|&i| &tiles[i]).find(|t| t.truthy("suit") && is_real(t))?.suit()?.to_string();
    let suit = suit.as_str();
    let kind = element_cast_kind(suit);
    let steps = nni(tier);
    let mut keys: Vec<&str> = Vec::new();
    for &i in &group {
        if !keys.contains(&tiles[i].pair_key.as_str()) {
            keys.push(&tiles[i].pair_key);
        }
    }
    let group_pairs = keys.len() as f64;
    let power = element_cast_power(combo, steps, group_pairs, multiplier);
    let own = Some(suit_realm(suit)) == realm_id || Some(suit_realm(suit)) == secondary_id;
    let reach = if own { ELEMENT_REACH_IN_OWN_REALM } else { ELEMENT_REACH } + power.extra_reach;
    let within = cards_within_reach(tiles, cols, &group, (tiles.len() as f64).min(reach), fold);
    let mut groups = elemental_contact_groups(tiles, cols, &within, fold);
    let reached: Vec<usize> = groups.iter().flatten().copied().collect();
    let before: Vec<Tile> = tiles.clone();
    for &index in &reached {
        if element_alchemy(&tiles[index], suit) == Some("neutralized") {
            element_lands(tiles, dirty, index, suit, alchemy);
        }
    }
    let mut outcomes: Vec<String> = Vec::new();
    let mut attempts = OrderedMap::default();
    let mut blocked = OrderedMap::default();
    let mut moved_ids: Vec<String> = Vec::new();
    for &index in &reached {
        let tile = &tiles[index];
        if !element_would_land(tile, suit) || kind == "wash" {
            continue;
        }
        let attempt = match kind {
            "scorch" => "ignited",
            "freeze" => "frozen",
            _ => "entangled",
        };
        let reason = if pinned_has(&tile.id) {
            Some("Pinned card")
        } else if kind == "scorch" && quench_fire {
            Some("Steam or Thaw quenched the fire")
        } else if kind == "freeze" && tile.truthy("vined") {
            Some("Already tied down")
        } else if kind != "scorch" && tile.truthy("rime") {
            Some("Protective rime")
        } else if kind == "entangle" && frost(tile) > 0.0 {
            Some("Ice protects this card")
        } else {
            None
        };
        if let Some(reason) = reason {
            let id = tile.id.clone();
            attempts.set(&id, attempt);
            blocked.set(&id, reason);
        }
    }
    let mut touched: Vec<String> = charge_kin(tiles, dirty, &reached, suit, alchemy);
    match kind {
        "scorch" => {
            let mut cleared = 0.0;
            for &index in &reached {
                let tile = tiles[index].clone();
                if !tile.has("vined") && !tile.has("frost") && !tile.has("snowed") && !tile.has("bloom") && !tile.truthy("rime") && !tile.truthy("seeded") {
                    continue;
                }
                if !element_lands(tiles, dirty, index, suit, alchemy) {
                    continue;
                }
                let mut next = tile.clone();
                for k in ["vined", "bloom", "frost", "snowed", "rime", "seeded"] {
                    next.rest.shift_remove(k);
                }
                tiles[index] = next;
                dirty[index] = true;
                touched.push(tile.id.clone());
                cleared += 1.0;
            }
            let mut ignited = 0.0;
            let targets = whole_block_targets(&groups, power.targets, |i| element_would_land(&tiles[i], suit) && !blocked.has(&tiles[i].id));
            for index in targets {
                let id = tiles[index].id.clone();
                attempts.set(&id, "ignited");
                if pinned_has(&id) || quench_fire {
                    blocked.set(&id, if quench_fire { "Steam or Thaw quenched the fire" } else { "Pinned card" });
                    continue;
                }
                let fuse = tiles[index].rest.get("fuse").and_then(Value::as_f64).unwrap_or(0.0).max(3.0);
                tiles[index].rest.insert("fuse".into(), json!(fuse));
                dirty[index] = true;
                touched.push(id);
                ignited += 1.0;
            }
            if cleared > 0.0 {
                outcomes.push(format!("{} scorched clear", js_num(cleared)));
            }
            if ignited > 0.0 {
                outcomes.push(format!("{} ignited · 3-turn fuse", js_num(ignited)));
            }
        }
        "wash" => {
            let mut nurtured = 0.0;
            let mut doused = 0.0;
            for &index in &reached {
                let tile = tiles[index].clone();
                let seeded1 = tile.rest.get("seeded").and_then(Value::as_f64) == Some(1.0);
                if !tile.has("fuse") && !seeded1 {
                    continue;
                }
                if !element_lands(tiles, dirty, index, suit, alchemy) {
                    continue;
                }
                let mut next = tiles[index].clone();
                next.rest.shift_remove("fuse");
                if seeded1 {
                    next.rest.insert("seeded".into(), json!(2));
                    nurtured += 1.0;
                }
                if tile.has("fuse") {
                    doused += 1.0;
                }
                tiles[index] = next;
                dirty[index] = true;
                touched.push(tile.id.clone());
            }
            if doused > 0.0 {
                outcomes.push(format!("{} fires doused", js_num(doused)));
            }
            if nurtured > 0.0 {
                outcomes.push(format!("{} seeds watered into 2-gold blooms", js_num(nurtured)));
            }
            let carried: Vec<usize> = reached
                .iter()
                .copied()
                .filter(|&i| {
                    let t = &tiles[i];
                    !anchored.iter().any(|a| *a == t.id) && !t.truthy("rime") && !t.truthy("vined") && !t.truthy("frost")
                })
                .collect();
            let movable =
                whole_block_targets(&groups, element_wash_capacity(&power), |i| carried.contains(&i) && element_would_land(&tiles[i], suit));
            if movable.len() >= 2 {
                for &index in &carried {
                    if !element_would_land(&tiles[index], suit) {
                        element_lands(tiles, dirty, index, suit, alchemy);
                    }
                }
                let moved: Vec<Tile> = movable.iter().map(|&i| tiles[i].clone()).collect();
                let n = moved.len();
                for (at, &index) in movable.iter().enumerate() {
                    tiles[index] = moved[(at + n - 1) % n].clone();
                    dirty[index] = true;
                }
                for tile in &moved {
                    moved_ids.push(tile.id.clone());
                    if !touched.contains(&tile.id) {
                        touched.push(tile.id.clone());
                    }
                }
                outcomes.push(format!("{} carried by the current", n));
            }
        }
        "freeze" => {
            let targets = whole_block_targets(&groups, power.targets, |i| element_would_land(&tiles[i], suit) && !blocked.has(&tiles[i].id));
            for index in targets {
                let id = tiles[index].id.clone();
                attempts.set(&id, "frozen");
                let rime = tiles[index].truthy("rime");
                if pinned_has(&id) || rime {
                    blocked.set(&id, if rime { "Protective rime" } else { "Pinned card" });
                    continue;
                }
                let f = frost(&tiles[index]).max(1.0 + (power.targets / 3.0).floor());
                tiles[index].rest.insert("frost".into(), json!(f));
                dirty[index] = true;
                touched.push(id);
            }
        }
        _ => {
            let targets = whole_block_targets(&groups, power.targets, |i| element_would_land(&tiles[i], suit) && !blocked.has(&tiles[i].id));
            for index in targets {
                let id = tiles[index].id.clone();
                attempts.set(&id, "entangled");
                if pinned_has(&id) || tiles[index].truthy("rime") || frost(&tiles[index]) > 0.0 {
                    blocked.set(&id, if pinned_has(&id) { "Pinned card" } else { "Ice protects this card" });
                    continue;
                }
                tiles[index].rest.insert("vined".into(), json!(true));
                if power.blooming {
                    tiles[index].rest.insert("bloom".into(), json!(true));
                }
                dirty[index] = true;
                touched.push(id);
            }
        }
    }
    if kind == "freeze" || kind == "entangle" {
        let mut protected: Vec<String> = pinned.to_vec();
        for t in tiles.iter() {
            if t.truthy("rime") && !protected.contains(&t.id) {
                protected.push(t.id.clone());
            }
        }
        let policy = reconcile_realm_holds_tracked(tiles, dirty, columns, Some(&before), &protected);
        let hold = if kind == "freeze" { "frozen" } else { "entangled" };
        for id in &policy.added {
            touched.push(id.clone());
            attempts.set(id, hold);
        }
        let entries: Vec<(String, String)> = attempts.0.clone();
        for (id, attempt) in &entries {
            let index = tiles.iter().position(|t| t.id == *id).unwrap();
            let landed = if attempt == "frozen" { frost(&tiles[index]) > 0.0 } else { tiles[index].truthy("vined") };
            if !landed && !blocked.has(id) {
                blocked.set(id, "A hold needs two complete pairs and must leave a free pair");
            }
            if !blocked.has(id) {
                if attempt == "frozen" {
                    tiles[index].rest.shift_remove("seeded");
                    tiles[index].rest.shift_remove("fuse");
                } else {
                    let seeded = tiles[index].rest.get("seeded").and_then(Value::as_f64).unwrap_or(0.0).max(if power.blooming { 2.0 } else { 1.0 });
                    tiles[index].rest.insert("seeded".into(), json!(seeded));
                }
                dirty[index] = true;
            }
        }
        let held = attempts.0.iter().filter(|(id, _)| !blocked.has(id)).count();
        outcomes.push(if held > 0 {
            format!("{} {}", held, if kind == "freeze" { "frozen" } else { "tied down" })
        } else {
            format!("{} hold attempts blocked", attempts.0.len())
        });
    }
    let charged = reached.iter().filter(|&&i| alchemy.empowered.contains(&before[i].id)).count();
    let resisted = reached.iter().filter(|&&i| alchemy.neutralized.contains(&before[i].id)).count();
    if charged > 0 {
        outcomes.push(format!("{charged} cards charged"));
    }
    if resisted > 0 {
        outcomes.push(format!("{resisted} counter-cards resisted"));
    }
    let mut unique_touched: Vec<String> = Vec::new();
    for id in &touched {
        if !unique_touched.contains(id) {
            unique_touched.push(id.clone());
        }
    }
    if outcomes.is_empty() {
        outcomes.push(if !touched.is_empty() { format!("{} cards affected", unique_touched.len()) } else { "No vulnerable cards in reach".into() });
    }
    for (id, _) in &attempts.0 {
        if let Some(cell) = before.iter().position(|t| t.id == *id) {
            if !reached.contains(&cell) {
                groups.push(vec![cell]);
            }
        }
    }
    let mut contacts: Vec<Value> = Vec::new();
    for (group_index, indices) in groups.iter().enumerate() {
        for &original_cell in indices {
            let original = &before[original_cell];
            let id = original.id.as_str();
            let cell = tiles.iter().position(|t| t.id == id);
            let outcome = if blocked.has(id) {
                Some("blocked")
            } else if attempts.has(id) && touched.iter().any(|t| t == id) {
                Some("affected")
            } else if alchemy.neutralized.iter().any(|t| t == id) {
                Some("neutralized")
            } else if alchemy.empowered.iter().any(|t| t == id) {
                Some("charged")
            } else if touched.iter().any(|t| t == id) {
                Some("affected")
            } else {
                None
            };
            let tile = cell.map(|c| &tiles[c]);
            let effect = if moved_ids.iter().any(|m| m == id) {
                "current"
            } else if tile.is_some_and(|t| t.truthy("vined")) {
                "entangled"
            } else if tile.is_some_and(|t| frost(t) > 0.0) {
                "frozen"
            } else if tile.is_some_and(|t| t.has("fuse")) {
                "ignited"
            } else if tile.is_some_and(|t| t.truthy("rime")) {
                "rimed"
            } else if tile.is_some_and(|t| t.truthy("seeded")) {
                "seeded"
            } else if kind == "wash" {
                "current"
            } else {
                "cleared"
            };
            let (Some(outcome), Some(osuit)) = (outcome, original.rest.get("suit").filter(|v| crate::state::js_truthy(v))) else { continue };
            let mut contact = json!({
                "tileId": id, "cell": cell.map(|c| c as f64).unwrap_or(-1.0), "suit": osuit, "outcome": outcome,
                "effect": effect, "group": group_index
            });
            if let Some(a) = attempts.get(id) {
                contact["attempt"] = json!(a);
            }
            if let Some(r) = blocked.get(id) {
                contact["reason"] = json!(r);
            }
            contacts.push(contact);
        }
    }
    let touched_out: Vec<String> = unique_touched.into_iter().filter(|id| kind == "scorch" || !blocked.has(id)).collect();
    Some(ElementCast {
        kind,
        suit: suit.to_string(),
        group_tile_ids: group.iter().map(|&i| tiles[i].id.clone()).collect(),
        touched_tile_ids: touched_out,
        summary: outcomes.join(" · "),
        source_cells: group,
        contacts,
        power: power.targets,
        multiplier,
        group_pairs,
    })
}
