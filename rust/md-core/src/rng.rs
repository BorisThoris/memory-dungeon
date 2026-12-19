//! `rng.ts`, bit for bit: Mulberry32, the FNV-1a string hash over UTF-16 code units, and the seeded shuffle.

/// `hashStringToSeed`: FNV-1a over `charCodeAt` (UTF-16 code units, not bytes).
pub fn hash_string_to_seed(s: &str) -> u32 {
    let mut h: u32 = 2_166_136_261;
    for unit in s.encode_utf16() {
        h ^= unit as u32;
        h = h.wrapping_mul(16_777_619);
    }
    h
}

/// `createMulberry32`: each call returns a value in [0, 1).
#[derive(Clone, Debug)]
pub struct Mulberry32 {
    t: u32,
}

impl Mulberry32 {
    pub fn new(seed: u32) -> Self {
        Self { t: seed }
    }

    pub fn next_f64(&mut self) -> f64 {
        self.t = self.t.wrapping_add(0x6d2b_79f5);
        let mut x = self.t;
        x = (x ^ (x >> 15)).wrapping_mul(x | 1);
        x ^= x.wrapping_add((x ^ (x >> 7)).wrapping_mul(x | 61));
        (x ^ (x >> 14)) as f64 / 4_294_967_296.0
    }
}

/// `normalizeRngRoll`: clamp to [0, 1 - EPSILON]; a non-finite roll reads as 0.
pub fn normalize_rng_roll(value: f64) -> f64 {
    if value.is_finite() {
        (1.0 - f64::EPSILON).min(value.max(0.0))
    } else {
        0.0
    }
}

/// `pickRngIndex`: always draws, even for length 0 (the TS calls `rng()` only when length > 0: kept exact).
pub fn pick_rng_index(rng: &mut impl FnMut() -> f64, length: usize) -> usize {
    if length > 0 {
        (normalize_rng_roll(rng()) * length as f64).floor() as usize
    } else {
        0
    }
}

/// `shuffleWithRng`: Fisher-Yates from the end.
pub fn shuffle_with_rng<T: Clone>(rng: &mut impl FnMut() -> f64, items: &[T]) -> Vec<T> {
    let mut next = items.to_vec();
    let mut i = next.len();
    while i > 1 {
        i -= 1;
        let j = pick_rng_index(rng, i + 1);
        next.swap(i, j);
    }
    next
}

pub fn derive_level_tile_rng_seed(run_seed: u32, level: u32, rules_version: u32) -> u32 {
    hash_string_to_seed(&format!("tiles:{rules_version}:{run_seed}:{level}"))
}

pub fn derive_shuffle_rng_seed(run_seed: u32, level: u32, shuffle_nonce: u32, rules_version: u32) -> u32 {
    hash_string_to_seed(&format!("shuffle:{rules_version}:{run_seed}:{level}:{shuffle_nonce}"))
}

/// A Mulberry32 stream as the `() => number` closure the TS passes around.
pub fn mulberry(seed: u32) -> impl FnMut() -> f64 {
    let mut m = Mulberry32::new(seed);
    move || m.next_f64()
}

#[cfg(test)]
mod tests {
    use super::*;

    // Values from Node: `createMulberry32(hashStringToSeed('tiles:127:7:1'))` and friends.
    #[test]
    fn hash_matches_node() {
        assert_eq!(hash_string_to_seed(""), 2_166_136_261);
        assert_eq!(hash_string_to_seed("a"), 0xe40c292c);
        // A code point outside the BMP hashes as two UTF-16 units, as charCodeAt does.
        assert_eq!(hash_string_to_seed("😀"), {
            let mut h: u32 = 2_166_136_261;
            for unit in [0xd83du32, 0xde00] {
                h ^= unit;
                h = h.wrapping_mul(16_777_619);
            }
            h
        });
    }

    #[test]
    fn mulberry_first_values() {
        let mut m = Mulberry32::new(1);
        // Node: createMulberry32(1)() three times.
        let got: Vec<f64> = (0..3).map(|_| m.next_f64()).collect();
        assert_eq!(got, vec![0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    }
}
