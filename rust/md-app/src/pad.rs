//! The gamepad (`gamepad-input.ts`, `useGamepadNavigation.ts`): what the pad in the player's hand asks for, once a press,
//! and again while a direction is held. What each does on screen is `shell/steer.rs`.

use gilrs::{Axis, Button, Gamepad, Gilrs};

/// A worn stick rests at 0.2; a direction takes most of the way (`GAMEPAD_STICK_DEADZONE`).
const STICK: f32 = 0.55;
/// How long a direction is held before it repeats, and how often then.
const REPEAT_AFTER_MS: f64 = 420.0;
const REPEAT_EVERY_MS: f64 = 130.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ask {
    Up,
    Down,
    Left,
    Right,
    /// A.
    Confirm,
    /// B.
    Back,
    /// Menu (Start).
    Pause,
    /// The bumpers: the control before or after this one.
    Previous,
    Next,
}

/// What is held now. The d-pad and the left stick are the same asks; `down(button)` and the stick (right and up positive).
fn held(down: impl Fn(Button) -> bool, (x, y): (f32, f32)) -> Vec<Ask> {
    let mut asks = Vec::new();
    let mut ask = |on: bool, what: Ask| {
        if on {
            asks.push(what);
        }
    };
    ask(down(Button::DPadUp) || y >= STICK, Ask::Up);
    ask(down(Button::DPadDown) || y <= -STICK, Ask::Down);
    ask(down(Button::DPadLeft) || x <= -STICK, Ask::Left);
    ask(down(Button::DPadRight) || x >= STICK, Ask::Right);
    ask(down(Button::South), Ask::Confirm);
    ask(down(Button::East), Ask::Back);
    ask(down(Button::Start), Ask::Pause);
    ask(down(Button::LeftTrigger), Ask::Previous);
    ask(down(Button::RightTrigger), Ask::Next);
    asks
}

/// Each held ask and when it may fire again. One let go is forgotten, so two quick taps are two moves.
#[derive(Default)]
struct Repeat(Vec<(Ask, f64)>);

impl Repeat {
    fn step(&mut self, held: &[Ask], now: f64) -> Vec<Ask> {
        let mut fired = Vec::new();
        let next = held.iter().map(|&ask| {
            let due = self.0.iter().find(|(a, _)| *a == ask).map(|(_, due)| *due);
            let repeats = matches!(ask, Ask::Up | Ask::Down | Ask::Left | Ask::Right);
            let wait = if due.is_some() { REPEAT_EVERY_MS } else if repeats { REPEAT_AFTER_MS } else { f64::INFINITY };
            match due {
                Some(due) if now < due => (ask, due),
                _ => {
                    fired.push(ask);
                    (ask, now + wait)
                }
            }
        });
        self.0 = next.collect();
        fired
    }
}

pub struct Pad {
    gilrs: Option<Gilrs>,
    repeat: Repeat,
    /// The window is behind another: the pad is for whatever is in front.
    pub away: bool,
}

impl Pad {
    pub fn new() -> Self {
        let gilrs = Gilrs::new().map_err(|e| crate::platform::log(&format!("no gamepads: {e}"))).ok();
        Pad { gilrs, repeat: Repeat::default(), away: false }
    }

    /// What the pad asks for this frame. The first pad with anything held is the one being played with.
    pub fn poll(&mut self, now: f64) -> Vec<Ask> {
        let Some(gilrs) = self.gilrs.as_mut() else { return Vec::new() };
        // Reading the events is what brings the pads' state up to date.
        while gilrs.next_event().is_some() {}
        let of = |pad: Gamepad| held(|button| pad.is_pressed(button), (pad.value(Axis::LeftStickX), pad.value(Axis::LeftStickY)));
        let asks = gilrs.gamepads().map(|(_, pad)| of(pad)).find(|asks| !asks.is_empty()).unwrap_or_default();
        // A press made elsewhere is still held when the window comes back: it is stepped, and dropped.
        let fired = self.repeat.step(&asks, now);
        if self.away { Vec::new() } else { fired }
    }
}

impl Default for Pad {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stick_and_the_d_pad_ask_the_same_and_a_resting_stick_asks_nothing() {
        assert_eq!(held(|b| b == Button::DPadUp, (0.0, 0.0)), [Ask::Up]);
        assert_eq!(held(|_| false, (0.0, 0.9)), [Ask::Up]);
        assert_eq!(held(|_| false, (0.2, -0.5)), []);
        assert_eq!(held(|b| b == Button::RightTrigger, (-1.0, 0.0)), [Ask::Left, Ask::Next]);
    }

    #[test]
    fn a_direction_repeats_while_held_and_a_button_does_not() {
        let mut repeat = Repeat::default();
        let mut at = |held: &[Ask], now| repeat.step(held, now).len();
        assert_eq!([at(&[Ask::Down], 0.0), at(&[Ask::Down], 400.0), at(&[Ask::Down], 420.0), at(&[Ask::Down], 500.0), at(&[Ask::Down], 550.0)], [1, 0, 1, 0, 1]);
        assert_eq!([at(&[], 560.0), at(&[Ask::Down], 570.0)], [0, 1]);
        assert_eq!([at(&[Ask::Confirm], 600.0), at(&[Ask::Confirm], 9000.0)], [1, 0]);
    }
}
