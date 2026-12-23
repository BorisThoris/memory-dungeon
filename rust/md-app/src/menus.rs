//! The menu pages' own state (which section is open, the settings draft) and what their buttons do. The pages draw from
//! the save (`md-platform`) and only name what was pressed; every change of the save goes through `Shell::keep`.

use crate::platform::{self, Pending};
use crate::shell::{Sheet, Shell};
use md_core::{CreateRunOptions, RunState};
use md_platform::model::Settings;
use md_platform::SaveData;
use md_ui::data::settings_text as text;
use md_ui::key_bindings::{self, RebindRefusal};
use md_ui::screens::{codex, collection, inventory, profile, settings, tutorial, Page};
use md_ui::{archive_model, settings_model, List, MenuPress, Press, Tr, Ui};

pub struct Menus {
    /// The settings page's changes, until they are saved or dropped.
    draft: Settings,
    section: &'static str,
    tab: &'static str,
    open: Option<List>,
    listening: Option<&'static str>,
    note: String,
    asking: bool,
    /// The Codex entry read in full.
    entry: Option<usize>,
}

impl Menus {
    pub fn new(save: &SaveData) -> Self {
        Menus { draft: save.settings.clone(), section: "", tab: "", open: None, listening: None, note: String::new(), asking: false, entry: None }
    }

    pub(crate) fn close_list(&mut self) {
        self.open = None;
    }

    /// Set for a page just opened.
    fn opened(&mut self, save: &SaveData) {
        *self = Menus::new(save);
    }
}

/// What the save asks of a new run: its settings, and the relics kept off the shelf.
pub fn run_options(save: &SaveData, seed: f64) -> CreateRunOptions {
    let settings = &save.settings;
    CreateRunOptions {
        run_seed: seed,
        game_mode: Some("endless".into()),
        echo_feedback_enabled: Some(settings.echo_feedback_enabled),
        wait_on_miss: settings.wait_on_miss,
        relic_bans: archive_model::bans(save),
        ..Default::default()
    }
}

/// A key's `KeyboardEvent.code`: winit names its keys after them, but for the Windows and Command keys.
pub fn key_code_name(key: winit::keyboard::PhysicalKey) -> String {
    match key {
        winit::keyboard::PhysicalKey::Code(code) => format!("{code:?}").replace("Super", "Meta"),
        _ => String::new(),
    }
}

fn action_name<'t>(tr: &'t Tr, action: &str) -> &'t str {
    text::KEY_ACTIONS.iter().find(|(id, ..)| *id == action).map_or("", |(_, name, _)| tr.t(name))
}

impl Shell {
    /// THE WIRING OF SAVES. Every change a menu makes to the save goes through here, and so does a save read from
    /// storage. Whoever wires `md_platform::platform` in reads the save into `Shell::new` and writes `self.save` here.
    pub fn keep(&mut self, change: impl FnOnce(&mut SaveData)) {
        change(&mut self.save);
        let reduce_motion = self.save.settings.reduce_motion;
        if let Some(game) = self.game.as_mut() {
            game.reduce_motion = reduce_motion;
        }
    }

    pub(crate) fn showing_list(&self) -> bool {
        self.menus.open == Some(List::Section)
    }

    pub fn load_save(&mut self, file: Pending<Vec<u8>>) {
        self.arriving = Some(file);
    }

    pub(crate) fn take_save(&mut self) {
        let Some(answer) = self.arriving.as_ref().and_then(|slot| slot.borrow_mut().take()) else { return };
        self.arriving = None;
        let read = answer.and_then(|bytes| {
            let text = String::from_utf8(bytes).map_err(|e| e.to_string())?;
            let value = md_platform::js::parse_json_text(&text).map_err(|e| e.to_string())?;
            SaveData::from_stored(&value).map_err(|e| format!("{e:?}"))
        });
        match read {
            Ok(save) => {
                self.best_score = save.best_score.0;
                self.last_floor = save.last_run_summary.as_ref().map(|run| run.highest_level.0 as u32);
                self.keep(|kept| *kept = save);
                self.menus.opened(&self.save);
            }
            Err(e) => platform::log(&format!("save: {e}")),
        }
    }

    pub fn settings(&self) -> &Settings {
        &self.save.settings
    }

    /// Opens a menu page over what is shown now.
    pub(crate) fn open_page(&mut self, sheet: Sheet) {
        self.menus.opened(&self.save);
        self.behind = self.sheet;
        self.open(sheet);
    }

    /// Draws the open menu page, if one is; returns how far it scrolls.
    pub(crate) fn draw_page(sheet: Sheet, practised: &[&str], menus: &Menus, save: &SaveData, tr: &Tr, ui: &mut Ui<Press>, run: Option<&RunState>, scroll: f32) -> Option<f32> {
        let listing = menus.open == Some(List::Section);
        let section = menus.section;
        match sheet {
            Sheet::Settings => {
                let page = settings::Settings {
                    draft: &menus.draft,
                    dirty: menus.draft != save.settings,
                    in_run: run.is_some(),
                    category: menus.section,
                    tab: menus.tab,
                    open: menus.open,
                    listening: menus.listening,
                    note: &menus.note,
                    asking: menus.asking,
                    version: text::VERSION,
                    scroll,
                };
                Some(settings::draw(ui, tr, &page))
            }
            Sheet::Page(page) => Some(match page {
                Page::Codex => codex::draw(ui, tr, &codex::Codex { section, entry: menus.entry, listing, scroll }),
                Page::Collection => collection::draw(ui, tr, &collection::Collection { save, section, listing, scroll }),
                Page::Profile => profile::draw(ui, tr, &profile::Profile { save, section, listing, scroll }),
                Page::Inventory => inventory::draw(ui, tr, run, scroll),
                Page::Tutorial => tutorial::draw_lessons(ui, tr, section, practised, listing, scroll),
            }),
            _ => None,
        }
    }

