//! JS number operations whose results Rust's std does not promise to match bit for bit (`README.md`, "JS numbers").
//! Every transcendental the ported rules use goes through here and is tested against values printed by Node.

/// `Math.round`: half toward +inf.
pub fn round(x: f64) -> f64 {
    if !x.is_finite() {
        return x;
    }
    // V8: floor(x + 0.5), except that values already integral (and huge ones) come back unchanged.
    if x.fract() == 0.0 {
        return x;
    }
    (x + 0.5).floor()
}

/// `a ** b` (`Math.pow`). V8 calls the platform `pow`; for the inputs the rules use it agrees with Rust's `powf`
/// (checked against Node in the tests below). A new caller adds its inputs to the test.
pub fn pow(a: f64, b: f64) -> f64 {
    a.powf(b)
}

/// `Math.log2`.
pub fn log2(x: f64) -> f64 {
    x.log2()
}

/// `String(n)` for the numbers that go into seed strings: integers print without a fraction, as JS does.
pub fn num_to_string(n: f64) -> String {
    if n.is_finite() && n.fract() == 0.0 && n.abs() < 1e21 {
        format!("{}", n as i64)
    } else if n.is_nan() {
        "NaN".into()
    } else if n.is_infinite() {
        if n > 0.0 { "Infinity".into() } else { "-Infinity".into() }
    } else {
        // Shortest round-trip, as JS prints it for ordinary fractions.
        format!("{n}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_is_half_up() {
        assert_eq!(round(2.5), 3.0);
        assert_eq!(round(-2.5), -2.0);
        assert_eq!(round(-0.4), -0.0);
        assert_eq!(round(7.0 + 2.4 * 2.0_f64.sqrt()), 10.0);
    }

    /// `pairsForFloor`'s late curve: `2 ** ((floor - 60) / 30)`, values from Node 22.
    #[test]
    fn pow_matches_node_on_the_pair_curve() {
        let node: &[(f64, f64)] = &[
            (61.0, 1.023373891996775), (78.0, 1.515716566510398), (95.0, 2.244924096618746),
            (112.0, 3.324951584571151), (129.0, 4.924577653379664), (146.0, 7.293779908465734),
            (163.0, 10.802799569345519), (180.0, 16.0), (197.0, 23.697560836585023),
            (214.0, 35.09839935022804), (231.0, 51.98415336679908), (248.0, 76.99360230925546),
            (265.0, 114.03503592196341), (282.0, 168.89701257893051), (299.0, 250.15295191916698),
            (316.0, 370.50092478473675), (333.0, 548.748012818582), (350.0, 812.7493386077178),
            (367.0, 1203.7610560344147), (384.0, 1782.8875536304631),
        ];
        for &(floor, want) in node {
            assert_eq!(pow(2.0, (floor - 60.0) / 30.0), want, "floor {floor}");
        }
        // Node: the sum of Math.round(24 * 2 ** ((f - 60) / 30)) for f in 61..=4000.
        let sum: f64 = (61..=4000).map(|f| round(24.0 * pow(2.0, (f as f64 - 60.0) / 30.0))).sum();
        assert_eq!(sum, 3.604020941277395e42);
    }
}
