//! `tile-identity.ts`: the wild joker's key, and which keys are cards with no partner.

pub const WILD_PAIR_KEY: &str = "__wild__";

/// `isSingletonUtilityPairKey`: `SINGLETON_UTILITY_PAIR_KEYS` holds only the wild joker.
pub fn is_singleton_utility_pair_key(pair_key: &str) -> bool {
    pair_key == WILD_PAIR_KEY
}

/// `isWildPairKey`.
pub fn is_wild_pair_key(pair_key: &str) -> bool {
    pair_key == WILD_PAIR_KEY
}