    pub(crate) fn show_section(&mut self, id: &'static str) {
        self.menus.section = id;
    }

    /// Escape or Back on a menu page: closes what is open on it first, then asks about a draft, then leaves.
    pub(crate) fn leave_page(&mut self) {
        if self.lesson.is_some() {
            return self.leave_lesson();
        }
        let menus = &mut self.menus;
        if menus.listening.take().is_some() {
            menus.note.clear();
        } else if menus.open.take().is_some() || std::mem::take(&mut menus.asking) {
            self.focus = None;
        } else if menus.entry.take().is_some() {
            self.focus = None;
            self.scroll = 0.0;
        } else if self.sheet == Sheet::Settings && menus.draft != self.save.settings {
            menus.asking = true;
            self.focus = None;
        } else {
            self.open(self.behind);
        }
    }

    pub(crate) fn menu_press(&mut self, press: MenuPress) {
        let menus = &mut self.menus;
        // A press on anything else puts an open list away, and stops waiting for a key.
        let open = menus.open.take();
        let waiting = menus.listening.take();
        match press {
            MenuPress::Section(id) => {
                menus.section = id;
                menus.entry = None;
                menus.tab = "";
                menus.note.clear();
                self.scroll = 0.0;
                if open.is_some() {
                    self.focus = None;
                }
            }
            MenuPress::Tab(id) => {
                menus.tab = id;
                menus.note.clear();
                self.scroll = 0.0;
            }
            MenuPress::Open(list) => {
                menus.open = (open != Some(list)).then_some(list);
                if list == List::Section {
                    self.scroll = 0.0;
                }
            }
            MenuPress::Toggle(key) => settings_model::toggle(&mut menus.draft, key),
            MenuPress::Choose(..) | MenuPress::Slide(_) => {}
            MenuPress::Rebind(action) => {
                menus.note = if waiting == Some(action) { String::new() } else { self.tr.t(text::KEYS_LISTENING_HINT).into() };
                menus.listening = (waiting != Some(action)).then_some(action);
            }
            MenuPress::ResetKeys => {
                menus.note.clear();
                menus.draft.key_bindings = key_bindings::default_key_bindings();
            }
            MenuPress::ResetSettings => {
                let defaults = SaveData::default_save().settings;
                menus.draft = defaults.clone();
                self.keep(|save| save.settings = defaults);
            }
            MenuPress::SaveSettings => {
                let draft = menus.draft.clone();
                let leaving = std::mem::take(&mut menus.asking);
                self.keep(|save| save.settings = draft);
                if leaving {
                    self.open(self.behind);
                }
            }
            MenuPress::Entry(entry) => {
                menus.entry = entry;
                self.scroll = 0.0;
                self.focus = None;
            }
            MenuPress::Lesson(id) => self.begin_lesson(id),
            MenuPress::LessonNext => self.next_step(),
            MenuPress::Wear(id) => self.keep(|save| archive_model::wear(save, id)),
            MenuPress::Ban(id) => self.keep(|save| archive_model::toggle_ban(save, id)),
            MenuPress::Record(open) => {
                self.record = open;
                self.scroll = 0.0;
                self.focus = None;
            }
            MenuPress::LeaveCamp(_) => self.leaving = None,
            MenuPress::DiscardSettings => self.open(self.behind),
            MenuPress::KeepEditing => {
                menus.asking = false;
                self.focus = None;
            }
        }
    }

    /// A slider pressed or dragged at this share of its thread.
    pub(crate) fn slide(&mut self, key: &'static str, share: f32) {
        settings_model::slide_to(&mut self.menus.draft, key, share as f64);
    }

    pub(crate) fn nudge(&mut self, key: &'static str, steps: f32) {
        settings_model::nudge(&mut self.menus.draft, key, steps as f64);
    }

    /// A key by its place on the keyboard; true when it was taken here: a new binding, or in a run a tool or the pause.
    pub fn key_code(&mut self, code: &str) -> bool {
        if let Some(action) = self.menus.listening {
            if code == "Escape" {
                self.leave_page();
                return true;
            }
            let (menus, tr) = (&mut self.menus, &self.tr);
            let (key, name) = (key_bindings::key_code_label(code), action_name(tr, action));
            menus.note = match key_bindings::rebind_key(&menus.draft.key_bindings, action, code) {
                Ok(bindings) => {
                    menus.draft.key_bindings = bindings;
                    menus.listening = None;
                    tr.f(text::KEYS_SAVED, &[name, &key])
                }
                Err(RebindRefusal::Taken(holder)) => {
                    let holder = action_name(tr, holder);
                    tr.f(text::KEYS_TAKEN, &[&key, holder, holder])
                }
                Err(RebindRefusal::Reserved) => tr.f(text::KEYS_RESERVED, &[&key]),
            };
            return true;
        }
        let Some(game) = self.game.as_ref().filter(|_| self.lesson.is_none()) else { return false };
        let bindings = &self.save.settings.key_bindings;
        if key_bindings::key_matches_action(bindings, "pause", code) && matches!(self.sheet, Sheet::None | Sheet::Pause) {
            self.press(if self.sheet == Sheet::Pause { Press::Resume } else { Press::Pause });
            return true;
        }
        let tool = key_bindings::tool_slot_for_code(bindings, code).and_then(|slot| game.hud.tools.get(slot));
        match tool.filter(|view| self.sheet == Sheet::None && view.enabled).map(|view| view.tool) {
            Some(tool) => {
                self.press(Press::Tool(tool));
                true
            }
            None => false,
        }
    }
}
