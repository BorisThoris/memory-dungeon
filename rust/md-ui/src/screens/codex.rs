//! The Codex (`CodexScreen.tsx`): every rule by section, each a card that opens into the whole entry.

use super::archive::{self, Card, Frame};
use super::page::{self, outlined};
use super::{MenuPress, Press};
use crate::data::archive_text::{CODEX, CODEX_VERSION};
use crate::text::Face;
use crate::ui::{gold, ink, style, Align, Rect, Ui};
use crate::Tr;
use md_render::srgb;

/// What a card shows of its entry: the first sentence, cut at a word when it is long (`cardSummary`).
fn summary(words: &str) -> String {
    const LIMIT: usize = 78;
    let plain = words.replace("**", "");
    let mut end = plain.len();
    let mut letters = plain.char_indices().peekable();
    while let Some((at, c)) = letters.next() {
        if matches!(c, '.' | '!' | '?') && letters.peek().map_or(true, |(_, next)| next.is_whitespace()) {
            end = at + c.len_utf8();
            break;
        }
    }
    let sentence = plain[..end].trim();
    if sentence.chars().count() <= LIMIT {
        return sentence.to_string();
    }
    let cut: String = sentence.chars().take(LIMIT).collect();
    let short = cut.rfind(' ').filter(|at| cut[..*at].chars().count() > 40).map_or(cut.as_str(), |at| &cut[..at]);
    format!("{}…", short.trim_end_matches([',', ';', ':', '.']))
}

pub struct Codex<'a> {
    pub section: &'a str,
    pub entry: Option<usize>,
    pub listing: bool,
    pub scroll: f32,
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, codex: &Codex) -> f32 {
    let section = CODEX.iter().find(|s| s.id == codex.section).unwrap_or(&CODEX[0]);
    let frame = Frame {
        title: "Codex",
        note: tr.f("Rules reference · v{0}", &[CODEX_VERSION]),
        sections: CODEX.iter().map(|s| (s.id, tr.t(s.label).to_string(), s.entries.len().to_string())).collect(),
        current: section.id,
        listing: codex.listing,
        scroll: codex.scroll,
    };
    archive::frame(ui, tr, &frame, |ui, x, y, w| {
        let Some((_, name, words)) = codex.entry.and_then(|at| section.entries.get(at)) else {
            let card = |(at, (_, name, words)): (usize, &(&str, &str, &str))| Card {
                kicker: tr.t(section.kicker).to_string(),
                title: tr.parts(name),
                words: summary(&tr.parts(words)),
                status: String::new(),
                lit: true,
                press: Some(Press::Menu(MenuPress::Entry(Some(at)))),
            };
            return archive::cards(ui, x, y, w, 250.0, section.entries.iter().enumerate().map(card).collect());
        };
        ui.text(x, y + 16.0, style(Face::Body, 12.0, gold()).spaced(0.3), Align::Left, &tr.t(section.kicker).to_uppercase());
        let mut y = y + 24.0;
        for line in ui.lines(style(Face::Title, 30.0, ink()), w, &tr.parts(name)) {
            ui.text(x, y + 26.0, style(Face::Title, 30.0, ink()), Align::Left, &line);
            y += 36.0;
        }
        ui.rule(x, y + 4.0, w, page::hairline());
        let s = style(Face::Body, ui.reading(16.0), srgb(215, 211, 211, 255));
        y = archive::marked(ui, x, y + 32.0, w.min(720.0), s, &tr.parts(words)) + 4.0;
        let label = format!("{} {}", tr.t("Back to"), tr.t(section.label));
        let button = ui.text_width(style(Face::Body, 14.0, ink()), &label) + 36.0;
        outlined(ui, Rect::new(x, y, button.min(w), 42.0), &label, Some(Press::Menu(MenuPress::Entry(None))), false);
        y + 42.0
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_card_shows_the_first_sentence_cut_at_a_word() {
        assert_eq!(summary("Two **cards** match. They leave."), "Two cards match.");
        assert_eq!(summary("Worth 2.5 gold"), "Worth 2.5 gold");
        let long = summary(&"word ".repeat(40));
        assert!(long.chars().count() <= 79 && long.ends_with("word…"), "{long}");
    }
}
