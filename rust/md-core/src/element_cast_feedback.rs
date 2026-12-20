//! `element-cast-feedback.ts`: the cast's receipt read off the board as it ended the turn (English text).

use serde_json::{json, Value};

use crate::element_alchemy_rules::element_name;
use crate::state::Tile;

/// `finishElementCast`: `cast` is an `ElementCastImpact` object.
pub fn finish_element_cast(cast: &Value, tiles: &[Tile]) -> Value {
    let mut contacts: Vec<Value> = Vec::new();
    for contact in cast.get("contacts").and_then(Value::as_array).cloned().unwrap_or_default() {
        let id = contact.get("tileId").and_then(Value::as_str).unwrap_or("");
        let cell = tiles.iter().position(|t| t.id == id);
        let tile = cell.map(|c| &tiles[c]);
        let frost = |t: &Tile| t.rest.get("frost").and_then(Value::as_f64).unwrap_or(0.0);
        let effect = if contact.get("effect").and_then(Value::as_str) == Some("current") {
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
        } else {
            "cleared"
        };
        let attempt = contact.get("attempt").and_then(Value::as_str);
        let landed = match attempt {
            Some("entangled") => tile.is_some_and(|t| t.truthy("vined")),
            Some("frozen") => tile.is_some_and(|t| frost(t) > 0.0),
            _ => tile.is_some_and(|t| t.has("fuse")),
        };
        let mut next = contact.clone();
        next["cell"] = json!(cell.map(|c| c as f64).unwrap_or(-1.0));
        next["effect"] = json!(effect);
        if attempt.is_some_and(|a| !a.is_empty()) && contact.get("outcome").and_then(Value::as_str) == Some("affected") && !landed {
            next["outcome"] = json!("blocked");
            next["reason"] = json!("Released by a reaction or board protection");
        }
        contacts.push(next);
    }
    let suit = cast.get("suit").and_then(Value::as_str).unwrap_or("");
    let outcome = |c: &Value| c.get("outcome").and_then(Value::as_str).map(str::to_string);
    let changed: Vec<&Value> = contacts.iter().filter(|c| outcome(c).as_deref() == Some("affected")).collect();
    let primary = match suit {
        "ember" => "ignited",
        "tide" => "current",
        "bone" => "frozen",
        _ => "entangled",
    };
    let count = changed.iter().filter(|c| c.get("effect").and_then(Value::as_str) == Some(primary)).count();
    let blocked: Vec<&Value> = contacts.iter().filter(|c| outcome(c).as_deref() == Some("blocked")).collect();
    let charged = contacts.iter().filter(|c| outcome(c).as_deref() == Some("charged")).count();
    let resisted = contacts.iter().filter(|c| outcome(c).as_deref() == Some("neutralized")).count();
    let verb = match suit {
        "ember" => "burning",
        "tide" => "moved",
        "bone" => "frozen",
        _ => "tied down",
    };
    let action = if count > 0 {
        format!("{count} {verb}")
    } else if !blocked.is_empty() {
        "cast blocked".into()
    } else if !changed.is_empty() {
        format!("{} affected", changed.len())
    } else if resisted > 0 {
        format!("{resisted} resisted")
    } else if charged > 0 {
        format!("{charged} charged")
    } else {
        "no targets".into()
    };
    let headline = format!("{}: {}", element_name(suit), action);
    let consequence = if count > 0 {
        match suit {
            "ember" => "Match burning cards for +2 gold; expired fuses cost 1 gold each",
            "tide" => "The current changes card positions",
            "bone" => "Frozen cards cannot turn until they thaw or a nearby match breaks the ice",
            _ => "Vines prevent turning; match nearby or burn them to release the cards",
        }
    } else {
        ""
    };
    let mut reasons: Vec<String> = Vec::new();
    for c in &blocked {
        let r = c.get("reason").and_then(Value::as_str).unwrap_or("Protected").to_string();
        if !reasons.contains(&r) {
            reasons.push(r);
        }
    }
    let parts = [
        headline.clone(),
        consequence.to_string(),
        if blocked.is_empty() { String::new() } else { format!("{} attempts blocked: {}", blocked.len(), reasons.join("; ")) },
        if resisted > 0 { format!("{resisted} counter-cards resisted") } else { String::new() },
        if charged > 0 { format!("{charged} cards charged") } else { String::new() },
        cast.get("detail").and_then(Value::as_str).unwrap_or("").to_string(),
    ];
    let detail = parts.into_iter().filter(|p| !p.is_empty()).collect::<Vec<_>>().join(" · ");
    let mut out = cast.clone();
    out["headline"] = json!(headline);
    out["contacts"] = json!(contacts);
    out["detail"] = json!(detail);
    out
}
