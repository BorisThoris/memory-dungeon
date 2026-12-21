//! The JS semantics the save normalizer leans on: one number type (`f64`), strings measured in UTF-16 code units,
//! JS's own whitespace set, and `JSON.stringify`'s text (numbers printed as `Number#toString` prints them).

use serde_json::{Map, Number, Value};

/// `Number.MAX_SAFE_INTEGER`.
pub const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

/// `typeof value === 'number'` (every JSON number is finite), as an `f64`.
pub fn number(value: Option<&Value>) -> Option<f64> {
    match value {
        Some(Value::Number(n)) => n.as_f64(),
        _ => None,
    }
}

/// `typeof value === 'number' && Number.isFinite(value)`.
pub fn finite(value: Option<&Value>) -> Option<f64> {
    number(value).filter(|n| n.is_finite())
}

/// `Number.isInteger`.
pub fn is_integer(n: f64) -> bool {
    n.is_finite() && n.floor() == n
}

/// `Number.isSafeInteger`.
pub fn is_safe_integer(n: f64) -> bool {
    is_integer(n) && n.abs() <= MAX_SAFE_INTEGER
}

/// `Math.max(a, b)` for operands that are never NaN.
pub fn max(a: f64, b: f64) -> f64 {
    if a > b { a } else if b > a { b } else if a == 0.0 && b == 0.0 { if a.is_sign_positive() { a } else { b } } else { a }
}

/// `Math.min(a, b)` for operands that are never NaN.
pub fn min(a: f64, b: f64) -> f64 {
    if a < b { a } else if b < a { b } else if a == 0.0 && b == 0.0 { if a.is_sign_negative() { a } else { b } } else { a }
}

/// `Math.round`: half toward +inf, exact for every finite input (no `x + 0.5` rounding error).
pub fn round(x: f64) -> f64 {
    if !x.is_finite() || x.fract() == 0.0 {
        return x;
    }
    let floor = x.floor();
    if x - floor >= 0.5 { floor + 1.0 } else { floor }
}

/// `runNonNegativeInteger` (`run-number-guards.ts`).
pub fn run_non_negative_integer(value: Option<&Value>) -> f64 {
    match finite(value) {
        Some(n) => max(0.0, n.floor()),
        None => 0.0,
    }
}

/// `runNonNegativeIntegerOrFallback` (`run-number-guards.ts`): `fallback` may be NaN, as the TS passes it.
pub fn run_non_negative_integer_or(value: Option<&Value>, fallback: f64) -> f64 {
    match finite(value) {
        Some(n) => max(0.0, n.floor()),
        None => fallback,
    }
}

/// `runFiniteNumberOrFallback`.
pub fn run_finite_number_or(value: Option<&Value>, fallback: f64) -> f64 {
    finite(value).unwrap_or(fallback)
}

/// `value != null && typeof value === 'object' && !Array.isArray(value)` (`isRunRecord`).
pub fn record(value: Option<&Value>) -> Option<&Map<String, Value>> {
    match value {
        Some(Value::Object(map)) => Some(map),
        _ => None,
    }
}

/// `Array.isArray(value) ? value : []` (`runArray`).
pub fn array(value: Option<&Value>) -> &[Value] {
    match value {
        Some(Value::Array(items)) => items,
        _ => &[],
    }
}

/// A JS number as a JSON value: integral values below 2^53 as integers, so the text reads as `JSON.stringify`'s.
pub fn num(n: f64) -> Value {
    if is_integer(n) && n.abs() <= MAX_SAFE_INTEGER + 1.0 {
        Value::Number(Number::from(n as i64))
    } else {
        Number::from_f64(n).map(Value::Number).unwrap_or(Value::Null)
    }
}

