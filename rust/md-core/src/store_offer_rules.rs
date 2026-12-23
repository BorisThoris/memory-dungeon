//! `storeOffer` (`run-store-rules.ts`): the rows a stop shows, for the rules the game ships (the buying of older rules'
//! shelves is in `run_store_rules.rs`). Names and words come from the generated `store_text_catalog.rs`.

use serde_json::{json, Map, Value};

use crate::run_store_rules::{listed_price, reroll_price, supply_row};
use crate::state::{nni_value, RunState};
use crate::store_text_catalog::{RANKED_BODIES, ROWS, TEXT_RULES};

const RELIC_SLOTS: usize = 4;

/// Why a row cannot be bought.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Blocked {
    Gold,
    Full,
    NoBank,
    Owned,
    Slots,
}

/// `StoreOfferRow`.
#[derive(Clone, Debug, PartialEq)]
pub struct StoreRow {
    pub id: String,
    pub title: String,
    pub body: String,
    pub kind: &'static str,
    pub price: f64,
    pub blocked: Option<Blocked>,
    pub gold_shortfall: f64,
    /// A life sold for the gold held.
    pub mercy: bool,
    pub rarity: Option<&'static str>,
    /// The held relic this one works with.
    pub works_with: Option<String>,
    pub set_aside: bool,
    pub returned: bool,
}

/// A relic's name.
pub fn relic_title(id: &str) -> &str {
    ROWS.iter().find(|(row, ..)| *row == id).map_or(if id == "misers_purse" { "Miser's Purse" } else { id }, |(_, title, ..)| title)
}

pub fn stop_reroll_price(run: &RunState) -> f64 {
    reroll_price(run)
}

pub fn store_offer(run: &RunState) -> Result<Vec<StoreRow>, String> {
    if run.run_rules_version != TEXT_RULES {
        return Err(format!("store.offer.rules_{}", crate::jsmath::num_to_string(run.run_rules_version)));
    }
    let gold = crate::common::run_gold(run);
    let stock = run.get("storeStock").and_then(Value::as_array);
    let named = |key: &str, id: &str| run.get(key).and_then(Value::as_str) == Some(id);
    let mut rows = Vec::new();
    for (id, title, body, kind) in ROWS {
        let stocked = stock.map_or(true, |stock| stock.iter().any(|s| s.as_str() == Some(id)));
        if !stocked || (*id == "miss" && crate::common::depth_has(run, "no_misses_sold")) {
            continue;
        }
        let held = run.has_relic(id);
        let relic = *kind == "relic";
        let mut body = body.to_string();
        let mut rarity = None;
        if let Some((_, bodies)) = RANKED_BODIES.iter().find(|(ranked, _)| ranked == id) {
            let rank = nni_value(run.get("stopOfferRanks").and_then(|r| r.get(*id))).clamp(1.0, 3.0);
            body = bodies[rank as usize - 1].to_string();
            rarity = Some(if rank >= 3.0 { "rare" } else if rank == 2.0 { "uncommon" } else { "common" });
        } else if relic {
            rarity = crate::stop_choice_rules::relic_rarity(id, run.run_rules_version);
        }
        let mut blocked = None;
        let (mut price, mut mercy) = (0.0, false);
        if relic {
            price = listed_price(run, id).ok_or_else(|| format!("store.offer.{id}"))?;
            if held {
                blocked = Some(Blocked::Owned);
            } else if run.relics.len() >= RELIC_SLOTS {
                blocked = Some(Blocked::Slots);
            }
        } else if let Some(supply) = supply_row(run, id) {
            price = supply.price;
            mercy = supply.mercy;
            if *id == "miss" {
                blocked = match supply.misses_left {
                    None => Some(Blocked::NoBank),
                    Some(left) if left >= supply.miss_cap => Some(Blocked::Full),
                    Some(_) => None,
                };
            }
        }
        if blocked.is_none() && gold < price {
            blocked = Some(Blocked::Gold);
        }
        let on_shelf = relic && !held;
        rows.push(StoreRow {
            id: id.to_string(),
            title: title.to_string(),
            body,
            kind,
            price,
            blocked,
            gold_shortfall: (price - gold).max(0.0),
            mercy,
            rarity: rarity.filter(|_| on_shelf),
            works_with: on_shelf.then(|| crate::stop_choice_rules::works_with_which(id, &run.relics)).flatten(),
            set_aside: on_shelf && named("stopSetAside", id),
            returned: on_shelf && named("stopReturned", id),
        });
    }
    Ok(rows)
}

impl StoreRow {
    /// The row as TypeScript writes it, for the parity check.
    pub fn to_json(&self) -> Value {
        let mut out = Map::new();
        out.insert("id".into(), json!(self.id));
        out.insert("title".into(), json!(self.title));
        out.insert("body".into(), json!(self.body));
        out.insert("price".into(), json!(self.price));
        let blocked = self.blocked.map(|b| match b {
            Blocked::Gold => "gold",
            Blocked::Full => "full",
            Blocked::NoBank => "no_bank",
            Blocked::Owned => "owned",
            Blocked::Slots => "slots",
        });
        out.insert("blocked".into(), json!(blocked));
        out.insert("kind".into(), json!(self.kind));
        out.insert("goldShortfall".into(), json!(self.gold_shortfall));
        for (key, value) in [("rarity", self.rarity.map(str::to_string)), ("worksWith", self.works_with.clone())] {
            if let Some(value) = value {
                out.insert(key.into(), json!(value));
            }
        }
        for (key, on) in [("mercy", self.mercy), ("setAside", self.set_aside), ("returned", self.returned)] {
            if on {
                out.insert(key.into(), json!(true));
            }
        }
        Value::Object(out)
    }
}
