//! The test player's walk through the menu pages, before its run: what it presses, in order, and where it stops for a
//! picture. It presses what a person would see: a button out of sight is scrolled to, a section on a phone is opened from
//! its list.

use crate::shell::{Key, Shell};
use md_ui::screens::{Page, Pick as Choice};
use md_ui::{List, MenuPress, Press};
use std::collections::VecDeque;

pub enum Step {
    Press(Press),
    Shot(&'static str),
    /// Turns this many of a lesson's cards, going on through its steps.
    Practise(usize),
    /// Fills the field for a run's key.
    Type(&'static str),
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
    let open = |page| Step::Press(Press::Open(page));
    steps.extend([
        open(Page::Codex),
        Step::Shot("02-codex"),
        section("mutators"),
        Step::End,
        Step::Shot("02-codex-mutators"),
        section("scoring"),
        menu(Entry(Some(0))),
        Step::Shot("02-codex-entry"),
        Step::Press(Press::Back),
        Step::Press(Press::Back),
        open(Page::Collection),
        Step::Shot("02-collection"),
        section("cosmetics"),
        Step::Shot("02-collection-cosmetics"),
        section("relics"),
        menu(Ban("deep_pockets")),
        Step::Shot("02-collection-relics"),
        menu(Ban("deep_pockets")),
        Step::Press(Press::Back),
        open(Page::Profile),
        Step::Shot("02-profile"),
        section("runs"),
        Step::Shot("02-profile-runs"),
        section("trends"),
        Step::End,
        Step::Shot("02-profile-trends"),
        Step::Press(Press::Back),
        open(Page::Inventory),
        Step::Shot("02-inventory-empty"),
        Step::Press(Press::Back),
        open(Page::Tutorial),
        Step::Shot("02-tutorial"),
        section("Combinations"),
        Step::Shot("02-tutorial-combinations"),
        menu(Lesson("steam")),
        Step::Shot("02-lesson"),
        Step::Practise(1),
        Step::Shot("02-lesson-second"),
        Step::Practise(5),
        Step::Shot("02-lesson-result"),
        menu(LessonNext),
        Step::Shot("02-lesson-done"),
        menu(LessonNext),
        Step::Shot("02-tutorial-practised"),
        Step::Press(Press::Back),
    ]);
    steps.extend(path_steps());
    steps
}

/// The ways to start a run, up to the start.
pub fn path_steps() -> Vec<Step> {
    use MenuPress::*;
    let section = |id| menu(Section(id));
    vec![
        Step::Press(Press::Open(Page::Path)),
        Step::Shot("14-path"),
        Step::Type("md1:wild:127:b1"),
        menu(TypeKey),
        menu(PlayKey),
        Step::End,
        Step::Shot("14-path-end"),
        section("setup"),
        Step::Shot("15-setup"),
        menu(Pick(Choice::Kit("gilded"))),
        menu(Pick(Choice::Depth(1))),
        menu(Pick(Choice::Depth(2))),
        menu(Pick(Choice::Scholar)),
        menu(Pick(Choice::Calm)),
        Step::Shot("15-setup-chosen"),
        Step::End,
        Step::Shot("15-setup-end"),
        section("challenges"),
        Step::Shot("16-challenges"),
        section("runs"),
    ]
}

/// Does the next step when it can; the name of a picture to take, if that was it.
pub fn walk(steps: &mut VecDeque<Step>, shell: &mut Shell) -> Option<&'static str> {
    match steps.front()? {
        Step::Shot(name) => {
            let name = *name;
            steps.pop_front();
            return Some(name);
        }
        Step::Practise(left) => {
            let left = *left;
            let turning = shell.offers_lesson_card();
            if left > 0 && (turning || shell.offers(|p| *p == Press::Menu(MenuPress::LessonNext))) {
                shell.key(Key::Enter);
                steps[0] = Step::Practise(left - usize::from(turning));
            }
            if left > 0 || !(turning || shell.offers(|p| *p == Press::Menu(MenuPress::LessonNext))) {
                return None;
            }
        }
        Step::Type(text) => shell.fill_key(text),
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
