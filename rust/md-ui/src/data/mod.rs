//! Words and tables of the menu pages, generated from the TypeScript (`rust/parity/gen-*-text.mts`).

pub mod settings_text;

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
    for row in ROWS {
        words.extend([row.heading, row.label, row.hint]);
        if let Kind::Choice(choices) = row.kind {
            words.extend(choices.iter().map(|c| c.1));
        }
    }
    words
}
