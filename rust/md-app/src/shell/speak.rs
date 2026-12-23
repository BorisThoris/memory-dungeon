//! The screen in words, for a screen reader. A button is called what is drawn on it, so a new screen needs nothing here;
//! a card is called what its shown side says. What cannot be seen is not said: a face-down card is only its place.

use super::{Sheet, Shell, Target};
use crate::access::{Asked, Item, Screen};
use crate::cards::look::Mark;
use crate::game::Game;
use crate::menus::action_name;
use md_core::store_offer_rules::{relic_title, store_offer};
use md_ui::screens::{List, MenuPress};
use md_ui::settings_model::{is_on, shown_rows};
use md_ui::ui::{Hit, Rect, Said};
use md_ui::{Press, Tr};

#[derive(Clone, Debug, PartialEq)]
pub enum Act {
    Hit(Target),
    /// Ends the study.
    Start,
}

/// What the shell keeps between frames to speak.
#[derive(Default)]
pub struct Voice {
    /// Write down this frame's words.
    pub listen: bool,
    pub said: Vec<Said>,
    /// What was so when it last spoke, to say what is new.
    place: (Option<Sheet>, bool, String),
    up: Vec<bool>,
    message: (String, f64),
    chain: (u32, Option<u32>),
}

/// What a mark on a face-down card says, in words the catalogs have. Those left out only repeat another, or are the
/// player's own aim.
fn mark_word(mark: &Mark) -> Option<&'static str> {
    Some(match mark {
        Mark::Ice(_) => "Frozen",
        Mark::Vines => "Grove holds nearby cards in vines.",
        Mark::Fuse(..) => "Fuse",
        Mark::Rime => "Protective rime",
        Mark::Seeds(..) => "Seed",
        Mark::Bloom(_) => "Bloom",
        Mark::Sticky => "Sticky fingers",
        Mark::Anchor => "Anchor",
        Mark::Pin => "Pinned card",
        Mark::Charge => "Charged",
        Mark::Three | Mark::Sequence(_) => "Three",
        _ => return None,
    })
}

/// A card's name: its face only while the board shows it.
fn card_label(game: &Game, index: usize, tr: &Tr) -> (String, bool) {
    let card = &game.cards[index];
    let columns = game.columns();
    let (row, column) = ((index / columns + 1).to_string(), (index % columns + 1).to_string());
    let tile = game.run.board.as_ref().and_then(|b| b.tiles.get(index));
    let up = card.face_up_in(game.status());
    if up {
        let face = tile.and_then(|t| t.rest.get("label").or_else(|| t.rest.get("symbol"))).and_then(|v| v.as_str()).unwrap_or_default();
        return (tr.f("Tile {0}, row {1}, column {2}", &[tr.t(face), &row, &column]), true);
    }
    let mut label = tr.f("Hidden tile, row {0}, column {1}", &[&row, &column]);
    // Its element and the marks on its back, from what is painted there and nothing else.
    let look = game.look(index);
    if let Some(suit) = look.suit.filter(|_| !look.back.contains(&Mark::Snow)) {
        let element = ["Ember", "Tide", "Moss", "Bone"][suit as usize];
        label.push('.');
        label.push_str(&tr.f(" {0} suit.", &[tr.t(element)]));
    }
    for word in look.back.iter().filter_map(mark_word) {
        label.push_str(if label.ends_with('.') { " " } else { ". " });
        label.push_str(tr.t(word));
    }
    (label, false)
}

impl Shell {
    /// A choice's state, where the screen shows one by colour alone.
    fn chosen(&self, press: &Press) -> Option<bool> {
        match press {
            Press::Tool(tool) => Some(self.game.as_ref()?.armed == Some(*tool)),
            Press::Door(door) => Some(self.game.as_ref()?.hud.door == Some(*door)),
            Press::Language(id) => Some(self.tr.language == *id),
            Press::Menu(MenuPress::Toggle(key)) => Some(is_on(&self.menus.draft, key)),
            Press::Menu(MenuPress::Section(id)) => (!self.menus.section.is_empty()).then_some(self.menus.section == *id),
            Press::Menu(MenuPress::Tab(id)) => (!self.menus.tab.is_empty()).then_some(self.menus.tab == *id),
            _ => None,
        }
    }

