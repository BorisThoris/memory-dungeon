//! `i18n.ts` for the UI: a string's English is its key in the catalog (`src/locales/*.json`), `{0}` marks a value, and a
//! plural has one entry per category under `<other form>#<category>`.
//!
//! The rules (md-core) speak English with their values already in it. `Tr::say` finds the catalog's pattern such a
//! sentence was made from and says it again in the language, values and all.

use std::cell::RefCell;
use std::collections::HashMap;

/// The languages with a catalog, by their file name and their own name.
pub const LANGUAGES: [(&str, &str); 7] =
    [("en", "English"), ("de", "Deutsch"), ("es", "Español"), ("fr", "Français"), ("pt-BR", "Português"), ("ru", "Русский"), ("zh-Hans", "简体中文")];

#[derive(Default)]
pub struct Tr {
    pub language: String,
    catalog: HashMap<String, String>,
    patterns: Vec<Pattern>,
    said: RefCell<HashMap<String, String>>,
}

/// An English text with places for values, cut at them, and the key it is translated under.
struct Pattern {
    /// The text between the values: one more than there are values.
    literal: Vec<String>,
    /// Which value each place takes.
    places: Vec<usize>,
    /// The key; for a plural, the other form, whose category is picked by the count.
    key: String,
    plural: bool,
}

/// Fewer letters than this around the values and a pattern would fit sentences it did not make.
const PATTERN_LETTERS: usize = 4;

/// What a plural's English may be for one of it. The catalog keeps only the form for many, so each word that could be
/// a plural is tried without its ending: "{0} held cards let go" gives "{0} held card let go".
fn singulars(other: &str) -> Vec<String> {
    let words: Vec<&str> = other.split(' ').collect();
    let one = |word: &str| {
        let long = ["sses", "ches", "shes", "xes"].iter().any(|end| word.ends_with(end));
        word.strip_suffix(if long { "es" } else { "s" }).filter(|w| w.len() > 2).map(str::to_string)
    };
    let swapped = |i: usize, word: String| words.iter().enumerate().map(|(j, w)| if i == j { word.as_str() } else { w }).collect::<Vec<_>>().join(" ");
    words.iter().enumerate().filter_map(|(i, word)| Some(swapped(i, one(word)?))).collect()
}

impl Pattern {
    fn of(english: &str, key: &str, plural: bool) -> Option<Pattern> {
        let (mut literal, mut places, mut rest) = (vec![String::new()], Vec::new(), english);
        while let Some(open) = rest.find('{') {
            let close = open + rest[open..].find('}')?;
            places.push(rest[open + 1..close].parse().ok()?);
            literal.last_mut()?.push_str(&rest[..open]);
            literal.push(String::new());
            rest = &rest[close + 1..];
        }
        literal.last_mut()?.push_str(rest);
        let pattern = Pattern { literal, places, key: key.into(), plural };
        (!pattern.places.is_empty() && pattern.letters() >= PATTERN_LETTERS).then_some(pattern)
    }

    fn letters(&self) -> usize {
        self.literal.iter().flat_map(|l| l.chars()).filter(|c| c.is_alphabetic()).count()
    }

    /// The values a sentence has in this pattern's places; None when it was not made from it.
    fn values<'t>(&self, text: &'t str) -> Option<Vec<&'t str>> {
        let (first, last) = (self.literal.first()?, self.literal.last()?);
        let mut rest = text.strip_prefix(first.as_str())?.strip_suffix(last.as_str())?;
        let mut values = vec![""; self.places.iter().max()? + 1];
        for (i, place) in self.places.iter().enumerate() {
            let value = if i + 1 == self.places.len() {
                std::mem::take(&mut rest)
            } else {
                let next = self.literal[i + 1].as_str();
                let at = rest.find(next).filter(|_| !next.is_empty())?;
                let value = &rest[..at];
                rest = &rest[at + next.len()..];
                value
            };
            // The same value twice must read the same twice.
            if value.is_empty() || !(values[*place].is_empty() || values[*place] == value) {
                return None;
            }
            values[*place] = value;
        }
        Some(values)
    }
}

