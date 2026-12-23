//! A test player that plays through the same path a person does: it clicks the middle of a card or a button, and the shell
//! reads the click. It knows the deal (it is a test player, not a fair one). At each moment worth a picture it prints
//! `SHOT <name>` and holds still for `SHOT_HOLD_MS`.

use crate::menu_tour::{self, Step};
use crate::run_setup::RunSetup;
use crate::shell::{Key, Sheet, Shell};
use md_ui::screens::Page;
use md_ui::{MenuPress, Press, Tool};
use std::collections::VecDeque;

pub const SHOT_HOLD_MS: f64 = 1500.0;
/// The tour plays to this floor, past two stops, then misses until the run ends.
const LAST_FLOOR: u32 = 7;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mode {
    /// Every screen: the menu, settings, a run through the stop at floor 3 to its end.
    Tour,
    /// The menu pages only, then done.
    Pages,
    /// A shared game of three players, to its final scores.
    Table,
    /// Match a pair about every second on the bench board and stay on it (the frame-time bench).
    Bench,
}

pub struct Autoplay {
    mode: Mode,
    wait_ms: f64,
    pub hold_ms: f64,
    shots: Vec<&'static str>,
    /// What is left of the walk through the menu pages.
    pages: VecDeque<Step>,
    /// Cards a click did not turn this turn (frozen, vined, sticky): tried last.
    refused: Vec<usize>,
    last_up: usize,
    bought: bool,
    sold: bool,
    pub done: bool,
}

impl Autoplay {
    pub fn new(mode: Mode) -> Self {
        Autoplay { mode, wait_ms: 600.0, hold_ms: 0.0, shots: Vec::new(), pages: if mode == Mode::Table { menu_tour::path_steps().into() } else { menu_tour::steps() }, refused: Vec::new(), last_up: 0, bought: false, sold: false, done: false }
    }

    /// Asks for a picture once; true while it is being taken.
    fn shot(&mut self, name: &'static str) -> bool {
        if self.mode == Mode::Bench || self.shots.contains(&name) {
            return false;
        }
        self.shots.push(name);
        crate::platform::log(&format!("SHOT {name}"));
        self.hold_ms = SHOT_HOLD_MS;
        true
    }

    fn button(&self, shell: &mut Shell, wanted: impl Fn(&Press) -> bool) -> bool {
        shell.click_on(wanted)
    }

    fn card(&mut self, shell: &mut Shell, index: usize) {
        let Some(rect) = shell.game.as_ref().and_then(|g| g.cards.get(index)).map(|c| c.place.rect()) else { return };
        shell.click(rect.x + rect.w / 2.0, rect.y + rect.h / 2.0);
        self.refused.push(index);
    }

