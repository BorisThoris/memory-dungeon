//! What is on screen: the menu, a run, and the sheet over it. It draws them with md-ui, and plays what is pressed.

use crate::game::Game;
use crate::keeper::Keeper;
use crate::platform::{self, Pending};
use crate::sound::Sound;
use md_core::store_offer_rules::{relic_title, stop_reroll_price, store_offer};
use md_core::Action;
use md_render::UiInstance;
use md_ui::screens::{menu, results, run, settings, store, Press};
use md_ui::ui::{step_focus, Hit, Rect};
use md_ui::{Fonts, Tr, Ui};
use serde_json::Value;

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
    Store,
    Results,
}

/// A run with what the profile brings to it (`createRunStartPlan`): the runs finished, the ban list and the settings a run
/// is played with. The gentler first floor of a very first run (`onboardingSafeFirstFloor`) is not in md-core yet.
fn new_run_for(seed: f64, save: &Value) -> Result<md_core::RunState, String> {
    let options = md_core::CreateRunOptions {
        run_seed: seed,
        game_mode: Some("endless".into()),
        best_score: save["bestScore"].as_f64().unwrap_or(0.0),
        runs_finished: save["playerStats"]["runsFinished"].as_f64().unwrap_or(0.0),
        relic_bans: md_core::state::string_array(save.get("relicBans")),
        ..Default::default()
    };
    let run = md_core::create_run(&options).map_err(|md_core::Refusal::Unsupported(f)| f)?;
    Ok(md_platform::progress::apply_run_settings(&run, &save["settings"]))
}

/// What a press lands on: a button, or a card of the board.
#[derive(Clone, Debug, PartialEq)]
enum Target {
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
    /// Play was pressed this long ago (ms), and today's music is still being made.
    pub holding: Option<f64>,
    tr: Tr,
    /// A catalog on its way, and the language it is for.
    loading: Option<(&'static str, Pending<Vec<u8>>)>,
    /// Where Settings goes back to.
    behind: Sheet,
    /// Set for a repeatable run; otherwise every run draws its own.
    seed: Option<f64>,
    hits: Vec<Hit<Target>>,
    focus: Option<usize>,
    pointer: Option<(f32, f32)>,
    scale: f32,
    scroll: f32,
    scroll_max: f32,
    /// A finger down: where it began, where it is, and whether it has scrolled.
    drag: Option<((f32, f32), (f32, f32), bool)>,
    last_study_tap: f64,
    abandoned: bool,
}

impl Shell {
    pub fn new(fonts: Fonts, keeper: Keeper, seed: Option<f64>) -> Self {
        let waiting = keeper.waiting();
        Shell {
            waiting,
            keeper,
            kept_at: Default::default(),
            fonts,
            game: None,
            sheet: Sheet::None,
            sound: Sound::silent(),
            holding: None,
            tr: Tr::english(),
            loading: None,
            behind: Sheet::None,
            seed,
            hits: Vec::new(),
            focus: None,
            pointer: None,
            scale: 1.0,
            scroll: 0.0,
            scroll_max: 0.0,
            drag: None,
            last_study_tap: f64::MIN,
            abandoned: false,
        }
    }

    fn open(&mut self, sheet: Sheet) {
        self.sheet = sheet;
        self.focus = None;
        self.scroll = 0.0;
    }

    pub fn play(&mut self, game: Game) {
        self.game = Some(game);
        self.abandoned = false;
        self.open(Sheet::None);
    }

    fn start_run(&mut self) {
        let from_results = self.sheet == Sheet::Results;
        let seed = self.seed.unwrap_or_else(platform::random_seed);
        self.seed = self.seed.map(|seed| seed + 1.0);
        match new_run_for(seed, &self.keeper.save) {
            Ok(run) => {
                self.keeper.run_started(from_results);
                self.seat(run);
            }
            Err(feature) => platform::log(&format!("md-core refused the run: {feature}")),
        }
    }

    /// Puts a run on the board, played with the profile's settings.
    fn seat(&mut self, run: md_core::RunState) {
        let mut game = Game::new(run);
        game.reduce_motion = self.keeper.setting("reduceMotion") == &Value::Bool(true);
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
        for (before, run) in std::mem::take(&mut game.steps) {
            if let Some(ended) = self.keeper.record(&before, &run) {
                game.run = ended;
                self.keeper.forget_run();
            }
        }
        let at = (if game.status() == "levelComplete" { "cleared" } else { "" }.to_string(), game.hud.floor);
        if game.status() != "gameOver" && at != self.kept_at {
            self.kept_at = at;
            self.keeper.put_down(&game.paused());
        }
    }

