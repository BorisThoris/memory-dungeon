//! Moving the focus without a pointer: the arrow keys' and the pad's steps, what the pad's buttons do, and keeping the
//! focus on its card or button while the board changes under it.

use super::{Key, Sheet, Shell, Target};
use crate::pad::Ask;
use md_ui::ui::{step_focus, Hit};
use md_ui::Press;

/// How much of the window one push scrolls: about three quarters of the shelf in it (`SCROLL_PAGE_SHARE`).
const PAGE: f32 = 0.5;

/// A sheet's own ground takes presses but is no button: the focus passes over it.
fn stops(hits: &[Hit<Target>]) -> Vec<usize> {
    (0..hits.len()).filter(|&i| hits[i].press != Target::Button(Press::Nothing)).collect()
}

impl Shell {
    /// The focus goes to the nearest pressable on that side.
    pub(super) fn step(&mut self, dx: f32, dy: f32) {
        let stops = stops(&self.hits);
        let hits: Vec<_> = stops.iter().map(|&i| self.hits[i].clone()).collect();
        let from = self.focus.and_then(|f| stops.iter().position(|&i| i == f));
        let next = step_focus(&hits, from, dx, dy);
        if self.sheet == Sheet::Store && from.is_some() && dy != 0.0 {
            // The shelf scrolls before the focus leaves it: Descend stands under everything on it.
            let leaves = next == from || next.is_some_and(|i| hits[i].press == Target::Button(Press::Descend));
            let room = if dy > 0.0 { self.scroll_max - self.scroll } else { self.scroll };
            if leaves && room > 1.0 {
                return self.scroll_page(dy);
            }
        }
        self.focus = next.map(|i| stops[i]);
    }

    /// Scrolls the stop most of what it shows, down or up.
    pub(super) fn scroll_page(&mut self, down: f32) {
        let shown = self.hits.iter().map(|h| h.rect.bottom()).fold(0.0, f32::max);
        self.wheel(-down.signum() * shown * PAGE);
    }

    /// The next control in the order they are drawn, round and round. The board is one of them (its first card): the
    /// bumpers go from a card straight to the tools and back.
    fn step_in_order(&mut self, by: isize) {
        let board = |i: usize| matches!(self.hits[i].press, Target::Card(_));
        let mut stops = stops(&self.hits);
        let first_card = stops.iter().copied().find(|&i| board(i));
        stops.retain(|&i| !board(i) || Some(i) == first_card);
        if stops.is_empty() {
            return;
        }
        let here = self.focus.and_then(|f| stops.iter().position(|&i| i == f || (board(f) && Some(i) == first_card)));
        let count = stops.len() as isize;
        let to = here.map_or(if by > 0 { 0 } else { count - 1 }, |at| (at as isize + by).rem_euclid(count));
        self.focus = Some(stops[to as usize]);
    }

    /// What the pad asked for (`applyGamepadAction`).
    pub fn pad(&mut self, ask: Ask) {
        self.pointer = None;
        match ask {
            Ask::Up => self.key(Key::Move(0.0, -1.0)),
            Ask::Down => self.key(Key::Move(0.0, 1.0)),
            Ask::Left => self.key(Key::Move(-1.0, 0.0)),
            Ask::Right => self.key(Key::Move(1.0, 0.0)),
            Ask::Previous => self.step_in_order(-1),
            Ask::Next => self.step_in_order(1),
            // On nothing, A takes hold of the screen's first control; in the study it starts the floor.
            Ask::Confirm => {
                let studying = self.sheet == Sheet::None && self.game.as_ref().is_some_and(|g| g.status() == "memorize");
                if self.focus.is_some() || studying {
                    self.key(Key::Enter);
                } else {
                    self.step(0.0, 1.0);
                }
            }
            // B puts a tool in hand away before it pauses.
            Ask::Back => match self.game.as_ref().and_then(|g| g.armed).filter(|_| self.sheet == Sheet::None) {
                Some(tool) => self.press(Press::Tool(tool)),
                None => self.key(Key::Escape),
            },
            Ask::Pause if matches!(self.sheet, Sheet::None | Sheet::Pause) => self.key(Key::Escape),
            Ask::Pause => {}
        }
    }

    /// After the screen is drawn: the focus stays with what it was on, or goes to the nearest thing to where that was.
    pub(super) fn keep_focus(&mut self, was: Option<Hit<Target>>) {
        let (Some(focus), Some(was)) = (self.focus, was) else { return };
        if self.hits.get(focus).is_some_and(|h| h.press == was.press) {
            return;
        }
        let far = |h: &Hit<Target>| (h.rect.cx() - was.rect.cx()).hypot(h.rect.cy() - was.rect.cy());
        let same = self.hits.iter().position(|h| h.press == was.press);
        self.focus = same.or_else(|| stops(&self.hits).into_iter().min_by(|&a, &b| far(&self.hits[a]).total_cmp(&far(&self.hits[b]))));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::keeper::Keeper;
    use md_ui::ui::Rect;
    use md_ui::Tool;

    fn shell(presses: &[Target]) -> Shell {
        let hits = presses.iter().enumerate().map(|(i, press)| Hit { rect: Rect::new(i as f32 * 20.0, 0.0, 10.0, 10.0), press: press.clone() });
        let mut shell = Shell::new(md_ui::Fonts::empty(), Keeper::in_memory(), Some(1.0));
        shell.hits = hits.collect();
        shell
    }

    #[test]
    fn the_bumpers_go_from_the_board_to_the_tools_and_round() {
        let peek = Target::Button(Press::Tool(Tool::Peek));
        let mut shell = shell(&[Target::Card(0), Target::Card(1), peek, Target::Button(Press::Pause)]);
        shell.focus = Some(1);
        let mut seen = Vec::new();
        for ask in [Ask::Next, Ask::Next, Ask::Next, Ask::Previous] {
            shell.pad(ask);
            seen.push(shell.focus);
        }
        assert_eq!(seen, [Some(2), Some(3), Some(0), Some(3)]);
    }

    #[test]
    fn the_focus_stays_on_its_card_when_others_leave_the_board() {
        let mut shell = shell(&[Target::Card(0), Target::Card(1), Target::Card(2)]);
        shell.focus = Some(2);
        let was = shell.hits.get(2).cloned();
        shell.hits.remove(0);
        shell.keep_focus(was.clone());
        assert_eq!(shell.focus, Some(1));
        shell.hits.remove(1);
        shell.keep_focus(was);
        assert_eq!(shell.focus, Some(0));
    }
}