    /// One step; true while the game is held still for a picture.
    pub fn update(&mut self, shell: &mut Shell, dt: f64) -> bool {
        if self.hold_ms > 0.0 {
            self.hold_ms -= dt;
            return true;
        }
        self.wait_ms -= dt;
        if self.done || self.wait_ms > 0.0 || shell.game.as_ref().is_some_and(|g| g.animating()) {
            return false;
        }
        self.wait_ms = if self.mode == Mode::Bench { 200.0 } else { 120.0 };
        if self.mode == Mode::Pages && self.pages.is_empty() {
            self.done = true;
            return false;
        }
        if self.mode != Mode::Bench && (shell.game.is_none() || shell.lesson.is_some()) && self.shots.contains(&"01-menu") && !self.pages.is_empty() {
            if let Some(name) = menu_tour::walk(&mut self.pages, shell) {
                self.shot(name);
            }
            return false;
        }
        match shell.sheet {
            Sheet::Pause => {
                if !self.shot("05-pause") {
                    if self.mode == Mode::Tour && !self.shots.contains(&"05-inventory") {
                        self.button(shell, |p| *p == Press::Open(Page::Inventory));
                        return false;
                    }
                    self.button(shell, |p| *p == Press::Resume);
                }
            }
            Sheet::Clear => {
                if self.mode != Mode::Bench && !self.shot("07-clear") {
                    self.button(shell, |p| matches!(p, Press::Door(_)));
                    self.button(shell, |p| *p == Press::Descend);
                }
            }
            Sheet::Warden => {
                if self.mode == Mode::Tour && !self.shot("07-warden") {
                    self.button(shell, |p| *p == Press::Descend);
                }
            }
            Sheet::Store => {
                if self.mode == Mode::Bench || self.shot("08-store") {
                    return false;
                }
                if !self.bought {
                    self.bought = self.button(shell, |p| matches!(p, Press::Buy(_))) || !shell.offers(|p| matches!(p, Press::Buy(_)));
                } else if !self.shot("09-store-bought") {
                    if self.shots.contains(&"10-store-end") {
                        if !self.shots.contains(&"10-store-sold") && self.button(shell, |p| matches!(p, Press::Sell(_))) {
                            self.wait_ms = 300.0;
                            self.sold = true;
                            return false;
                        }
                        if self.sold && self.shot("10-store-sold") {
                            return false;
                        }
                        if !self.shots.contains(&"10-store-leave") {
                            shell.key(Key::Escape);
                            if shell.sheet == Sheet::Store {
                                self.shot("10-store-leave");
                            }
                            return false;
                        }
                        self.button(shell, |p| *p == Press::Descend);
                    } else {
                        shell.scroll_to_end();
                        self.shot("10-store-end");
                    }
                }
            }
            Sheet::Results => {
                if !self.shot("11-results") {
                    let opened = self.shots.contains(&"12-record") || !self.button(shell, |p| *p == Press::Menu(MenuPress::Record(true)));
                    if opened && !self.shot("12-record") {
                        shell.scroll_to_end();
                        self.done = !self.shot("13-record-end");
                    }
                }
            }
            Sheet::None => self.play(shell),
            Sheet::Page(Page::Path) => {
                let players = self.mode == Mode::Table;
                self.button(shell, |p| if players { matches!(p, Press::Start(RunSetup::Table { seats }) if *seats == 3.0) } else { *p == Press::Play });
            }
            Sheet::Page(_) => {
                if !self.shot("05-inventory") {
                    self.button(shell, |p| *p == Press::Back);
                }
            }
            Sheet::Settings => {}
        }
        false
    }

    fn play(&mut self, shell: &mut Shell) {
        let Some(game) = shell.game.as_ref() else {
            if !self.shot("01-menu") {
                self.button(shell, |p| *p == Press::Open(Page::Path));
            }
            return;
        };
        let (floor, combo, status) = (game.hud.floor, game.hud.combo, game.status().to_string());
        let up: Vec<usize> = (0..game.cards.len()).filter(|&i| game.cards[i].state == "flipped").collect();
        if up.len() != self.last_up {
            self.last_up = up.len();
            self.refused.clear();
        }
        match status.as_str() {
            "memorize" => {
                if !self.shot("03-memorize") {
                    shell.key(Key::Enter);
                }
            }
            "playing" => {
                if game.hud.table.as_ref().is_some_and(|table| table.handoff) && self.shot("17-handoff") {
                    return;
                }
                if combo >= 2 && self.shot("04-playing") {
                    return;
                }
                if self.shots.contains(&"04-playing") && !self.shots.contains(&"05-pause") {
                    self.button(shell, |p| *p == Press::Pause);
                    return;
                }
                let hidden: Vec<usize> = (0..game.cards.len()).filter(|&i| game.cards[i].state == "hidden").collect();
                if floor == 2 && up.is_empty() && !self.shots.contains(&"06-peek") {
                    if game.armed != Some(Tool::Peek) && self.refused.is_empty() {
                        if !self.button(shell, |p| *p == Press::Tool(Tool::Peek)) {
                            self.shot("06-peek");
                        }
                    } else if game.armed == Some(Tool::Peek) {
                        self.card(shell, hidden[0]);
                    } else {
                        self.refused.clear();
                        self.shot("06-peek");
                    }
                    return;
                }
                let fits = |i: &usize| {
                    let same = up.first().is_some_and(|&a| game.cards[a].pair_key == game.cards[*i].pair_key);
                    up.is_empty() || same != ((floor >= LAST_FLOOR && self.mode == Mode::Tour) || (self.mode == Mode::Table && combo >= 3))
                };
                let fresh = |i: &usize| !self.refused.contains(i);
                let next = hidden.iter().copied().find(|i| fits(i) && fresh(i)).or_else(|| hidden.iter().copied().find(fresh));
                match next {
                    Some(index) => self.card(shell, index),
                    None => self.refused.clear(),
                }
            }
            _ => {}
        }
    }
}
