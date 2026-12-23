//! The menu pages' own state (which section is open, the settings draft) and what their buttons do. The pages draw from
//! the save (`md-platform`) and only name what was pressed; every change of the save goes through `Shell::keep`.

use crate::platform::{self, Pending};
use crate::shell::{Sheet, Shell};
use md_core::CreateRunOptions;
use md_platform::model::Settings;
use md_platform::SaveData;
use md_ui::data::settings_text as text;
use md_ui::key_bindings::{self, RebindRefusal};
use md_ui::screens::settings;
use md_ui::{settings_model, List, MenuPress, Press, Tr, Ui};

pub struct Menus {
    /// The settings page's changes, until they are saved or dropped.
    draft: Settings,
    section: &'static str,
    tab: &'static str,
    open: Option<List>,
    listening: Option<&'static str>,
    note: String,
    asking: bool,
}

impl Menus {
    pub fn new(save: &SaveData) -> Self {
        Menus { draft: save.settings.clone(), section: "", tab: "", open: None, listening: None, note: String::new(), asking: false }
    }

    pub(crate) fn close_list(&mut self) {
        self.open = None;
    }

    /// Set for a page just opened.
    fn opened(&mut self, save: &SaveData) {
        *self = Menus::new(save);
    }
}

/// What the settings ask of a new run.
pub fn run_options(settings: &Settings, seed: f64) -> CreateRunOptions {
    CreateRunOptions {
        run_seed: seed,
        game_mode: Some("endless".into()),
        echo_feedback_enabled: Some(settings.echo_feedback_enabled),
        wait_on_miss: settings.wait_on_miss,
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
    pub(crate) fn draw_page(sheet: Sheet, menus: &Menus, save: &SaveData, tr: &Tr, ui: &mut Ui<Press>, in_run: bool, scroll: f32) -> Option<f32> {
        match sheet {
            Sheet::Settings => {
                let page = settings::Settings {
                    draft: &menus.draft,
                    dirty: menus.draft != save.settings,
                    in_run,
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
            _ => None,
        }
    }

    /// Escape or Back on a menu page: closes what is open on it first, then asks about a draft, then leaves.
    pub(crate) fn leave_page(&mut self) {
        let menus = &mut self.menus;
        if menus.listening.take().is_some() {
            menus.note.clear();
        } else if menus.open.take().is_some() || std::mem::take(&mut menus.asking) {
            self.focus = None;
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
        let Some(game) = self.game.as_ref() else { return false };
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
