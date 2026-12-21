//! `relic-ban-rules.ts`: the ban list a run starts with (rules 113), held to the rules.

use crate::stop_choice_rules::{relic_rarity, shelf_catalog};

const RELIC_BANS_FROM: f64 = 113.0;
const RELIC_BAN_LIMIT: usize = 10;
const RELIC_BAN_POOL_SHARE: usize = 3;
const OWN_RARITY_FLOOR: usize = 1;
/// `STOP_SHELF_RELICS`: the places on a stop's shelf.
const STOP_SHELF_RELICS: usize = 3;
const RARITIES: [&str; 3] = ["common", "uncommon", "rare"];

/// `RELIC_BAN_ORDER`.
pub const RELIC_BAN_ORDER: [&str; 52] = [
    "deep_pockets", "gilded_chain", "long_look", "tallow_candle",
    "cinder_heart", "tide_heart", "moss_heart", "bone_heart", "minted_halo", "frenzy_dial", "glass_crown", "interest_coin",
    "second_wind", "gamblers_purse",
    "heavy_mallet", "lead_apron", "conduit_lens", "conduit_coil", "stasis_anchor", "stasis_seal", "echo_bell", "echo_drum",
    "chalk_mark", "whisper_coin", "spyglass", "cartographers_pin", "cornerstone", "keystone",
    "hot_streak", "blood_price", "mend_thread", "clean_sweep",
    "compass_needle", "scouts_cord", "plumb_line", "masons_square", "lodestone",
    "bellows", "fuse_cord", "powder_keg",
    "jewelers_loupe", "gravediggers_spade", "almanac",
    "kinship_knot", "pendulum", "surveyors_chain",
    "scythe", "sickle", "gleaners_basket",
    "flint", "anvil", "quench_tongs",
];

fn ban_order(id: &str) -> usize {
    RELIC_BAN_ORDER.iter().position(|r| *r == id).unwrap_or(RELIC_BAN_ORDER.len())
}

/// `bannableRelics`: the stop's pool on a streak, in ban order.
fn bannable(rules: f64) -> Result<Vec<&'static str>, String> {
    let catalog = shelf_catalog(rules).ok_or_else(|| format!("bans.rules_{}", crate::jsmath::num_to_string(rules)))?;
    let mut ids: Vec<&'static str> = catalog.on.iter().copied().filter(|id| RELIC_BAN_ORDER.contains(id)).collect();
    ids.sort_by_key(|id| ban_order(id));
    Ok(ids)
}

/// `relicBanBuckets`: per rarity, the relics of it left to draw (`own`) and those plus the ranked relics of another rarity
/// that may be drawn at it (`drawable`).
fn buckets(bans: &[&str], rules: f64) -> Result<Vec<(usize, usize)>, String> {
    let catalog = shelf_catalog(rules).ok_or("bans.rules")?;
    let pool: Vec<&str> = catalog.off.iter().copied().filter(|id| !bans.contains(id)).collect();
    let ranked: &[&str] = if crate::rarity_rank_rules::rarity_ranks(rules) { crate::stop_shelf_catalog::RANKED_RELIC_IDS } else { &[] };
    let rarity = |id: &str| relic_rarity(id, rules).unwrap_or("common");
    Ok(RARITIES
        .iter()
        .map(|r| {
            let own = pool.iter().filter(|id| rarity(id) == *r).count();
            let others = pool.iter().filter(|id| ranked.contains(id) && rarity(id) != *r).count();
            (own + others, own)
        })
        .collect())
}

/// `relicBanRefusal` is None: the ban may join the list.
fn ban_allowed(bans: &[&str], id: &str, rules: f64, bannable: &[&str]) -> Result<bool, String> {
    if rules < RELIC_BANS_FROM || !bannable.contains(&id) {
        return Ok(false);
    }
    if bans.contains(&id) {
        return Ok(true);
    }
    let cap = RELIC_BAN_LIMIT.min(bannable.len() / RELIC_BAN_POOL_SHARE);
    if bans.len() >= cap {
        return Ok(false);
    }
    let whole = buckets(&[], rules)?;
    let mut with: Vec<&str> = bans.to_vec();
    with.push(id);
    let after = buckets(&with, rules)?;
    Ok(whole.iter().zip(after.iter()).all(|(w, a)| a.0 >= STOP_SHELF_RELICS.min(w.0) && a.1 >= OWN_RARITY_FLOOR.min(w.1)))
}

/// `legalRelicBans`: the asked list kept as far as the rules allow, in ban order.
pub fn legal_relic_bans(requested: &[String], rules: f64) -> Result<Vec<String>, String> {
    if requested.is_empty() || rules < RELIC_BANS_FROM {
        return Ok(Vec::new());
    }
    let bannable = bannable(rules)?;
    let mut kept: Vec<&str> = Vec::new();
    for id in requested {
        if !kept.contains(&id.as_str()) && ban_allowed(&kept, id, rules, &bannable)? {
            kept.push(id);
        }
    }
    kept.sort_by_key(|id| ban_order(id));
    Ok(kept.into_iter().map(String::from).collect())
}