fn fill(pattern: &str, values: &[&str]) -> String {
    let mut out = String::with_capacity(pattern.len() + 16);
    let mut rest = pattern;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let tail = &rest[open..];
        let value = tail.find('}').and_then(|close| Some((close, values.get(tail[1..close].parse::<usize>().ok()?)?)));
        match value {
            Some((close, value)) => {
                out.push_str(value);
                rest = &tail[close + 1..];
            }
            None => {
                out.push('{');
                rest = &tail[1..];
            }
        }
    }
    out + rest
}

/// `Intl.PluralRules(language).select(count)` for whole counts.
fn plural_category(language: &str, count: u64) -> &'static str {
    match language {
        "zh-Hans" => "other",
        "ru" => match (count % 10, count % 100) {
            (1, n) if n != 11 => "one",
            (2..=4, n) if !(12..=14).contains(&n) => "few",
            _ => "many",
        },
        "fr" | "pt-BR" if count == 0 => "one",
        "fr" | "pt-BR" | "es" if count > 0 && count % 1_000_000 == 0 => "many",
        _ if count == 1 => "one",
        _ => "other",
    }
}

impl Tr {
    pub fn english() -> Self {
        Tr { language: "en".into(), ..Default::default() }
    }

    /// A language from its catalog file.
    pub fn from_catalog(language: &str, json: &[u8]) -> Result<Self, String> {
        let catalog: HashMap<String, String> = serde_json::from_slice(json).map_err(|e| format!("{language}: {e}"))?;
        let mut patterns = Vec::new();
        for key in catalog.keys() {
            match key.rsplit_once('#') {
                Some((other, "other")) => {
                    patterns.extend(Pattern::of(other, other, true));
                    patterns.extend(singulars(other).iter().filter_map(|one| Pattern::of(one, other, true)));
                }
                Some((_, "one" | "few" | "many")) => {}
                _ => patterns.extend(Pattern::of(key, key, false)),
            }
        }
        // The pattern with the most words of its own is the one the sentence was made from.
        patterns.sort_by(|a, b| b.letters().cmp(&a.letters()).then_with(|| a.key.cmp(&b.key)));
        Ok(Tr { language: language.into(), catalog, patterns, said: RefCell::default() })
    }

    /// A sentence of the rules, in this language; as it came when no pattern of the catalog fits it.
    pub fn say(&self, english: &str) -> String {
        if self.catalog.is_empty() {
            return english.into();
        }
        if let Some(said) = self.said.borrow().get(english) {
            return said.clone();
        }
        // A sentence, or a phrase that got its full stop when it was made one: whichever reading knows more of the words.
        let one = |part: &str| {
            let stop = if self.language == "zh-Hans" { "。" } else { "." };
            let phrase = part.strip_suffix('.').and_then(|phrase| self.find(phrase, 0)).map(|(text, known)| (text + stop, known));
            [self.find(part, 0), phrase].into_iter().flatten().max_by_key(|(_, known)| *known).map(|(text, _)| text)
        };
        // Two sentences joined are each said on their own.
        let said = one(english).unwrap_or_else(|| {
            let parts = english.split_inclusive(". ").map(str::trim_end);
            parts.map(|part| one(part).unwrap_or_else(|| part.into())).collect::<Vec<_>>().join(" ")
        });
        self.said.borrow_mut().insert(english.into(), said.clone());
        said
    }

    /// The translation, and how many of the sentence's letters the catalog's own text accounts for.
    fn find(&self, english: &str, depth: usize) -> Option<(String, usize)> {
        if let Some(text) = self.catalog.get(english) {
            return Some((text.clone(), usize::MAX));
        }
        if depth > 3 || !english.chars().any(char::is_alphabetic) {
            return None;
        }
        self.patterns.iter().find_map(|pattern| {
            let values = pattern.values(english)?;
            let text = if pattern.plural {
                self.catalog.get(&format!("{}#{}", pattern.key, plural_category(&self.language, values[0].parse().ok()?)))?
            } else {
                self.catalog.get(&pattern.key)?
            };
            let values: Vec<String> = values.iter().map(|v| self.find(v, depth + 1).map_or_else(|| v.to_string(), |(text, _)| text)).collect();
            Some((fill(text, &values.iter().map(String::as_str).collect::<Vec<_>>()), pattern.letters()))
        })
    }

