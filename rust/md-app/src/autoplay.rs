//! A test player that plays through the same path a person does: it picks a card, taps the centre of its rectangle,
//! and `Game::tap` hit-tests and sends md-core the flip. It reads the deal (it is a test player, not a fair one),
//! makes one deliberate miss on each floor so the miss bank is seen to drop, then matches pair by pair.
//! At each moment worth a screenshot it prints `SHOT <name>` and holds still for `SHOT_HOLD_MS`.

use crate::game::Game;

pub const SHOT_HOLD_MS: f64 = 1500.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mode {
    /// Floor 1 to its clear and into floor 2, with screenshots on the way.
    Slice,
    /// Match a pair about every second on the bench board and stay on it (the frame-time bench).
    Bench,
}

pub struct Autoplay {
    mode: Mode,
    pace_ms: f64,
    wait_ms: f64,
    pub hold_ms: f64,
    missed_on_floor: u32,
    shots: Vec<&'static str>,
    /// Cards a tap did not turn this turn (the rules refused them: sticky fingers, frost, ...); tried last.
    refused: Vec<usize>,
    pub done: bool,
}

impl Autoplay {
    pub fn new(mode: Mode) -> Self {
        Autoplay {
            mode,
            pace_ms: if mode == Mode::Bench { 200.0 } else { 260.0 },
            wait_ms: 400.0,
            hold_ms: 0.0,
            missed_on_floor: 0,
            shots: Vec::new(),
            refused: Vec::new(),
            done: false,
        }
    }

    fn shot(&mut self, name: &'static str) -> bool {
        if self.mode != Mode::Slice || self.shots.contains(&name) {
            return false;
        }
        self.shots.push(name);
        crate::platform::log(&format!("SHOT {name}"));
        self.hold_ms = SHOT_HOLD_MS;
        true
    }

    /// Taps a card's centre; a card the rules would not turn is remembered and skipped until the turn moves on.
    fn tap_card(&mut self, game: &mut Game, index: usize) -> bool {
        let rect = game.cards[index].place.rect();
        game.tap(rect.x + rect.w / 2.0, rect.y + rect.h / 2.0);
        let turned = game.cards[index].state != "hidden";
        if turned {
            self.refused.clear();
        } else {
            self.refused.push(index);
        }
        turned
    }

    /// One step of the player; returns true while it holds the game still for a screenshot.
    pub fn update(&mut self, game: &mut Game, dt: f64) -> bool {
        if self.hold_ms > 0.0 {
            self.hold_ms -= dt;
            return true;
        }
        if self.done {
            return false;
        }
        // The deliberate miss, caught face up before the resolve timer turns it back.
        if self.mode == Mode::Slice && game.status() == "resolving" && game.misses_total == 0 && game.matches_total == 0 {
            let up = game.cards.iter().filter(|c| c.state == "flipped");
            if up.clone().count() == 2 && up.clone().all(|c| c.flip >= 0.999) {
                return self.shot("2-miss-turned");
            }
            return false;
        }
        self.wait_ms -= dt;
        if self.wait_ms > 0.0 || game.animating() {
            return false;
        }
        self.wait_ms = self.pace_ms;
        let floor = game.hud.floor;
        match game.status() {
            "memorize" => {
                if self.mode == Mode::Bench {
                    game.tap(0.0, 0.0);
                } else if floor == 1 && game.memorize_left_ms() < 2500.0 {
                    self.shot("1-memorize");
                } else if floor >= 2 {
                    self.shot("6-next-floor-memorize");
                    self.done = true;
                }
            }
            "playing" => {
                let flipped: Vec<usize> = (0..game.cards.len()).filter(|&i| game.cards[i].state == "flipped").collect();
                let refused = self.refused.clone();
                let hidden = |g: &Game, i: usize| g.cards[i].state == "hidden" && !refused.contains(&i);
                if self.mode == Mode::Slice && game.matches_total == 1 && game.misses_total >= 1 && self.shot("4-first-match") {
                    return true;
                }
                if self.mode == Mode::Slice && game.misses_total >= 1 && self.missed_on_floor == floor && self.shot("3-after-miss") {
                    return true;
                }
                match flipped.as_slice() {
                    [] => {
                        // The deliberate miss: two hidden cards of different pairs, once per floor.
                        if self.mode == Mode::Slice && self.missed_on_floor != floor {
                            let first = (0..game.cards.len()).find(|&i| hidden(game, i));
                            if let Some(a) = first {
                                let key = game.cards[a].pair_key.clone();
                                if let Some(b) = (0..game.cards.len()).find(|&i| hidden(game, i) && game.cards[i].pair_key != key) {
                                    if self.tap_card(game, a) {
                                        self.missed_on_floor = floor;
                                        if game.status() == "playing" {
                                            self.tap_card(game, b);
                                        }
                                    }
                                    return false;
                                }
                            }
                        }
                        if let Some(a) = (0..game.cards.len()).find(|&i| hidden(game, i)) {
                            self.tap_card(game, a);
                        }
                    }
                    [a] => {
                        let key = game.cards[*a].pair_key.clone();
                        let partner = (0..game.cards.len()).find(|&i| hidden(game, i) && game.cards[i].pair_key == key);
                        if let Some(b) = partner.or_else(|| (0..game.cards.len()).find(|&i| hidden(game, i))) {
                            self.tap_card(game, b);
                        }
                    }
                    _ => {}
                }
            }
            // The bench stays on its board (every card face up) so each frame draws the same card count.
            "levelComplete" if self.mode == Mode::Bench => {}
            "levelComplete" => {
                if !self.shot("5-floor-clear") {
                    game.tap(0.0, 0.0);
                }
            }
            _ => {
                game.tap(0.0, 0.0);
            }
        }
        false
    }
}