    /// The screen just drawn (with `voice.listen` set).
    pub fn speak(&mut self) -> Screen {
        let said = std::mem::take(&mut self.voice.said);
        let news = self.news(&said);
        let tr = &self.tr;
        let button = |h: &Hit<Target>| !h.ground && matches!(h.press, Target::Button(_));
        // Each line belongs to the button it is drawn on, or stands by itself.
        let owner: Vec<Option<usize>> = said.iter().map(|s| self.hits.iter().rposition(|h| button(h) && h.view == s.view && h.rect.contains(s.rect.cx(), s.rect.cy()))).collect();
        let message = self.game.as_ref().map(|g| tr.say(&g.message)).unwrap_or_default();
        let free = |n: usize| owner[n].is_none() && !message.contains(said[n].text.as_str());

        // (place in the reading order, the item, its place in `hits`)
        let mut list: Vec<(usize, Item, Option<usize>)> = Vec::new();
        for n in (0..said.len()).filter(|&n| free(n)) {
            list.push((n, Item { label: said[n].text.clone(), rect: said[n].rect, on: None, act: None }, None));
        }
        let stock = self.game.as_ref().filter(|_| self.sheet == Sheet::Store).and_then(|g| store_offer(&g.run).ok()).unwrap_or_default();
        let mut first_button = said.len();
        for (at, hit) in self.hits.iter().enumerate().filter(|(_, h)| button(h)) {
            let Target::Button(press) = &hit.press else { continue };
            let own: Vec<usize> = (0..said.len()).filter(|&n| owner[n] == Some(at)).collect();
            // The title page numbers its lines.
            let numeral = |text: &str| own.len() > 1 && text.chars().all(|c| matches!(c, 'I' | 'V' | 'X'));
            let mut label = own.iter().map(|&n| said[n].text.as_str()).filter(|text| !numeral(text)).collect::<Vec<_>>().join(", ");
            if let Press::Buy(id) | Press::SetAside(id) = press {
                if let Some(row) = stock.iter().find(|row| row.id == *id) {
                    label = format!("{label}: {}", tr.t(&row.title));
                }
            }
            match press {
                Press::Sell(id) => label = format!("{label}: {}", tr.t(relic_title(id))),
                // A thread has nothing written on it: its name is the setting's, its value stands to the right.
                Press::Menu(MenuPress::Slide(key)) => {
                    let name = shown_rows().find(|row| row.key == *key).map_or("", |row| row.label);
                    let beside = |s: &Said| (s.rect.cy() - hit.rect.cy()).abs() < hit.rect.h / 2.0 && s.rect.x >= hit.rect.right() - 1.0;
                    let value = said.iter().filter(|s| beside(s)).min_by(|a, b| a.rect.x.total_cmp(&b.rect.x)).map_or("", |s| s.text.as_str());
                    label = format!("{}: {value}", tr.t(name));
                }
                Press::Menu(MenuPress::Rebind(action)) => label = format!("{}: {label}", action_name(tr, action)),
                Press::Menu(MenuPress::Open(List::Language)) => label = format!("{}: {label}", tr.t("Language")),
                _ => {}
            }
            let order = own.first().copied().unwrap_or(said.len());
            first_button = first_button.min(order);
            list.push((order, Item { label, rect: hit.rect, on: self.chosen(press), act: Some(Act::Hit(hit.press.clone())) }, Some(at)));
        }
        if let Some(game) = self.game.as_ref() {
            for (at, hit) in self.hits.iter().enumerate() {
                if let Target::Card(index) = hit.press {
                    let (label, _) = card_label(game, index, tr);
                    list.push((first_button, Item { label, rect: hit.rect, on: None, act: Some(Act::Hit(hit.press.clone())) }, Some(at)));
                }
            }
            if self.sheet == Sheet::None && game.status() == "memorize" {
                let words = tr.t("Start the floor early and bank chain momentum").to_string();
                list.retain(|(_, item, _)| item.label != words);
                let area = self.hits.iter().map(|h| h.rect).next().unwrap_or_default();
                list.push((0, Item { label: words, rect: Rect::new(area.x, 0.0, area.w, 40.0), on: None, act: Some(Act::Start) }, None));
            }
        }
        // Cards come before the buttons that begin at the same place: they were pushed after, so the order says it.
        list.sort_by_key(|(order, item, _)| (*order, !matches!(item.act, Some(Act::Hit(Target::Card(_))))));
        let focus = self.focus.and_then(|focus| list.iter().position(|(_, _, at)| *at == Some(focus)));
        Screen { items: list.into_iter().map(|(_, item, _)| item).collect(), focus, news, language: self.tr.language.clone(), scale: self.scale }
    }