    /// The text for an English string; the English itself when the catalog lacks it, as the TS game does.
    pub fn t<'a>(&'a self, english: &'a str) -> &'a str {
        self.catalog.get(english).map_or(english, String::as_str)
    }

    pub fn f(&self, english: &str, values: &[&str]) -> String {
        fill(self.t(english), values)
    }

    /// A generated text the TypeScript joined from pieces of copy, parted by U+001F: each piece in the language.
    pub fn parts(&self, words: &str) -> String {
        if !words.contains('\u{1f}') {
            return self.say(words);
        }
        // One of a thing: the catalog has it under its plural.
        let one = |piece: &str| piece.starts_with("1 ").then(|| self.find(&format!("{piece}s"), 0)).flatten();
        words.split('\u{1f}').map(|piece| self.find(piece, 0).or_else(|| one(piece)).map_or_else(|| piece.to_string(), |(text, _)| text)).collect()
    }

    /// `plural(count, { one, other })`, `{0}` being the count.
    pub fn plural(&self, count: u64, one: &str, other: &str) -> String {
        let keyed = self.catalog.get(&format!("{other}#{}", plural_category(&self.language, count)));
        let pattern = keyed.map_or(if count == 1 { one } else { other }, String::as_str);
        fill(pattern, &[&count.to_string()])
    }

