//! `dread-composition-rules.ts` (with `dread-rules.ts`'s `dreadAt`): what the Dread buys on a floor.

use crate::jsmath;
use crate::state::nni;

pub const DREAD_COMPOSITION_FROM: f64 = 87.0;
pub const DREAD_PER_FLOOR: f64 = 3.0;
pub const DREAD_RAGING_MULTIPLIER: f64 = 1.15;
pub const DREAD_WILD_MULTIPLIER: f64 = 1.05;
pub const DREAD_BUYS_FROM: f64 = 160.0;
pub const DREAD_POINTS_PER_DOUBLING: f64 = 6.0;
pub const DREAD_EXTRA_CAP: f64 = 2.0;
pub const DREAD_TOO_CHEAP_SHARE: f64 = 1.0 / 8.0;
/// sleeper, mask, wanderer: the table, dearest first.
const FOR_SALE: [(&str, f64); 3] = [("sleeper", 9.0), ("mask", 6.0), ("wanderer", 4.0)];

/// `dreadAt(floor, raging, wild)`.
pub fn dread_at(floor: f64, raging: f64, wild: f64) -> f64 {
    DREAD_PER_FLOOR * nni(floor).max(1.0) * jsmath::pow(DREAD_RAGING_MULTIPLIER, nni(raging)) * jsmath::pow(DREAD_WILD_MULTIPLIER, nni(wild))
}

/// `dreadBudget(dread)`. V8's `**` is fdlibm's pow, which is not glibc's: the two may differ by an ulp. The budget
/// only reads the Dread against 160 and its doublings, so a Dread within a hair of one of those is refused.
pub fn dread_budget(dread: f64) -> Result<f64, String> {
    let ratio = dread / DREAD_BUYS_FROM;
    let near = |x: f64| x > 0.0 && (ratio / x - 1.0).abs() < 1e-9;
    let mut power = 1.0;
    while power <= ratio * 2.0 + 1.0 {
        if near(power) {
            return crate::unsupported("jsmath.dread_at_boundary");
        }
        power *= 2.0;
    }
    if dread < DREAD_BUYS_FROM {
        return Ok(0.0);
    }
    Ok(DREAD_POINTS_PER_DOUBLING * (1.0 + jsmath::log2(ratio).floor()))
}

/// `dreadPurchase(dread, dealt)`: (sleeper, mask, wanderer) bought.
pub fn dread_purchase(dread: f64, dealt: (f64, f64, f64)) -> Result<(f64, f64, f64), String> {
    let total = dread_budget(dread)?;
    let mut budget = total;
    let count = |family: &str| match family {
        "sleeper" => dealt.0,
        "mask" => dealt.1,
        _ => dealt.2,
    };
    let open: Vec<(&str, f64)> = FOR_SALE.iter().copied().filter(|(f, price)| count(f) > 0.0 && *price >= total * DREAD_TOO_CHEAP_SHARE).collect();
    let mut bought = [0.0_f64; 3];
    let slot = |family: &str| match family {
        "sleeper" => 0,
        "mask" => 1,
        _ => 2,
    };
    let mut spent = true;
    while spent {
        spent = false;
        for (family, price) in &open {
            let i = slot(family);
            if bought[i] < DREAD_EXTRA_CAP && budget >= *price {
                bought[i] += 1.0;
                budget -= price;
                spent = true;
            }
        }
    }
    Ok((bought[0], bought[1], bought[2]))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `1.15 ** n` and `1.05 ** n` from Node: V8 and Rust's `powf` disagree by an ulp on some n (11 of 122 here), which
    /// is why `dread_budget` refuses a Dread on a boundary instead of trusting the last bit.
    #[test]
    fn budget_is_stable_away_from_boundaries() {
        assert_eq!(dread_budget(100.0), Ok(0.0));
        assert_eq!(dread_budget(200.0), Ok(6.0));
        assert_eq!(dread_budget(330.0), Ok(12.0));
        assert!(dread_budget(320.0).is_err());
    }
}
