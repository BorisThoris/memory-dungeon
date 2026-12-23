//! The menu pages' own state (which section is open, the settings draft) and what their buttons do. The pages draw from
//! the save (`md-platform`) and only name what was pressed; every change of the save goes through `Shell::change_save`.

use crate::platform::{self, Pending};
use crate::shell::{Sheet, Shell};
use crate::run_setup::{daily_date_key_utc, parse_share_key, weekly_week_key_utc, ClassicSetup, RunSetup};
use md_core::RunState;
use md_platform::model::Settings;
use md_platform::SaveData;
use md_ui::data::settings_text as text;
use md_ui::key_bindings::{self, RebindRefusal};
use md_ui::screens::{codex, collection, inventory, path, profile, settings, tutorial, Page};
use md_ui::{archive_model, settings_model, List, MenuPress, Press, Tr, Ui};

pub struct Menus {
    /// The settings page's changes, until they are saved or dropped.
    pub(crate) draft: Settings,
    pub(crate) section: &'static str,
    pub(crate) tab: &'static str,
    open: Option<List>,
    listening: Option<&'static str>,
    note: String,
    asking: bool,
    /// The Codex entry read in full.
    entry: Option<usize>,
    /// The run being set up, and the field for a run's key.
    setup: ClassicSetup,
    key: path::KeyField,
    /// When the page opened, and the day and the week that was.
    now_ms: f64,
    trials: [String; 2],
    /// A key on its way to the clipboard; the last one that was, and whether it got there; a text on its way from it.
    copying: Option<(String, Pending<()>)>,
    copied: Option<(String, bool)>,
    pasting: Option<Pending<String>>,
}

/// More than any run's key, with a little text around it.
const KEY_FIELD_LETTERS: usize = 200;

impl Menus {
    pub fn new(save: &SaveData) -> Self {
        let now_ms = platform::unix_ms();
        Menus {
            draft: save.settings.clone(),
            section: "",
            tab: "",
            open: None,
            listening: None,
            note: String::new(),
            asking: false,
            entry: None,
            setup: ClassicSetup::default(),
            key: path::KeyField::default(),
            now_ms,
            trials: [daily_date_key_utc(now_ms), weekly_week_key_utc(now_ms)],
            copying: None,
            copied: None,
            pasting: None,
        }
    }

    /// Whether this key was copied, if it was tried.
    pub(crate) fn copied(&self, key: Option<&str>) -> Option<bool> {
        self.copied.as_ref().filter(|(done, _)| Some(done.as_str()) == key).map(|(_, done)| *done)
    }

    fn type_text(&mut self, text: &str) {
        let room = KEY_FIELD_LETTERS.saturating_sub(self.key.text.chars().count());
        self.key.text.extend(text.chars().filter(|c| !c.is_control()).take(room));
        self.key.refused = false;
    }

    pub(crate) fn close_list(&mut self) {
        self.open = None;
    }

    /// Set for a page just opened.
    fn opened(&mut self, save: &SaveData) {
        *self = Menus::new(save);
    }
}

/// A key's `KeyboardEvent.code`: winit names its keys after them, but for the Windows and Command keys.
pub fn key_code_name(key: winit::keyboard::PhysicalKey) -> String {
    match key {
        winit::keyboard::PhysicalKey::Code(code) => format!("{code:?}").replace("Super", "Meta"),
        _ => String::new(),
    }
}

pub(crate) fn action_name<'t>(tr: &'t Tr, action: &str) -> &'t str {
    text::KEY_ACTIONS.iter().find(|(id, ..)| *id == action).map_or("", |(_, name, _)| tr.t(name))
}

