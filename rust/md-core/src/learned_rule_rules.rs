//! `learned-rule-rules.ts`: which element a learned rule prefers, and a dealer's draw under it.

use serde_json::Value;

use crate::rng::pick_rng_index;

/// `preferredSuitFor(rule, id)` (`learned-rule-rules.ts`).
pub fn learned_suit(rule: &Value, id: &str) -> Option<String> {
    if rule.get("id").and_then(Value::as_str) == Some(id) {
        rule.get("suit").and_then(Value::as_str).map(str::to_string)
    } else {
        None
    }
}

/// `preferredDrawIndex` (`learned-rule-rules.ts`).
pub fn preferred_draw_index(pool: &[String], rng: &mut impl FnMut() -> f64, is_preferred: Option<&dyn Fn(&str) -> bool>) -> usize {
    if let Some(prefer) = is_preferred {
        let preferred: Vec<usize> = pool.iter().enumerate().filter(|(_, k)| prefer(k)).map(|(i, _)| i).collect();
        if !preferred.is_empty() {
            return preferred[pick_rng_index(rng, preferred.len())];
        }
    }
    pick_rng_index(rng, pool.len())
}
