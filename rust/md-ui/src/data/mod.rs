//! Words and tables of the menu pages, generated from the TypeScript (`rust/parity/gen-*-text.mts`).

pub mod archive_text;
pub mod run_end_text;
pub mod setup_text;
pub mod settings_text;
pub mod tutorial_text;

/// How a setting is changed.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Toggle,
    /// `percent`: shown as 80%; otherwise as 1.00x.
    Slider { min: f64, max: f64, step: f64, percent: bool },
    /// (value in the save, name) of each choice.
    Choice(&'static [(&'static str, &'static str)]),
}

/// One control of the settings page.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Row {
    pub category: &'static str,
    pub tab: &'static str,
    pub heading: &'static str,
    /// The setting's name in the save.
    pub key: &'static str,
    pub label: &'static str,
    pub hint: &'static str,
    pub kind: Kind,
}

/// (what, who, licence or link)
pub type Credit = (&'static str, &'static str, &'static str);

/// One section of the Codex.
#[derive(Clone, Copy, Debug)]
pub struct CodexSection {
    pub id: &'static str,
    pub label: &'static str,
    /// What one entry of it is called.
    pub kicker: &'static str,
    /// (id, name, words)
    pub entries: &'static [(&'static str, &'static str, &'static str)],
}

/// Something worn: a card back, a crest or a title.
#[derive(Clone, Copy, Debug)]
pub struct Cosmetic {
    pub id: &'static str,
    pub slot: &'static str,
    pub label: &'static str,
    pub words: &'static str,
    /// Where it comes from, in words.
    pub from: &'static str,
    /// Owned from the start.
    pub owned: bool,
    /// The achievement or the challenge that gives it ("" for neither, "all" for every challenge).
    pub achievement: &'static str,
    pub challenge: &'static str,
}

/// A relic the player may keep off the store's shelf.
#[derive(Clone, Copy, Debug)]
pub struct BanRelic {
    pub id: &'static str,
    pub name: &'static str,
    pub words: &'static str,
    pub rarity: &'static str,
}

/// One lesson of the Tutorial Hall.
#[derive(Clone, Copy, Debug)]
pub struct Lesson {
    pub id: &'static str,
    pub title: &'static str,
    pub category: &'static str,
    pub elements: &'static [&'static str],
    pub outcome: &'static str,
    /// The reaction it ends in ("" for none).
    pub reaction: &'static str,
    pub realm: &'static str,
    /// (the two cards to turn, what to do, what came of it)
    pub steps: &'static [([&'static str; 2], &'static str, &'static str)],
    /// Its board's cards and the elements on its ground, as JSON.
    pub tiles: &'static str,
    pub ground: &'static str,
}

/// A starting kit; its picture is a ware's or a relic's.
#[derive(Clone, Copy, Debug)]
pub struct Kit {
    pub id: &'static str,
    pub name: &'static str,
    pub words: &'static str,
    pub art: &'static str,
}

/// How a language writes a day: a pattern a month, {0} for the day and {1} for the year.
#[derive(Clone, Copy, Debug)]
pub struct Dates {
    pub language: &'static str,
    pub long: [&'static str; 12],
    pub short: [&'static str; 12],
}

/// Every word of the tables a screen says through `Tr`, for the test that the catalogs have them.
#[cfg(test)]
pub fn words() -> Vec<&'static str> {
    use settings_text::*;
    let mut words = vec![
        FOOTER_HINT, COLOUR_VISION, TAP_TWO_CARDS, PAUSES, LANGUAGE_IN_RUN, NOTHING_IS_SENT, SAVES_STAY, RESET_LEAD, WEEK_OF, KEYS_TITLE, KEYS_LEAD,
        KEYS_CHANGE, KEYS_LISTENING, KEYS_LISTENING_HINT, KEYS_RESET, KEYS_RESERVED, KEYS_TAKEN, KEYS_SAVED,
    ];
    words.extend(CATEGORIES.iter().flat_map(|c| [c.1, c.2]));
    words.extend(TABS.iter().map(|t| t.2));
    words.extend(KEY_ACTIONS.iter().map(|a| a.1));
    words.extend(PATCH_NOTES.iter().flat_map(|n| n.1.iter().copied()));
    words.extend(CREDITS.iter().map(|c| c.0));
    {
        use run_end_text::*;
        words.extend(ACTS.iter().map(|a| a.1));
        words.extend(PLACES.iter().map(|p| p.2));
        words.extend(DREAD_TIERS.iter().map(|t| t.1));
        words.extend(VERDICTS.iter().filter(|v| v.0 != "slain").map(|v| v.1));
        words.extend(MUTATORS.iter().map(|m| m.1));
        words.extend(ACHIEVEMENTS.iter().flat_map(|a| [a.1, a.2]));
    }
    {
        use archive_text::*;
        words.extend(CODEX.iter().flat_map(|s| [s.label, s.kicker].into_iter().chain(s.entries.iter().flat_map(|e| [e.1, e.2]))));
        words.extend(FEATS.iter().flat_map(|f| [f.1, f.2, f.3]));
        words.extend(HONORS.iter().flat_map(|h| [h.1, h.2]));
        words.extend(COSMETICS.iter().flat_map(|c| [c.label, c.words, c.from]));
        words.extend(BANNABLE.iter().flat_map(|r| [r.name, r.words]));
    }
    {
        use tutorial_text::*;
        words.extend([COMPLETE, RESOLVING, NEXT_CARD, TITLE, PRACTICE_NOTE]);
        words.extend(ELEMENTS.iter().map(|e| e.1));
        words.extend(LESSONS.iter().flat_map(|l| [l.title, l.category, l.outcome].into_iter().chain(l.steps.iter().flat_map(|s| [s.1, s.2]))));
    }
    {
        use setup_text::*;
        words.extend([TABLE, TABLE_NOTE]);
        words.extend(DEPTHS.iter().flat_map(|d| [d.0, d.1]));
        words.extend(KITS.iter().flat_map(|k| [k.name, k.words]));
        words.extend(CAMPS.iter().map(|c| c.1));
        words.extend(md_platform::run_start::AUTHORED_CHALLENGES.iter().flat_map(|c| [c.name, c.premise]));
    }
    for row in ROWS {
        words.extend([row.heading, row.label, row.hint]);
        if let Kind::Choice(choices) = row.kind {
            words.extend(choices.iter().map(|c| c.1));
        }
    }
    words
}