    /// The loading screen a run waits on.
    pub fn speak_waiting(&self) -> Screen {
        Screen { news: Some(self.tr.t("Opening game…").into()), language: self.tr.language.clone(), scale: self.scale, ..Default::default() }
    }

    /// What has changed that the player should hear without looking for it.
    fn news(&mut self, said: &[Said]) -> Option<String> {
        let tr = &self.tr;
        let voice = &mut self.voice;
        let mut news: Vec<String> = Vec::new();
        let status = self.game.as_ref().map(|g| g.status().to_string()).unwrap_or_default();
        let place = (Some(self.sheet), self.game.is_some(), if status == "memorize" { status.clone() } else { String::new() });
        if place != voice.place {
            // A new screen says its largest words. The study says it has begun; the rules' own words end it.
            let title = said.iter().max_by(|a, b| a.rect.h.total_cmp(&b.rect.h)).map(|s| s.text.clone());
            if self.sheet == Sheet::None && status == "memorize" {
                news.push(tr.t("Memorize").into());
            } else if self.sheet != Sheet::None || self.game.is_none() {
                news.extend(title);
            }
            voice.place = place;
        }
        if let Some(game) = self.game.as_ref() {
            let cards: Vec<(String, bool)> = (0..game.cards.len()).map(|i| card_label(game, i, tr)).collect();
            if status == "playing" || status == "resolving" {
                let turned = cards.iter().enumerate().filter(|(i, (_, up))| *up && voice.up.get(*i) == Some(&false));
                news.extend(turned.map(|(_, (label, _))| label.clone()));
            }
            voice.up = cards.into_iter().map(|(_, up)| up).collect();
            let chain = (game.hud.combo, game.hud.misses);
            if chain.0 > voice.chain.0 {
                news.push(format!("{} {}", tr.t("Combo"), chain.0));
            }
            if let Some(misses) = chain.1.filter(|_| chain.1 != voice.chain.1) {
                news.push(format!("{misses} {}", tr.t("lives")));
            }
            voice.chain = chain;
            if !game.message.is_empty() && (game.message != voice.message.0 || game.message_age_ms < voice.message.1) {
                news.push(tr.say(&game.message));
            }
            voice.message = (game.message.clone(), game.message_age_ms);
        }
        (!news.is_empty()).then(|| news.join(". "))
    }

    /// Does what the reader's user asked, if it can still be done.
    pub fn asked(&mut self, asked: Asked) {
        match asked {
            Asked::Key(key) => self.key(key),
            Asked::Focus(Act::Hit(target)) => {
                self.pointer = None;
                self.focus = self.hits.iter().position(|h| h.press == target).or(self.focus);
                self.show_focus();
            }
            Asked::Press(Act::Hit(target)) if self.hits.iter().any(|h| h.press == target) => match (&target, self.game.as_mut()) {
                // One press is one press: in the study it starts nothing, there is a button for that.
                (Target::Card(_), Some(game)) if game.status() == "memorize" && !md_core::flurry_rules::can_flurry_grab(&game.run) => {}
                _ => self.press_target(Some(target)),
            },
            Asked::Press(Act::Start) if self.sheet == Sheet::None => {
                self.focus = None;
                if let Some(game) = self.game.as_mut().filter(|g| g.status() == "memorize") {
                    game.start_early();
                }
            }
            _ => {}
        }
    }
}


