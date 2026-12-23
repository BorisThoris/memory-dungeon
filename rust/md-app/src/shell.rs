//! What is on screen: the menu, a run, and the sheet over it. It draws them with md-ui, and plays what is pressed.

use crate::game::Game;
use crate::keeper::Keeper;
use crate::menus::Menus;
use crate::platform::{self, Pending};
use crate::sound::Sound;
use crate::tutorial::Session;
use crate::run_setup::{parse_share_key, restart_setup, start_run, RunSetup};
use md_core::store_offer_rules::{relic_title, stop_reroll_price, store_offer};
use md_core::Action;
use md_platform::SaveData;
use md_render::UiInstance;
use md_ui::screens::{menu, results, run, store, tutorial, MenuPress, Page, Press};
use md_ui::ui::{Hit, Rect};
use md_ui::{Fonts, Tr, Ui};

pub mod speak;
mod steer;

/// Two taps this close together start a floor early.
const DOUBLE_TAP_MS: f64 = 420.0;
/// A finger that moved further than this was scrolling, not pressing (design px).
const DRAG_SLACK: f32 = 9.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Sheet {
    None,
    Settings,
    Pause,
    Clear,
    /// The Warden felled: the win, or on into Endless.
    Warden,
    Store,
    Results,
    Page(Page),
}

/// What a press lands on: a button, or a card of the board.
#[derive(Clone, Debug, PartialEq)]
pub enum Target {
    Button(Press),
    Card(usize),
}

#[derive(Clone, Copy, Debug)]
pub enum Key {
    Move(f32, f32),
    Enter,
    Escape,
}