    /// The window is hidden, closed or behind another: the run waits, and is kept as it stands.
    pub fn put_down(&mut self) {
        let Some(game) = self.game.as_ref().filter(|g| g.status() != "gameOver" && !self.abandoned) else { return };
        self.keeper.put_down(&game.paused());
        if self.sheet == Sheet::None && game.status() != "levelComplete" {
            self.open(Sheet::Pause);
        }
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
        }
    }

    fn take_catalog(&mut self) {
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
        if let Some(waited) = self.holding.map(|waited| waited + dt) {
            self.holding = Some(waited);
            if self.sound.ready_for_run(waited) {
                self.holding = None;
                self.start_run();
            }
        }
        self.advance(dt, held);
        self.sound.update(dt, self.game.as_mut(), self.sheet, self.keeper.setting("reduceMotion") == &Value::Bool(true));
    }

    fn advance(&mut self, dt: f64, held: bool) {
        self.take_catalog();
        self.keeper.watch();
        let Some(game) = self.game.as_mut() else { return };
        game.update(dt, self.sheet == Sheet::None && !held);
        self.keep();
        let Some(game) = self.game.as_ref().filter(|_| self.sheet == Sheet::None) else { return };
        if game.clear_seen() {
            let stop = md_core::run_store_rules::is_store_stop_floor(game.hud.floor as f64) && game.run.get("storeStock").is_some_and(|s| s.is_array());
            self.open(if stop { Sheet::Store } else { Sheet::Clear });
        } else if game.status() == "gameOver" && !game.animating() {
            self.end_run();
        }
    }

    fn end_run(&mut self) {
        self.open(Sheet::Results);
    }