impl Shell {
    /// Every change a menu makes to the save goes through here, and is stored. What a run is played with is read when it
    /// starts (`applyRunSettings`); only the sound and Reduce Motion follow at once.
    pub fn change_save(&mut self, change: impl FnOnce(&mut SaveData)) {
        // The change goes onto the profile on disk, not onto one it has replaced.
        if self.keeper.look_at_disk() {
            self.adopt_save();
        }
        change(&mut self.save);
        self.keeper.put_save(&self.save);
        self.apply_sound_settings();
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
                self.change_save(|kept| *kept = save);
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
                Page::Path => path::draw(ui, tr, &path::Path { save, section, listing, scroll, setup: &menus.setup, key: &menus.key, now_ms: menus.now_ms }),
                Page::Codex => codex::draw(ui, tr, &codex::Codex { section, entry: menus.entry, listing, scroll }),
                Page::Collection => collection::draw(ui, tr, &collection::Collection { save, section, listing, scroll }),
                Page::Profile => profile::draw(ui, tr, &profile::Profile { save, section, listing, scroll, copied: menus.copied.as_ref().map(|(key, done)| (key.as_str(), *done)), trials: [&menus.trials[0], &menus.trials[1]] }),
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
        if std::mem::take(&mut menus.key.typing) {
            self.focus = None;
        } else if menus.listening.take().is_some() {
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
        menus.key.typing = false;
        match press {
            MenuPress::Pick(pick) => path::pick(&mut menus.setup, &self.save, pick),
            MenuPress::TypeKey => menus.key.typing = true,
            MenuPress::PlayKey => self.play_key(),
            MenuPress::Copy(key) => {
                let done = platform::copy_text(&key);
                menus.copying = Some((key, done));
            }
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
                self.change_save(|save| save.settings = defaults);
            }
            MenuPress::SaveSettings => {
                let draft = menus.draft.clone();
                let leaving = std::mem::take(&mut menus.asking);
                self.change_save(|save| save.settings = draft);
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
            MenuPress::Wear(id) => self.change_save(|save| archive_model::wear(save, id)),
            MenuPress::Ban(id) => self.change_save(|save| archive_model::toggle_ban(save, id)),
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

    /// Plays the run whose key is in the field, or says that it cannot.
    fn play_key(&mut self) {
        let key = parse_share_key(&self.menus.key.text).filter(|key| md_core::SUPPORTED_RULES.contains(&(key.rules_version as u32)));
        self.menus.key.refused = key.is_none();
        if let Some(key) = key {
            self.ask_for_run(RunSetup::Shared(key), None);
        }
    }

    /// A key pressed while the field is typed into; true when the field took it.
    pub fn type_key(&mut self, key: &winit::keyboard::Key) -> bool {
        use winit::keyboard::{Key, NamedKey};
        // A run started from the page leaves the field behind.
        if !self.menus.key.typing || self.sheet != Sheet::Page(Page::Path) {
            return false;
        }
        match key {
            Key::Character(letter) if self.command_held => {
                if letter.eq_ignore_ascii_case("v") {
                    self.menus.pasting = Some(platform::paste_text());
                }
            }
            Key::Character(letters) => self.menus.type_text(letters),
            Key::Named(NamedKey::Space) => self.menus.type_text(" "),
            Key::Named(NamedKey::Backspace) => {
                self.menus.key.text.pop();
                self.menus.key.refused = false;
            }
            Key::Named(NamedKey::Enter) => self.press(Press::Menu(MenuPress::PlayKey)),
            Key::Named(NamedKey::Escape) => self.leave_page(),
            // An arrow leaves the field for the next thing on the page.
            Key::Named(NamedKey::ArrowUp | NamedKey::ArrowDown) => {
                self.menus.key.typing = false;
                return false;
            }
            _ => {}
        }
        true
    }

    /// For the test player: these words into the field.
    pub(crate) fn fill_key(&mut self, text: &str) {
        self.menus.key.text.clear();
        self.menus.type_text(text);
    }

    pub(crate) fn take_clipboard(&mut self) {
        let menus = &mut self.menus;
        if let Some(text) = menus.pasting.as_ref().and_then(|slot| slot.borrow_mut().take()) {
            menus.pasting = None;
            match text {
                Ok(text) => menus.type_text(&text),
                Err(e) => platform::log(&format!("paste: {e}")),
            }
        }
        if let Some(done) = menus.copying.as_ref().and_then(|(_, slot)| slot.borrow_mut().take()) {
            menus.copied = menus.copying.take().map(|(key, _)| (key, done.is_ok()));
            if let Err(e) = done {
                platform::log(&format!("copy: {e}"));
            }
        }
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