pub struct Shell {
    pub fonts: Fonts,
    pub game: Option<Game>,
    pub sheet: Sheet,
    pub keeper: Keeper,
    /// The last floor and the kept run the menu speaks of, read when the menu opens.
    waiting: Option<crate::keeper::Waiting>,
    /// The status and floor the run was last kept at.
    kept_at: (String, u32),
    /// The volumes are set with `sound.set(key, value)`, by their keys in the save.
    pub sound: Sound,
    /// A run was asked for this long ago (ms), on this seed if one was named, and today's music is still being made.
    pub holding: Option<(f64, RunSetup, Option<f64>)>,
    /// `keeper.save` as the pages read it: changed through `change_save` (`menus.rs`), read again when a run is recorded.
    pub(crate) save: SaveData,
    pub(crate) menus: Menus,
    /// A save on its way (`--save`).
    pub(crate) arriving: Option<Pending<Vec<u8>>>,
    pub(crate) tr: Tr,
    /// A catalog on its way, and the language it is for.
    loading: Option<(&'static str, Pending<Vec<u8>>)>,
    /// The characters of a language the faces do not have, on their way with its catalog.
    letters: Option<Pending<Vec<u8>>>,
    pub voice: speak::Voice,
    /// Where a menu page goes back to.
    pub(crate) behind: Sheet,
    /// Set for a repeatable run; otherwise every run draws its own.
    seed: Option<f64>,
    hits: Vec<Hit<Target>>,
    pub(crate) focus: Option<usize>,
    pointer: Option<(f32, f32)>,
    scale: f32,
    pub(crate) scroll: f32,
    scroll_max: f32,
    /// A finger down: where it began, where it is, and whether it has scrolled.
    drag: Option<((f32, f32), (f32, f32), bool)>,
    /// A slider held by the mouse or a finger, and its thread.
    sliding: Option<(&'static str, Rect)>,
    last_study_tap: f64,
    /// The save as the run began, and what the run came to against it.
    began_with: SaveData,
    end: Option<results::RunEnd>,
    /// The run's numbers are open.
    pub(crate) record: bool,
    /// What was just bought or sold at the stop, and the relic its leaving question is about.
    receipt: String,
    pub(crate) leaving: Option<String>,
    /// The open lesson, whose board is `game`, and those finished since the game opened.
    pub(crate) lesson: Option<Session>,
    pub(crate) practised: Vec<&'static str>,
    /// Ctrl or Command is down.
    pub command_held: bool,
}

/// What a held relic sells for (`relicSellValue`): half of what was paid.
fn sell_value(run: &md_core::RunState, id: &str) -> f64 {
    (md_core::state::nni_value(run.get("relicPaid").and_then(|paid| paid.get(id))) / 2.0).floor()
}

fn slider(hit: &Hit<Target>) -> Option<(&'static str, Rect)> {
    match hit.press {
        Target::Button(Press::Menu(MenuPress::Slide(key))) => Some((key, hit.rect)),
        _ => None,
    }
}

impl Shell {
    pub fn new(fonts: Fonts, keeper: Keeper, seed: Option<f64>) -> Self {
        let waiting = keeper.waiting();
        let save = keeper.typed();
        Shell {
            waiting,
            keeper,
            kept_at: Default::default(),
            menus: Menus::new(&save),
            began_with: save.clone(),
            end: None,
            record: false,
            receipt: String::new(),
            leaving: None,
            save,
            arriving: None,
            lesson: None,
            practised: Vec::new(),
            command_held: false,
            fonts,
            game: None,
            sheet: Sheet::None,
            sound: Sound::silent(),
            holding: None,
            tr: Tr::english(),
            loading: None,
            letters: None,
            voice: Default::default(),
            behind: Sheet::None,
            seed,
            hits: Vec::new(),
            focus: None,
            pointer: None,
            scale: 1.0,
            scroll: 0.0,
            scroll_max: 0.0,
            drag: None,
            sliding: None,
            last_study_tap: f64::MIN,
        }
    }

    pub(crate) fn open(&mut self, sheet: Sheet) {
        self.sheet = sheet;
        self.focus = None;
        self.scroll = 0.0;
        self.scroll_max = 0.0;
        self.sliding = None;
        self.receipt.clear();
        self.leaving = None;
    }

    pub fn play(&mut self, game: Game) {
        self.game = Some(game);
        self.began_with = self.save.clone();
        self.end = None;
        self.record = false;
        self.open(Sheet::None);
    }

    /// Starts the run a setup asks for, on its own seed or on the one given (a rematch).
    pub fn start_run(&mut self, setup: &RunSetup, again: Option<f64>) {
        if self.keeper.look_at_disk() {
            self.adopt_save();
        }
        let from_results = self.sheet == Sheet::Results;
        let seed = again.or(self.seed).unwrap_or_else(platform::random_seed);
        if again.is_none() {
            self.seed = self.seed.map(|seed| seed + 1.0);
        }
        match start_run(setup, seed, &self.keeper.save) {
            Ok(started) => {
                if let Some(save) = started.save {
                    self.keeper.spend_attempt(save);
                }
                self.keeper.run_started(from_results);
                self.reread_save();
                self.seat(started.run);
            }
            Err(feature) => platform::log(&format!("md-core refused the run: {feature}")),
        }
    }

    /// Starts a run at once, or as soon as today's music is made.
    pub fn ask_for_run(&mut self, setup: RunSetup, again: Option<f64>) {
        if self.sound.ready_for_run(0.0) {
            self.start_run(&setup, again);
        } else {
            self.holding = Some((0.0, setup, again));
        }
    }

    /// Puts a run on the board, played with the profile's settings.
    fn seat(&mut self, run: md_core::RunState) {
        let mut game = Game::new(run);
        game.reduce_motion = self.save.settings.reduce_motion;
        game.encore = md_core::state::string_array(self.keeper.save["playerStats"].get("encorePairKeysLastRun"));
        self.kept_at = Default::default();
        self.play(game);
    }

    /// The kept run, waiting behind the pause sheet; its clocks go on with the time they had left.
    fn continue_run(&mut self) {
        let Some(run) = self.keeper.pick_up() else {
            self.waiting = None;
            return;
        };
        let paused = run.status == "paused";
        platform::log(&format!("RUN continued seed={} score={}", run.run_seed, md_core::common::stat(&run, "totalScore")));
        self.seat(md_core::run_timer_rules::resume_run(&run).unwrap_or(run));
        if paused {
            self.open(Sheet::Pause);
        }
    }

    /// Records what the run did since the last frame, and keeps it where it can be put down.
    fn keep(&mut self) {
        let Some(game) = self.game.as_mut() else { return };
        let steps = std::mem::take(&mut game.steps);
        let recorded = !steps.is_empty();
        for (before, run) in steps {
            if let Some(ended) = self.keeper.record(&before, &run) {
                game.run = ended;
                self.keeper.forget_run();
            }
        }
        if recorded {
            self.reread_save();
        }
        let Some(game) = self.game.as_ref() else { return };
        let at = (if game.status() == "levelComplete" { "cleared" } else { "" }.to_string(), game.hud.floor);
        if game.status() != "gameOver" && at != self.kept_at {
            self.kept_at = at;
            self.keeper.put_down(&game.paused());
        }
    }

    /// The window is hidden, closed or behind another: the run waits, and is kept as it stands.
    pub fn put_down(&mut self) {
        let Some(game) = self.game.as_ref().filter(|g| g.status() != "gameOver" && self.lesson.is_none()) else { return };
        self.keeper.put_down(&game.paused());
        if self.sheet == Sheet::None && game.status() != "levelComplete" {
            self.open(Sheet::Pause);
        }
    }

    fn reread_save(&mut self) {
        self.save = self.keeper.typed();
    }

    /// The profile changed under the pages: one arrived on disk, or Steam gave a trial its place.
    pub(crate) fn adopt_save(&mut self) {
        self.reread_save();
        self.apply_sound_settings();
    }

    /// The mixer follows the profile's volumes: at the start, and whenever one is changed.
    pub fn apply_sound_settings(&mut self) {
        for key in ["masterVolume", "musicVolume", "sfxVolume", "dailyMusicEnabled"] {
            self.sound.set(key, self.keeper.setting(key));
        }
    }

    fn to_menu(&mut self) {
        self.game = None;
        self.waiting = self.keeper.waiting();
        self.open(Sheet::None);
    }

    pub fn set_language(&mut self, id: &str) {
        let Some((id, _)) = md_ui::i18n::LANGUAGES.iter().find(|(known, _)| *known == id) else { return };
        if *id == "en" {
            self.tr = Tr::english();
            self.loading = None;
        } else {
            self.loading = Some((id, platform::load_bytes(&platform::locale_path(id))));
            if *id == "zh-Hans" && !self.fonts.has(md_ui::Face::Body, '始') {
                self.letters = Some(platform::load_bytes(&platform::chinese_path()));
            }
        }
    }

    fn take_catalog(&mut self) {
        if let Some(slot) = self.letters.as_ref() {
            let Some(answer) = slot.borrow_mut().take() else { return };
            if let Err(e) = answer.and_then(|font| self.fonts.add_shared(&font)) {
                platform::log(&format!("language: {e}"));
            }
            self.letters = None;
        }
        let Some((id, slot)) = self.loading.as_ref() else { return };
        let Some(answer) = slot.borrow_mut().take() else { return };
        match answer.and_then(|json| Tr::from_catalog(id, &json)) {
            Ok(tr) => self.tr = tr,
            Err(e) => platform::log(&format!("language: {e}")),
        }
        self.loading = None;
    }

    /// Advances the run and opens the sheet its state asks for. `held` freezes the clocks for a screenshot.
    pub fn update(&mut self, dt: f64, held: bool) {
        if let Some((waited, ..)) = self.holding.as_mut() {
            *waited += dt;
            let waited = *waited;
            if self.sound.ready_for_run(waited) {
                if let Some((_, setup, again)) = self.holding.take() {
                    self.start_run(&setup, again);
                }
            }
        }
        self.advance(dt, held);
        self.sound.update(dt, self.game.as_mut(), self.sheet, self.save.settings.reduce_motion);
    }

    fn advance(&mut self, dt: f64, held: bool) {
        self.take_catalog();
        // A lesson is no run: friends see the menus.
        let news = self.keeper.watch(self.game.as_ref().filter(|_| self.lesson.is_none()).map(|game| &game.run));
        if news.save_changed {
            self.adopt_save();
        }
        if news.overlay_opened {
            self.put_down();
        }
        self.take_save();
        self.take_clipboard();
        if self.lesson.is_some() {
            return self.update_lesson(dt);
        }
        let Some(game) = self.game.as_mut() else { return };
        game.update(dt, self.sheet == Sheet::None && !held);
        self.keep();
        let Some(game) = self.game.as_ref().filter(|_| self.sheet == Sheet::None) else { return };
        if game.clear_seen() {
            // A table passes the stops by (`storeDue`).
            let stop = game.hud.table.is_none() && md_core::run_store_rules::is_store_stop_floor(game.hud.floor as f64) && game.run.get("storeStock").is_some_and(|s| s.is_array());
            let felled = md_core::warden_rules::awaits_warden_choice(&game.run);
            self.open(if felled { Sheet::Warden } else if stop { Sheet::Store } else { Sheet::Clear });
        } else if game.status() == "gameOver" && !game.animating() {
            self.end_run();
        }
    }

    fn end_run(&mut self) {
        if let Some(game) = &self.game {
            self.end = Some(results::RunEnd::read(&self.tr, &game.run, &self.began_with));
        }
        self.open(Sheet::Results);
    }

    /// Draws the screen and lists what can be pressed on it.
    pub fn draw(&mut self, out: &mut Vec<UiInstance>, width: f32, height: f32, scale: f32, can_quit: bool) {
        let settings = &self.save.settings;
        let scale = scale * md_ui::settings_model::safe_ui_scale(settings.ui_scale.0, width / scale, height / scale) as f32;
        self.scale = scale;
        let mut ui = Ui::<Press>::new(out, &mut self.fonts, width, height, scale);
        ui.pointer = self.pointer;
        ui.listen = self.voice.listen;
        (ui.high_contrast, ui.larger_text) = (settings.high_contrast, settings.larger_text);
        let tr = &self.tr;
        let mut cards: Vec<Hit<Target>> = Vec::new();
        match self.game.as_mut() {
            None => {
                let save = &self.keeper.save;
                let page = menu::Menu {
                    level: md_ui::archive_model::level(&self.save),
                    best_score: save["bestScore"].as_f64().unwrap_or(0.0),
                    last_floor: save["lastRunSummary"]["highestLevel"].as_f64().map(|floor| floor as u32),
                    waiting: self.waiting.map(|run| (run.floor, run.score)),
                    can_quit,
                };
                ui.focus = self.focus.filter(|_| self.sheet == Sheet::None);
                menu::draw(&mut ui, tr, &page);
            }
            Some(game) => {
                let area = if self.lesson.is_some() { tutorial::lesson_area(&ui) } else { run::board_area(&ui, &game.hud) };
                game.set_frame(md_render::layout::Rect { x: area.x * scale, y: area.y * scale, w: area.w * scale, h: area.h * scale });
                if self.sheet == Sheet::None {
                    cards = game
                        .cards
                        .iter()
                        .enumerate()
                        .filter(|(_, c)| c.state != "removed" && c.state != "matched")
                        .map(|(i, c)| {
                            let r = c.place.rect();
                            Hit::new(Rect::new(r.x / scale, r.y / scale, r.w / scale, r.h / scale), Target::Card(i))
                        })
                        .collect();
                }
                // The board's cards come first in the list the arrow keys walk, then the dock.
                if let Some(focus) = self.focus.filter(|_| self.sheet == Sheet::None) {
                    match cards.get(focus) {
                        Some(card) => ui.stroke(card.rect.inset(-3.0), 6.0, 2.0, md_ui::ui::gold()),
                        None => ui.focus = Some(focus - cards.len()),
                    }
                }
                if let Some(session) = &self.lesson {
                    tutorial::draw_lesson(&mut ui, tr, &session.guide(tr, game, scale));
                } else {
                    let choices = game.armed.map(|tool| game.choices(tool, tr)).unwrap_or_default();
                    let live = run::Live {
                        memorize_ms: game.memorize_left_ms(),
                        armed: game.armed,
                        choices: &choices,
                        message: &game.message,
                        message_age_ms: game.message_age_ms,
                    };
                    run::draw(&mut ui, tr, &game.hud, &live);
                }
            }
        }
        if self.sheet != Sheet::None {
            // A sheet takes every press: its list starts over, and so does the focus.
            ui.clear();
            ui.focus = self.focus;
        }
        match (self.sheet, self.game.as_ref()) {
            (Sheet::Pause, Some(game)) => run::draw_pause(&mut ui, tr, &game.hud),
            (Sheet::Clear, Some(game)) => run::draw_clear(&mut ui, tr, &game.hud),
            (Sheet::Warden, Some(_)) => run::draw_warden(&mut ui, tr),
            (Sheet::Results, Some(_)) => {
                if let Some(end) = &self.end {
                    self.scroll_max = results::draw(&mut ui, tr, &results::Results { end, record: self.record, scroll: self.scroll, copied: self.menus.copied(end.share_key.as_deref()) });
                    self.scroll = self.scroll.min(self.scroll_max);
                }
            }
            (Sheet::Store, Some(game)) => match store_offer(&game.run) {
                Ok(rows) => {
                    let build: Vec<_> = game.run.relics.iter().map(|id| (id.clone(), relic_title(id).to_string(), sell_value(&game.run, id))).collect();
                    let interest = game.run.last_level_result.as_ref().and_then(|last| last.get("stopInterest")?.as_f64());
                    let page = store::Store { floor: game.hud.floor, gold: game.hud.gold, rows: &rows, build: &build, interest, receipt: &self.receipt, leaving: self.leaving.as_deref(), reroll: stop_reroll_price(&game.run), scroll: self.scroll };
                    self.scroll_max = store::draw(&mut ui, tr, &page);
                    self.scroll = self.scroll.min(self.scroll_max);
                }
                Err(_) => run::draw_clear(&mut ui, tr, &game.hud),
            },
            (sheet, game) => {
                if let Some(max) = Self::draw_page(sheet, &self.practised, &self.menus, &self.save, tr, &mut ui, game.map(|game| &game.run), self.scroll) {
                    self.scroll_max = max;
                    self.scroll = self.scroll.min(max);
                }
            }
        }
        let was = self.focus.and_then(|f| self.hits.get(f)).cloned();
        self.voice.said = std::mem::take(&mut ui.said);
        self.hits = cards;
        self.hits.extend(ui.hits.into_iter().map(|h| Hit { rect: h.rect, press: Target::Button(h.press), view: h.view, ground: h.ground }));
        self.keep_focus(was);
        if self.focus.is_some_and(|f| f >= self.hits.len()) {
            self.focus = None;
        }
    }

    fn at(&self, x: f32, y: f32) -> Option<Target> {
        self.hits.iter().rev().find(|h| h.on(x, y)).map(|h| h.press.clone())
    }

    fn press_target(&mut self, target: Option<Target>) {
        // The study takes any tap that is not on a button: two of them start the floor.
        let studying = self.sheet == Sheet::None && self.game.as_ref().is_some_and(|g| g.status() == "memorize");
        // While a Flurry is on, a card pressed is a grab.
        let grab = matches!(target, Some(Target::Card(_))) && self.game.as_ref().is_some_and(|g| md_core::flurry_rules::can_flurry_grab(&g.run));
        if studying && !grab && !matches!(target, Some(Target::Button(_))) {
            let now = platform::now_ms();
            if now - self.last_study_tap < DOUBLE_TAP_MS {
                self.last_study_tap = f64::MIN;
                if let Some(game) = self.game.as_mut() {
                    game.start_early();
                }
                return;
            }
            self.last_study_tap = now;
        }
        match target {
            Some(Target::Button(press)) => self.press(press),
            Some(Target::Card(index)) if self.lesson.is_some() => self.lesson_card(index),
            Some(Target::Card(index)) => {
                if let Some(game) = self.game.as_mut() {
                    game.press_card(index);
                }
            }
            None => {}
        }
    }

    pub fn press(&mut self, press: Press) {
        if self.holding.is_some() {
            return;
        }
        self.sound.press(&press, self.sheet);
        match press {
            Press::Play => self.ask_for_run(RunSetup::default(), None),
            Press::Start(setup) => self.ask_for_run(setup, None),
            Press::PlayAgain => {
                let setup = self.game.as_ref().map(|game| restart_setup(&game.run, &self.keeper.save));
                self.ask_for_run(setup.unwrap_or_default(), None);
            }
            // The same run by its key, so a rematch and a shared run are one thing.
            Press::Rematch => {
                let key = self.game.as_ref().and_then(|game| md_platform::progress::run_share_key(&game.run));
                if let Some(key) = key.and_then(|key| parse_share_key(&key)) {
                    self.ask_for_run(RunSetup::Shared(key), None);
                }
            }
            Press::Continue => self.continue_run(),
            Press::SaveAndLeave => {
                self.put_down();
                self.to_menu();
            }
            Press::MainMenu => self.to_menu(),
            Press::Settings => self.open_page(Sheet::Settings),
            Press::Open(page) => self.open_page(Sheet::Page(page)),
            Press::Back => self.leave_page(),
            Press::Menu(press) => self.menu_press(press),
            Press::Pause => self.open(Sheet::Pause),
            Press::Resume => self.open(Sheet::None),
            Press::Abandon => {
                if let Some(game) = self.game.as_mut() {
                    game.give_up();
                }
                self.keep();
                self.end_run();
            }
            Press::Quit => platform::exit(0),
            Press::Language(id) => {
                self.menus.close_list();
                self.set_language(id);
                self.keeper.set_language(id);
            }
            Press::Descend => self.descend(),
            Press::Endless => {
                if self.game.as_mut().is_some_and(Game::descend_into_endless) {
                    self.open(Sheet::None);
                }
            }
            Press::Nothing => {}
            Press::Buy(id) => self.buy(id),
            Press::Sell(id) => self.sell(id),
            Press::Tool(_) | Press::Choice(_) | Press::SetAside(_) | Press::Reroll | Press::Door(_) => {
                let Some(game) = self.game.as_mut() else { return };
                match press {
                    Press::Tool(tool) => game.press_tool(tool, &self.tr),
                    Press::Choice(id) => game.press_choice(id, &self.tr),
                    Press::SetAside(id) => { game.act(Action::Raw { label: format!("setaside:{id}") }); }
                    Press::Reroll => { game.act(Action::Reroll); }
                    Press::Door(door) => { game.act(Action::Travel { door }); }
                    _ => {}
                }
            }
        }
    }

    fn buy(&mut self, id: String) {
        let Some(game) = self.game.as_mut() else { return };
        let row = store_offer(&game.run).ok().and_then(|rows| rows.into_iter().find(|row| row.id == id));
        if let Some(row) = row.filter(|_| game.act(Action::Buy { id })) {
            let left = md_core::common::run_gold(&game.run).to_string();
            self.receipt = if row.kind == "relic" {
                self.tr.f("Bought {0}, yours for the rest of the run. {1} gold left.", &[self.tr.t(&row.title), &left])
            } else {
                self.tr.f("Bought {0}. {1} gold left.", &[&self.tr.t(&row.title).to_lowercase(), &left])
            };
        }
    }

    fn sell(&mut self, relic: String) {
        let Some(game) = self.game.as_mut() else { return };
        game.act(Action::Sell { relic });
        self.receipt.clear();
    }

    /// Leaves the stop for the doors when there is one to choose, then the floor.
    fn descend(&mut self) {
        let Some(game) = self.game.as_mut() else { return };
        if self.sheet == Sheet::Store && !game.hud.doors.is_empty() {
            return self.open(Sheet::Clear);
        }
        if game.descend() {
            self.open(Sheet::None);
        }
    }

    // ---- input, in device pixels ----

    fn point(&self, x: f32, y: f32) -> (f32, f32) {
        (x / self.scale, y / self.scale)
    }

    pub fn hover(&mut self, x: f32, y: f32) {
        let (x, y) = self.point(x, y);
        self.pointer = Some((x, y));
        self.focus = None;
        self.slide_at(x);
    }

    pub fn click(&mut self, x: f32, y: f32) {
        let (x, y) = self.point(x, y);
        self.sliding = self.slider_at(x, y);
        self.slide_at(x);
        self.press_target(self.at(x, y));
    }

    pub fn release(&mut self) {
        self.sliding = None;
    }

    fn slider_at(&self, x: f32, y: f32) -> Option<(&'static str, Rect)> {
        self.hits.iter().rev().find(|h| h.on(x, y)).and_then(slider)
    }

    fn slide_at(&mut self, x: f32) {
        if let Some((key, thread)) = self.sliding {
            self.slide(key, (x - thread.x) / thread.w);
        }
    }

    /// Scrolls what is shown; a page that does not scroll has nowhere to go.
    pub fn wheel(&mut self, dy: f32) {
        self.scroll = (self.scroll - dy).clamp(0.0, self.scroll_max);
    }

    pub fn touch_start(&mut self, x: f32, y: f32) {
        let at = self.point(x, y);
        self.pointer = None;
        self.focus = None;
        self.drag = Some((at, at, false));
    }

    pub fn touch_move(&mut self, x: f32, y: f32) {
        let to = self.point(x, y);
        let Some((start, last, scrolled)) = self.drag else { return };
        let (dx, dy) = (to.0 - start.0, to.1 - start.1);
        let moved = scrolled || dx.hypot(dy) > DRAG_SLACK;
        // A finger that set off sideways on a slider moves it; any other scrolls the page.
        if moved && !scrolled && dx.abs() > dy.abs() {
            self.sliding = self.slider_at(start.0, start.1);
        }
        if self.sliding.is_some() {
            self.slide_at(to.0);
        } else if moved {
            self.wheel(to.1 - last.1);
        }
        self.drag = Some((start, to, moved));
    }

    pub fn touch_end(&mut self) {
        if let Some((start, _, false)) = self.drag.take() {
            self.sliding = self.slider_at(start.0, start.1);
            self.slide_at(start.0);
            self.press_target(self.at(start.0, start.1));
        }
        self.sliding = None;
    }

    pub fn key(&mut self, key: Key) {
        match key {
            Key::Move(dx, dy) => self.step(dx, dy),
            Key::Enter => match self.focus.and_then(|f| self.hits.get(f)).map(|h| h.press.clone()) {
                Some(target) => self.press_target(Some(target)),
                None if self.lesson.is_some() => self.lesson_enter(),
                None if self.sheet == Sheet::None => match self.game.as_mut() {
                    None => self.press(if self.waiting.is_some() { Press::Continue } else { Press::Open(Page::Path) }),
                    Some(game) if game.status() == "memorize" => game.start_early(),
                    Some(_) => {}
                },
                None => {}
            },
            Key::Escape => match self.sheet {
                Sheet::Settings | Sheet::Page(_) => self.press(Press::Back),
                Sheet::Results if self.record => self.press(Press::Menu(MenuPress::Record(false))),
                Sheet::Results => self.press(Press::MainMenu),
                Sheet::Store => self.leave_camp(),
                Sheet::Pause => self.press(Press::Resume),
                Sheet::None if self.lesson.is_some() => self.press(Press::Back),
                Sheet::None if self.game.is_some() => self.press(Press::Pause),
                _ => {}
            },
        }
    }

    /// Escape at the stop: asks first while gold is unspent and a relic is within reach (`storeLeave.ts`).
    fn leave_camp(&mut self) {
        if self.leaving.take().is_some() {
            return;
        }
        let rows = self.game.as_ref().and_then(|game| store_offer(&game.run).ok()).unwrap_or_default();
        match rows.into_iter().find(|row| row.kind == "relic" && row.blocked.is_none()) {
            Some(row) => {
                self.leaving = Some(row.title);
                self.focus = None;
            }
            None => self.descend(),
        }
    }

    /// Clicks the middle of the button that does this, for the test player; false when it is not there, or out of sight,
    /// in which case the page scrolls to it for the next try.
    pub fn click_on(&mut self, wanted: impl Fn(&Press) -> bool) -> bool {
        let Some(hit) = self.hits.iter().find(|h| matches!(&h.press, Target::Button(p) if wanted(p))) else { return false };
        let (x, y) = (hit.rect.cx(), hit.rect.cy());
        if !hit.on(x, y) {
            self.scroll = (self.scroll + hit.scroll_to_show()).clamp(0.0, self.scroll_max);
            return false;
        }
        self.click(x * self.scale, y * self.scale);
        self.release();
        true
    }

    pub fn offers(&self, wanted: impl Fn(&Press) -> bool) -> bool {
        self.hits.iter().any(|h| matches!(&h.press, Target::Button(p) if wanted(p)))
    }

    pub fn scroll_to_end(&mut self) {
        self.scroll = self.scroll_max;
    }
}