    /// Draws the screen and lists what can be pressed on it.
    pub fn draw(&mut self, out: &mut Vec<UiInstance>, width: f32, height: f32, scale: f32, can_quit: bool) {
        self.scale = scale;
        let mut ui = Ui::<Press>::new(out, &mut self.fonts, width, height, scale);
        ui.pointer = self.pointer;
        let tr = &self.tr;
        let mut cards: Vec<Hit<Target>> = Vec::new();
        match self.game.as_mut() {
            None => {
                let save = &self.keeper.save;
                let page = menu::Menu {
                    level: 1,
                    best_score: save["bestScore"].as_f64().unwrap_or(0.0),
                    last_floor: save["lastRunSummary"]["highestLevel"].as_f64().map(|floor| floor as u32),
                    waiting: self.waiting.map(|run| (run.floor, run.score)),
                    can_quit,
                };
                ui.focus = self.focus.filter(|_| self.sheet == Sheet::None);
                menu::draw(&mut ui, tr, &page);
            }
            Some(game) => {
                let area = run::board_area(&ui, &game.hud);
                game.set_frame(md_render::layout::Rect { x: area.x * scale, y: area.y * scale, w: area.w * scale, h: area.h * scale });
                if self.sheet == Sheet::None {
                    cards = game
                        .cards
                        .iter()
                        .enumerate()
                        .filter(|(_, c)| c.state != "removed" && c.state != "matched")
                        .map(|(i, c)| {
                            let r = c.place.rect();
                            Hit { rect: Rect::new(r.x / scale, r.y / scale, r.w / scale, r.h / scale), press: Target::Card(i) }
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
        if self.sheet != Sheet::None {
            // A sheet takes every press: its list starts over, and so does the focus.
            ui.hits.clear();
            ui.focus = self.focus;
        }
        match (self.sheet, self.game.as_ref()) {
            (Sheet::Settings, _) => settings::draw(&mut ui, tr, &settings::Settings { reduce_motion: self.keeper.setting("reduceMotion") == &Value::Bool(true) }),
            (Sheet::Pause, Some(game)) => run::draw_pause(&mut ui, tr, &game.hud),
            (Sheet::Clear, Some(game)) => run::draw_clear(&mut ui, tr, &game.hud),
            (Sheet::Results, Some(game)) => {
                let end = results::Results { score: game.hud.score, floor: game.hud.floor, best_chain: game.best_chain, out_of_misses: !self.abandoned };
                results::draw(&mut ui, tr, &end);
            }
            (Sheet::Store, Some(game)) => match store_offer(&game.run) {
                Ok(rows) => {
                    let build: Vec<(String, String)> = game.run.relics.iter().map(|id| (id.clone(), relic_title(id).to_string())).collect();
                    let page = store::Store { floor: game.hud.floor, gold: game.hud.gold, rows: &rows, build: &build, reroll: stop_reroll_price(&game.run), scroll: self.scroll };
                    self.scroll_max = store::draw(&mut ui, tr, &page);
                    self.scroll = self.scroll.min(self.scroll_max);
                }
                Err(_) => run::draw_clear(&mut ui, tr, &game.hud),
            },
            _ => {}
        }
        self.hits = cards;
        self.hits.extend(ui.hits.into_iter().map(|h| Hit { rect: h.rect, press: Target::Button(h.press) }));
        if self.focus.is_some_and(|f| f >= self.hits.len()) {
            self.focus = None;
        }
    }

    fn at(&self, x: f32, y: f32) -> Option<Target> {
        self.hits.iter().rev().find(|h| h.rect.contains(x, y)).map(|h| h.press.clone())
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
            Press::Play | Press::PlayAgain if self.sound.ready_for_run(0.0) => self.start_run(),
            Press::Play | Press::PlayAgain => self.holding = Some(0.0),
            Press::Continue => self.continue_run(),
            Press::SaveAndLeave => {
                self.put_down();
                self.to_menu();
            }
            Press::MainMenu => self.to_menu(),
            Press::Settings => {
                self.behind = self.sheet;
                self.open(Sheet::Settings);
            }
            Press::Back => self.open(self.behind),
            Press::Pause => self.open(Sheet::Pause),
            Press::Resume => self.open(Sheet::None),
            Press::Abandon => {
                self.abandoned = true;
                if let Some(game) = self.game.as_mut() {
                    game.give_up();
                }
                self.keep();
                self.end_run();
            }
            Press::Quit => platform::exit(0),
            Press::Language(id) => {
                self.set_language(id);
                self.keeper.set_language(id);
            }
            Press::ReduceMotion(on) => {
                self.keeper.set_setting("reduceMotion", on.into());
                if let Some(game) = self.game.as_mut() {
                    game.reduce_motion = on;
                }
            }
            Press::Descend => self.descend(),
            Press::Nothing => {}
            Press::Tool(_) | Press::Choice(_) | Press::Buy(_) | Press::SetAside(_) | Press::Reroll | Press::Door(_) => {
                let Some(game) = self.game.as_mut() else { return };
                match press {
                    Press::Tool(tool) => game.press_tool(tool, &self.tr),
                    Press::Choice(id) => game.press_choice(id, &self.tr),
                    Press::Buy(id) => { game.act(Action::Buy { id }); }
                    Press::SetAside(id) => { game.act(Action::Raw { label: format!("setaside:{id}") }); }
                    Press::Reroll => { game.act(Action::Reroll); }
                    Press::Door(door) => { game.act(Action::Travel { door }); }
                    _ => {}
                }
            }
        }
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
        self.pointer = Some(self.point(x, y));
        self.focus = None;
    }

    pub fn click(&mut self, x: f32, y: f32) {
        let (x, y) = self.point(x, y);
        self.press_target(self.at(x, y));
    }

    pub fn wheel(&mut self, dy: f32) {
        if self.sheet == Sheet::Store {
            self.scroll = (self.scroll - dy).clamp(0.0, self.scroll_max);
        }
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
        let moved = scrolled || (to.0 - start.0).hypot(to.1 - start.1) > DRAG_SLACK;
        if moved {
            self.wheel(to.1 - last.1);
        }
        self.drag = Some((start, to, moved));
    }

    pub fn touch_end(&mut self) {
        if let Some((start, _, false)) = self.drag.take() {
            self.press_target(self.at(start.0, start.1));
        }
    }

    pub fn key(&mut self, key: Key) {
        match key {
            Key::Move(dx, dy) => {
                // A sheet's own ground takes presses but is no button: the focus passes over it.
                let buttons: Vec<usize> = (0..self.hits.len()).filter(|&i| self.hits[i].press != Target::Button(Press::Nothing)).collect();
                let hits: Vec<_> = buttons.iter().map(|&i| self.hits[i].clone()).collect();
                let from = self.focus.and_then(|f| buttons.iter().position(|&i| i == f));
                self.focus = step_focus(&hits, from, dx, dy).map(|i| buttons[i]);
            }
            Key::Enter => match self.focus.and_then(|f| self.hits.get(f)).map(|h| h.press.clone()) {
                Some(target) => self.press_target(Some(target)),
                None if self.sheet == Sheet::None => match self.game.as_mut() {
                    None => self.press(if self.waiting.is_some() { Press::Continue } else { Press::Play }),
                    Some(game) if game.status() == "memorize" => game.start_early(),
                    Some(_) => {}
                },
                None => {}
            },
            Key::Escape => match self.sheet {
                Sheet::Settings => self.press(Press::Back),
                Sheet::Pause => self.press(Press::Resume),
                Sheet::None if self.game.is_some() => self.press(Press::Pause),
                _ => {}
            },
        }
    }

    /// The centre of the button that does this, in device pixels, for the test player's taps.
    pub fn find(&self, wanted: impl Fn(&Press) -> bool) -> Option<(f32, f32)> {
        let hit = self.hits.iter().find(|h| matches!(&h.press, Target::Button(p) if wanted(p)))?;
        Some((hit.rect.cx() * self.scale, hit.rect.cy() * self.scale))
    }

    pub fn scroll_to_end(&mut self) {
        self.scroll = self.scroll_max;
    }
}