#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::new_run;
    use crate::keeper::Keeper;

    fn playing() -> Shell {
        let mut shell = Shell::new(md_ui::Fonts::empty(), Keeper::in_memory(), Some(1.0));
        shell.play(Game::new(new_run(1.0).unwrap()));
        shell.voice.listen = true;
        shell
    }

    fn spoken(shell: &mut Shell) -> Screen {
        shell.draw(&mut Vec::new(), 1280.0, 800.0, 1.0, false);
        shell.speak()
    }

    fn cards(screen: &Screen) -> Vec<&Item> {
        screen.items.iter().filter(|i| matches!(i.act, Some(Act::Hit(Target::Card(_))))).collect()
    }

    #[test]
    fn a_face_down_card_tells_only_its_place() {
        let mut shell = playing();
        let studied = spoken(&mut shell);
        let label = |shell: &Shell, i: usize| shell.game.as_ref().unwrap().run.board.as_ref().unwrap().tiles[i].rest.get("label").and_then(|v| v.as_str()).unwrap().to_string();
        assert!(cards(&studied)[0].label.contains(&label(&shell, 0)), "the study shows the faces");

        shell.asked(Asked::Press(Act::Start));
        let screen = spoken(&mut shell);
        let game = shell.game.as_ref().unwrap();
        assert_eq!((game.status(), cards(&screen).len()), ("playing", game.cards.len()));
        for (i, card) in cards(&screen).iter().enumerate() {
            // Everything the item carries, not only its name: its place and the element on its back; no face, no pair, no id.
            let place = format!("Hidden tile, row {}, column {}", i / game.columns() + 1, i % game.columns() + 1);
            let element = game.look(i).suit.map(|suit| format!(". {} suit.", ["Ember", "Tide", "Moss", "Bone"][suit as usize]));
            let label = place + element.as_deref().unwrap_or_default();
            assert_eq!(**card, Item { label, rect: card.rect, on: None, act: Some(Act::Hit(Target::Card(i))) });
        }

        // Turned, a card is named; the others still are not.
        shell.asked(Asked::Press(Act::Hit(Target::Card(2))));
        let screen = spoken(&mut shell);
        let hidden = cards(&screen).iter().filter(|c| c.label.starts_with("Hidden tile")).count();
        assert_eq!(hidden, cards(&screen).len() - 1);
        assert!(cards(&screen)[2].label.contains(&label(&shell, 2)));
        assert_eq!(screen.news.as_deref(), Some(cards(&screen)[2].label.as_str()));
    }

    #[test]
    fn buttons_are_called_what_is_written_on_them() {
        let mut shell = Shell::new(md_ui::Fonts::empty(), Keeper::in_memory(), Some(1.0));
        shell.voice.listen = true;
        let menu = spoken(&mut shell);
        let named = |screen: &Screen, press: Press| screen.items.iter().find(|i| i.act == Some(Act::Hit(Target::Button(press.clone())))).map(|i| i.label.clone()).unwrap_or_default();
        assert!(named(&menu, Press::Open(md_ui::screens::Page::Path)).starts_with("Play"), "{:?}", menu.items);
        shell.press(Press::Settings);
        shell.press(Press::Menu(MenuPress::Section("video")));
        let settings = spoken(&mut shell);
        assert!(named(&settings, Press::Language("en")).is_empty());
        assert_eq!(named(&settings, Press::Menu(MenuPress::Open(List::Language))), "Language: English");
        shell.press(Press::Menu(MenuPress::Section("audio")));
        assert_eq!(named(&spoken(&mut shell), Press::Menu(MenuPress::Slide("masterVolume"))), "Master Volume: 80%");
        assert!(settings.items.iter().all(|i| !i.label.is_empty()));
        // The page under the sheet is not read.
        assert_eq!(named(&settings, Press::Play), "");
    }
}