    /// A score with its thousands parted: `22,164`.
    pub fn number(&self, value: f64) -> String {
        let digits = format!("{}", value.max(0.0) as u64);
        let mark = match self.language.as_str() {
            "de" | "es" | "pt-BR" => ".",
            "fr" | "ru" => "\u{a0}",
            _ => ",",
        };
        let mut out = String::new();
        for (i, c) in digits.chars().enumerate() {
            if i > 0 && (digits.len() - i) % 3 == 0 {
                out.push_str(mark);
            }
            out.push(c);
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn catalog(language: &str) -> Tr {
        let read = |id: &str| std::fs::read(format!("{}/../../src/locales/{id}.json", env!("CARGO_MANIFEST_DIR"))).unwrap();
        Tr::from_catalog(language, &read(language)).unwrap()
    }

    #[test]
    fn values_fill_their_places_in_any_order() {
        assert_eq!(fill("{1} of {0}", &["8", "2"]), "2 of 8");
        assert_eq!(fill("a {x} {9} }", &["8"]), "a {x} {9} }");
    }

    #[test]
    fn every_language_reads_and_translates() {
        for (language, _) in LANGUAGES {
            let tr = catalog(language);
            assert_eq!(tr.t("Settings") == "Settings", language == "en", "{language}");
            assert_eq!(tr.t("no such key"), "no such key");
        }
    }

    #[test]
    fn russian_counts_take_their_own_form() {
        let of = |n| plural_category("ru", n);
        assert_eq!([1, 2, 5, 11, 12, 21, 22, 25, 111].map(of), ["one", "few", "many", "many", "many", "one", "few", "many", "many"]);
        let tr = catalog("ru");
        let forms: std::collections::HashSet<String> = [1, 2, 5].map(|n| tr.plural(n, "{0} miss", "{0} misses").replace(&n.to_string(), "")).into();
        assert_eq!(forms.len(), 3, "{forms:?}");
    }

    #[test]
    fn the_rules_sentences_come_out_in_the_language() {
        let tr = catalog("de");
        // Whole, joined from two, with a plural inside, and with a text inside.
        for (said, value) in [
            ("Floor 12 cleared", "12"),
            ("Started early. Banked 2 momentum on the chain.", "2"),
            ("5 miss capacity. Restores 1 miss now, lasting three floors.", "5"),
            ("Peek revealed 01 at row 1, column 3; 1 charge remains.", "01"),
        ] {
            let german = tr.say(said);
            assert_ne!(german, said);
            assert!(german.contains(value), "{german}");
            let words = ["Started", "Banked", "Restores", "lasting", "revealed", "column", "remains", "cleared"];
            assert!(!words.iter().any(|w| german.contains(w)), "English left in: {german}");
        }
        assert_eq!(tr.say("Nothing the catalog knows, 7."), "Nothing the catalog knows, 7.");
        assert_eq!(Tr::english().say("Floor 12 cleared"), "Floor 12 cleared");
    }

    /// Every relic's and supply's words, in every language that has a catalog.
    #[test]
    fn the_whole_shelf_is_translated() {
        use md_core::store_text_catalog::{RANKED_BODIES, ROWS};
        for (language, _) in LANGUAGES.into_iter().filter(|(id, _)| *id != "en") {
            let tr = catalog(language);
            let bodies = ROWS.iter().map(|(_, _, body, _)| *body).chain(RANKED_BODIES.iter().flat_map(|(_, bodies)| *bodies));
            let english = ["miss", "misses", "match", "matches", "pair", "pairs", "every", "floor", "card"];
            let left: Vec<String> = bodies
                .map(|body| tr.say(body))
                .filter(|said| said.split(|c: char| !c.is_alphabetic()).any(|word| english.contains(&word)))
                .collect();
            // The catalogs' own drafts leave English in some lines (`yarn i18n:fill`); nothing here may add to them.
            let own = |said: &String| tr.catalog.values().any(|text| text.split(['{', '}']).any(|part| part.len() > 12 && said.contains(part) && english.iter().any(|w| part.contains(w))));
            let ours: Vec<&String> = left.iter().filter(|said| !own(said)).collect();
            assert!(ours.is_empty(), "{language}: {ours:?}");
        }
    }

    /// Text the screens ask for that no catalog has would show in English in every language.
    #[test]
    fn every_string_the_screens_use_is_in_the_catalog() {
        let en: HashMap<String, String> =
            serde_json::from_slice(&std::fs::read(format!("{}/../../src/locales/en.json", env!("CARGO_MANIFEST_DIR"))).unwrap()).unwrap();
        let mut missing = Vec::new();
        for file in std::fs::read_dir(format!("{}/src/screens", env!("CARGO_MANIFEST_DIR"))).unwrap() {
            let source = std::fs::read_to_string(file.unwrap().path()).unwrap();
            for call in ["tr.t(\"", "tr.f(\"", "let key = \""] {
                for (at, _) in source.match_indices(call) {
                    let text = &source[at + call.len()..];
                    let key = &text[..text.find('"').unwrap()];
                    if !en.contains_key(key) {
                        missing.push(key.to_string());
                    }
                }
            }
        }
        assert!(missing.is_empty(), "not in src/locales/en.json: {missing:?}");
    }

    /// The generated tables' words (`data/`) are in every language, whole or as a sentence with its numbers already in it
    /// (`say`). The TypeScript says SFX and MSAA untranslated.
    #[test]
    fn every_generated_word_is_in_every_catalog() {
        for (language, _) in LANGUAGES.into_iter().filter(|(id, _)| *id != "en") {
            let tr = catalog(language);
            // What the TypeScript leaves in English in a joined text.
            let english = [". Past the last, it only deepens.", "**boss floor**", " camp preference ranks the relics your blueprints ask for first."];
            let known = |key: &str| tr.catalog.contains_key(key) || !key.chars().any(char::is_alphabetic) || english.contains(&key) || tr.say(key) != key || tr.parts(&format!("{key}\u{1f}")) != key;
            let missing: Vec<&str> = crate::data::words().into_iter().flat_map(|words| words.split('\u{1f}')).filter(|key| !["", "SFX", "MSAA"].contains(key) && !known(key)).collect();
            assert!(missing.is_empty(), "{language}: {missing:?}");
        }
    }
}
