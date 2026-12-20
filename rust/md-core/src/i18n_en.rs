//! English text as `tr` and `plural` (`i18n.ts`) build it with no catalog loaded: the rules write some
//! player-facing strings into the run state (a cast's summary), and parity compares them byte for byte.

/// A number as JS's `String(n)` prints it (integers without a fraction).
pub fn js_num(x: f64) -> String {
    if x.fract() == 0.0 && x.abs() < 1e21 {
        format!("{}", x as i64)
    } else {
        format!("{x}")
    }
}

/// `plural(count, { one, other })` in English: `one` for exactly 1, `{0}` filled with the count.
pub fn plural(count: f64, one: &str, other: &str) -> String {
    let form = if count == 1.0 { one } else { other };
    form.replace("{0}", &js_num(count))
}