/// `string.length`: UTF-16 code units.
pub fn utf16_len(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// `string.slice(start, end)` with `0 <= start`, counted in UTF-16 code units. A cut through a surrogate pair keeps
/// the pair out (a lone surrogate cannot live in a Rust string, nor in a JSON text serde_json reads).
pub fn utf16_slice(s: &str, start: usize, end: usize) -> String {
    let mut out = String::new();
    let mut at = 0;
    for c in s.chars() {
        let width = c.len_utf16();
        if at >= start && at + width <= end {
            out.push(c);
        }
        at += width;
        if at >= end {
            break;
        }
    }
    out
}

/// JS's `WhiteSpace` and `LineTerminator` code points: what `\s` matches and `trim()` removes.
pub fn is_js_whitespace(c: u32) -> bool {
    matches!(
        c,
        0x09 | 0x0A | 0x0B | 0x0C | 0x0D | 0x20 | 0xA0 | 0x1680 | 0x2000..=0x200A | 0x2028 | 0x2029 | 0x202F | 0x205F
            | 0x3000 | 0xFEFF
    )
}

/// `string.trim()`.
pub fn trim(s: &str) -> &str {
    s.trim_matches(|c: char| is_js_whitespace(c as u32))
}

/// `string.replace(/\s+/gu, ' ')`.
pub fn collapse_whitespace(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_run = false;
    for c in s.chars() {
        if is_js_whitespace(c as u32) {
            if !in_run {
                out.push(' ');
            }
            in_run = true;
        } else {
            out.push(c);
            in_run = false;
        }
    }
    out
}

/// `Number.prototype.toString()` (radix 10), as `JSON.stringify` prints a finite number.
pub fn number_to_string(n: f64) -> String {
    if n.is_nan() {
        return "NaN".into();
    }
    if n == 0.0 {
        return "0".into();
    }
    if n.is_infinite() {
        return if n > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    let sign = if n < 0.0 { "-" } else { "" };
    // Rust's `{:e}` prints the shortest digits that round-trip, as V8 does; only the layout differs.
    let sci = format!("{:e}", n.abs());
    let (mantissa, exponent) = sci.split_once('e').expect("{:e} has an exponent");
    let digits: String = mantissa.chars().filter(|c| *c != '.').collect();
    let k = digits.len() as i32;
    let point = exponent.parse::<i32>().expect("exponent") + 1; // JS's n: the decimal point sits after n digits
    let body = if k <= point && point <= 21 {
        format!("{digits}{}", "0".repeat((point - k) as usize))
    } else if 0 < point && point <= 21 {
        format!("{}.{}", &digits[..point as usize], &digits[point as usize..])
    } else if -6 < point && point <= 0 {
        format!("0.{}{digits}", "0".repeat((-point) as usize))
    } else {
        let e = point - 1;
        let e = if e < 0 { format!("-{}", -e) } else { format!("+{e}") };
        if k == 1 { format!("{digits}e{e}") } else { format!("{}.{}e{e}", &digits[..1], &digits[1..]) }
    };
    format!("{sign}{body}")
}

/// `JSON.stringify(value)`.
pub fn stringify(value: &Value) -> String {
    let mut out = String::new();
    write_value(value, None, 0, &mut out);
    out
}

/// `JSON.stringify(value, undefined, '\t')`, as `electron-store` writes its file.
pub fn stringify_tabs(value: &Value) -> String {
    let mut out = String::new();
    write_value(value, Some("\t"), 0, &mut out);
    out
}

fn write_value(value: &Value, indent: Option<&str>, depth: usize, out: &mut String) {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => match n.as_f64() {
            Some(f) if f.is_finite() => out.push_str(&number_to_string(f)),
            _ => out.push_str("null"),
        },
        Value::String(s) => out.push_str(&serde_json::to_string(s).expect("a string serializes")),
        Value::Array(items) => {
            if items.is_empty() {
                out.push_str("[]");
                return;
            }
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                newline(indent, depth + 1, out);
                write_value(item, indent, depth + 1, out);
            }
            newline(indent, depth, out);
            out.push(']');
        }
        Value::Object(map) => {
            if map.is_empty() {
                out.push_str("{}");
                return;
            }
            out.push('{');
            for (i, (key, item)) in map.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                newline(indent, depth + 1, out);
                out.push_str(&serde_json::to_string(key).expect("a key serializes"));
                out.push(':');
                if indent.is_some() {
                    out.push(' ');
                }
                write_value(item, indent, depth + 1, out);
            }
            newline(indent, depth, out);
            out.push('}');
        }
    }
}

fn newline(indent: Option<&str>, depth: usize, out: &mut String) {
    if let Some(unit) = indent {
        out.push('\n');
        for _ in 0..depth {
            out.push_str(unit);
        }
    }
}

/// Where two JSON values differ, keys compared **in order** and numbers as `f64` (JS has one number type).
/// `serde_json`'s own `==` on maps ignores order, which would let an insertion-order slip pass.
pub fn diff(path: &str, a: &Value, b: &Value, out: &mut Vec<String>) {
    if out.len() >= 8 {
        return;
    }
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            if x.as_f64() != y.as_f64() {
                out.push(format!("{path}: rust {x} ts {y}"));
            }
        }
        (Value::Object(x), Value::Object(y)) => {
            let xk: Vec<&String> = x.keys().collect();
            let yk: Vec<&String> = y.keys().collect();
            if xk != yk {
                out.push(format!("{path}: keys rust {xk:?} ts {yk:?}"));
                return;
            }
            for (key, value) in x {
                diff(&format!("{path}.{key}"), value, &y[key], out);
            }
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() {
                out.push(format!("{path}: length rust {} ts {}", x.len(), y.len()));
                return;
            }
            for (i, (p, q)) in x.iter().zip(y).enumerate() {
                diff(&format!("{path}[{i}]"), p, q, out);
            }
        }
        _ => {
            if a != b {
                out.push(format!("{path}: rust {a} ts {b}"));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_print_as_js_does() {
        for (n, s) in [
            (1.0, "1"), (0.55, "0.55"), (1e21, "1e+21"), (1.5e21, "1.5e+21"), (123456789012345680000.0, "123456789012345680000"),
            (1e-7, "1e-7"), (1.5e-7, "1.5e-7"), (0.000001, "0.000001"), (-2.5, "-2.5"), (-0.0, "0"), (0.1 + 0.2, "0.30000000000000004"),
            (5e-324, "5e-324"), (1.7976931348623157e308, "1.7976931348623157e+308"), (100.0, "100"),
        ] {
            assert_eq!(number_to_string(n), s, "{n}");
        }
    }

    #[test]
    fn round_is_half_up_and_exact() {
        assert_eq!(round(2.5), 3.0);
        assert_eq!(round(-2.5), -2.0);
        assert_eq!(round(0.49999999999999994), 0.0);
    }

    #[test]
    fn slices_count_utf16() {
        assert_eq!(utf16_len("a😀"), 3);
        assert_eq!(utf16_slice("ab😀c", 0, 3), "ab");
        assert_eq!(utf16_slice("ab😀c", 0, 4), "ab😀");
    }
}
