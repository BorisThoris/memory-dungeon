//! `run-share-key.ts`: the key that deals the same run on another machine, read out of whatever was pasted.
//! (`progress.rs` writes them.)

use md_core::relic_ban_rules::RELIC_BAN_ORDER;
use md_core::starting_kit_rules::{is_starting_kit, STARTING_KITS_FROM};

use crate::catalog::STARTING_KIT_ORDER;
use crate::js::is_safe_integer;

pub const VARIANTS: [&str; 5] = ["classic", "wild", "practice", "scholar", "pin_vow"];
const CAMPS: [&str; 4] = ["survive", "study", "score", "evolve"];

#[derive(Clone, Debug, PartialEq)]
pub struct ShareKey {
    /// One of `VARIANTS`.
    pub variant: &'static str,
    pub rules_version: f64,
    pub seed: f64,
    pub camp: Option<&'static str>,
    /// 0: none.
    pub depth: f64,
    pub bans: Vec<&'static str>,
    pub kit: Option<&'static str>,
}

/// Reads a key's text from left to right, letter case aside.
struct Reader<'a>(&'a str);

impl<'a> Reader<'a> {
    fn word(&mut self, word: &str) -> bool {
        let found = self.0.get(..word.len()).is_some_and(|head| head.eq_ignore_ascii_case(word));
        if found {
            self.0 = &self.0[word.len()..];
        }
        found
    }
    /// One or more of these characters.
    fn run(&mut self, of: impl Fn(char) -> bool) -> Option<&'a str> {
        let end = self.0.find(|c| !of(c)).unwrap_or(self.0.len());
        let (head, tail) = self.0.split_at(end);
        self.0 = tail;
        (!head.is_empty()).then_some(head)
    }
    fn digits(&mut self) -> Option<&'a str> {
        self.run(|c| c.is_ascii_digit())
    }
    /// An optional part: taken whole, or not at all.
    fn part<T>(&mut self, read: impl FnOnce(&mut Self) -> Option<T>) -> Option<T> {
        let mut ahead = Reader(self.0);
        let found = read(&mut ahead)?;
        self.0 = ahead.0;
        Some(found)
    }
}

/// The key's parts as written: variant, rules, bans, kit, seed, camp, depth.
type Parts<'a> = (&'a str, &'a str, Option<&'a str>, Option<&'a str>, &'a str, Option<&'static str>, Option<&'a str>);

fn read_parts(text: &str) -> Option<Parts<'_>> {
    let mut r = Reader(text);
    let colon = |r: &mut Reader| r.word(":").then_some(());
    r.word("md1:").then_some(())?;
    let variant = r.run(|c| c.is_ascii_alphabetic() || c == '_')?;
    colon(&mut r)?;
    let rules = r.digits()?;
    colon(&mut r)?;
    let bans = r.part(|r| r.word("b").then_some(()).and_then(|()| r.run(|c| c.is_ascii_hexdigit())).filter(|_| r.word(":")));
    let kit = r.part(|r| r.word("k").then_some(()).and_then(|()| r.digits()).filter(|_| r.word(":")));
    let seed = r.digits()?;
    let camp = r.part(|r| r.word(":").then_some(()).and_then(|()| CAMPS.into_iter().find(|camp| r.word(camp))));
    let depth = r.part(|r| r.word(":d").then_some(()).and_then(|()| r.digits()));
    Some((variant, rules, bans, kit, seed, camp, depth))
}

/// `decodeRelicBans`: None when it names a relic this build does not have.
fn decode_bans(hex: &str) -> Option<Vec<&'static str>> {
    let mut bans = Vec::new();
    for (index, digit) in hex.chars().enumerate() {
        let nibble = digit.to_digit(16)?;
        for bit in (0..4).filter(|bit| nibble & (1 << bit) != 0) {
            bans.push(*RELIC_BAN_ORDER.get(index * 4 + bit)?);
        }
    }
    Some(bans)
}

/// `parseRunShareKey`: the first key in the text; None when there is none, or it names a run this build cannot deal.
pub fn parse_share_key(input: &str) -> Option<ShareKey> {
    let (variant, rules, bans, kit, seed, camp, depth) = input.char_indices().find_map(|(at, _)| read_parts(&input[at..]))?;
    let variant = VARIANTS.into_iter().find(|v| variant.eq_ignore_ascii_case(v))?;
    let whole = |digits: &str| digits.parse::<f64>().ok().filter(|n| is_safe_integer(*n));
    let (rules_version, seed) = (whole(rules)?, whole(seed)?);
    let bans = bans.map_or(Some(Vec::new()), decode_bans)?;
    let kit = match kit {
        None => None,
        Some(_) if rules_version < STARTING_KITS_FROM => return None,
        Some(code) => Some(whole(code).and_then(|code| STARTING_KIT_ORDER.get(code as usize).copied()).filter(|id| is_starting_kit(id))?),
    };
    Some(ShareKey { variant, rules_version, seed, camp: camp.filter(|_| rules_version >= 64.0), depth: depth.and_then(whole).unwrap_or(0.0), bans, kit })
}
