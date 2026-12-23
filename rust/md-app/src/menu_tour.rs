//! The test player's walk through the menu pages, before its run: what it presses, in order, and where it stops for a
//! picture. It presses what a person would see: a button out of sight is scrolled to, a section on a phone is opened from
//! its list.

use crate::shell::Shell;
use md_ui::{List, MenuPress, Press};
use std::collections::VecDeque;

pub enum Step {
    Press(Press),
    Shot(&'static str),
    /// Scrolls the page to its end.
    End,
}

fn menu(press: MenuPress) -> Step {
    Step::Press(Press::Menu(press))
}

pub fn steps() -> VecDeque<Step> {
    use MenuPress::*;
    let section = |id| menu(Section(id));
    let mut steps = VecDeque::from([
        Step::Press(Press::Settings),
        section("gameplay"),
        Step::Shot("02-settings-gameplay"),
        section("controls"),
        Step::Shot("02-settings-input"),
        menu(Tab("keys")),
        menu(Rebind("pause")),
        Step::Shot("02-settings-keys"),
        section("audio"),
        Step::Shot("02-settings-audio"),
        section("video"),
        menu(Open(List::Language)),
        Step::Shot("02-settings-language"),
        section("about"),
        Step::Shot("02-settings-about"),
        menu(Tab("credits")),
        Step::End,
        Step::Shot("02-settings-credits"),
        section("accessibility"),
        Step::Shot("02-settings-accessibility"),
        menu(Toggle("highContrast")),
        menu(Toggle("largerText")),
        menu(SaveSettings),
        Step::Shot("02-settings-contrast"),
        menu(Toggle("highContrast")),
        menu(Toggle("largerText")),
        Step::Press(Press::Back),
        Step::Shot("02-settings-unsaved"),
        menu(SaveSettings),
    ]);
    steps.push_back(Step::Shot("02-menu-again"));
    steps
}

/// Does the next step when it can; the name of a picture to take, if that was it.
pub fn walk(steps: &mut VecDeque<Step>, shell: &mut Shell) -> Option<&'static str> {
    match steps.front()? {
        Step::Shot(name) => {
            let name = *name;
            steps.pop_front();
            return Some(name);
        }
        Step::End => shell.scroll_to_end(),
        Step::Press(press) => {
            if !shell.click_on(|p| p == press) {
                // A phone keeps the sections in a list.
                let in_list = matches!(press, Press::Menu(MenuPress::Section(_)));
                if in_list && !shell.showing_list() {
                    shell.click_on(|p| *p == Press::Menu(MenuPress::Open(List::Section)));
                }
                return None;
            }
        }
    }
    steps.pop_front();
    None
}
