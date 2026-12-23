//! The play scene over md-core: the run, the timers the host owns (study, resolve), and taps and tools turned into the
//! game's own commands. Every change to the run goes through md-core. The run is read after an action (`sync`), never
//! per frame.

use crate::cues::Moment;
use md_core::gameplay_core::reduce_gameplay_command;
use md_core::gameplay_journal::Journal;
use md_core::{Action, CreateRunOptions, Refusal, RunState};
use crate::cards::fire::{fire, Fire};
use crate::cards::look::{look, CardLook, Facts};
use crate::cards::motion::{Effects, Motion};
use crate::cards::paint::{self, Painted};
use crate::cards::props::{rows_above, Props};
use crate::cards::{rgba, Suit};
use md_render::rooms::clock::{combo_depth, combo_soft_cap};
use md_render::layout::{is_compact, responsive_columns, tile_layout_seed, CardPlace, Grid, Rect};
use md_render::{atlas, CardInstance};
use md_ui::screens::run::Hud;
use md_ui::Tool;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

/// How long a cleared board is looked at before its sheet (ms).
const CLEAR_HOLD_MS: f64 = 900.0;
/// How long the last pair waits before it is turned for the player.
const FINAL_PAIR_WAIT_MS: f64 = 450.0;
/// A full turn of a card in this many ms.
const FLIP_MS: f32 = 220.0;
/// `memorizeSkipReward`: a study ended with this share of it left banks one link, then two.
const SKIP_MIN_SHARE: f64 = 0.2;
const SKIP_FULL_SHARE: f64 = 0.6;

#[derive(Clone, Debug)]
pub struct CardView {
    pub id: String,
    pub pair_key: String,
    pub state: String,
    /// Lit for the player without being turned: a peek, a flash, the lantern, a storm.
    lit: bool,
    seed: u32,
    look: CardLook,
    painted: Painted,
    motion: Motion,
    /// Shown turn, 0 = face down .. 1 = face up, animated towards the run's.
    pub flip: f32,
    pub place: CardPlace,
    /// A short rim after a match or a miss, counting down in ms.
    flash_ms: f32,
    flash: u32,
}

impl CardView {
    pub(crate) fn face_up_in(&self, status: &str) -> bool {
        status == "memorize" || self.lit || self.state != "hidden"
    }
}

pub struct Game {
    pub run: RunState,
    pub cards: Vec<CardView>,
    pub hud: Hud,
    /// The last command's own words, and how long ago.
    pub message: String,
    pub message_age_ms: f64,
    /// A tool waiting for its card, and the first of its two cards or the trait it was given.
    pub armed: Option<Tool>,
    armed_with: Option<String>,
    pub misses_total: u32,
    pub matches_total: u32,
    pub best_chain: u32,
    pub reduce_motion: bool,
    /// A lesson's board keeps the columns it was written with.
    pub fixed_columns: bool,
    /// Resolved steps the profile has not recorded yet: the status before, and the run after (`keeper.rs`).
    pub steps: Vec<(String, RunState)>,
    /// The pairs matched in the last run, which pay a bonus.
    pub encore: Vec<String>,
    /// What the run did since the sound last looked (`sound.rs` empties it every frame).
    pub moments: Vec<Moment>,
    strip: Vec<u32>,
    memorize_ms: f64,
    pub(crate) memorize_window_ms: f64,
    /// None while a miss waits for the player (`waitOnMiss`).
    resolve_ms: Option<f64>,
    clear_ms: f64,
    idle_ms: f64,
    commands: u64,
    journal: Journal,
    frame: Rect,
    grid: Grid,
    effects: Effects,
    props: Props,
    /// The cards shown face up this floor (`seenCards.ts`), and whether their backs say so.
    seen: HashSet<String>,
    seen_marked: bool,
    /// Whether the cards were painted for Reduce Motion.
    painted_still: bool,
    /// The fire's own clock: it runs faster in a deeper combo.
    fire_clock: f64,
}

pub fn new_run(seed: f64) -> Result<RunState, String> {
    md_core::create_run(&CreateRunOptions { run_seed: seed, game_mode: Some("endless".into()), ..Default::default() })
        .map_err(|Refusal::Unsupported(f)| f)
}

/// A board of `pairs` pairs dealt by md-core's own `createTiles` on the run's first floor, for the frame-time bench.
pub fn with_bench_board(mut run: RunState, pairs: usize) -> RunState {
    use md_core::board_tile_generation_rules::create_tiles;
    let tiles = create_tiles(1.0, pairs as f64, run.run_seed, run.run_rules_version, false);
    if let Some(board) = run.board.as_mut() {
        let columns = (tiles.len() as f64).sqrt().ceil();
        board.rest.insert("columns".into(), columns.into());
        board.rest.insert("rows".into(), (tiles.len() as f64 / columns).ceil().into());
        board.rest.insert("pairCount".into(), (pairs as f64).into());
        board.tiles = tiles;
        board.matched_pairs = 0.0;
    }
    run
}

impl Game {
    pub fn new(mut run: RunState) -> Self {
        let journal = Journal::take(&mut run);
        // A continued run's commands go on from its last, so none takes an earlier one's place.
        let last = journal.commands.iter().filter_map(|c| c["commandId"].as_str()?.strip_prefix("app:")?.parse().ok()).max();
        let mut game = Game {
            run,
            cards: Vec::new(),
            hud: Hud::default(),
            message: String::new(),
            message_age_ms: f64::MAX,
            armed: None,
            armed_with: None,
            misses_total: 0,
            matches_total: 0,
            best_chain: 0,
            reduce_motion: false,
            fixed_columns: false,
            steps: Vec::new(),
            encore: Vec::new(),
            moments: Vec::new(),
            strip: atlas::weighted_panel_strip(),
            memorize_ms: 0.0,
            memorize_window_ms: 0.0,
            resolve_ms: Some(0.0),
            clear_ms: 0.0,
            idle_ms: 0.0,
            commands: last.unwrap_or(0),
            journal,
            frame: Rect::default(),
            grid: Grid::default(),
            effects: Effects::default(),
            props: Props::default(),
            seen: HashSet::new(),
            seen_marked: false,
            painted_still: false,
            fire_clock: 0.0,
        };
        game.sync(None);
        game
    }

    pub fn status(&self) -> &str {
        &self.run.status
    }

    fn say(&mut self, words: String) {
        self.message = words;
        self.message_age_ms = 0.0;
    }

    /// Plays a gameplay command (`gameplay_core.rs`); true when the rules took it. What it says is shown.
    fn command(&mut self, kind: &str, fields: Value) -> bool {
        self.commands += 1;
        let mut command = json!({ "schemaVersion": 1, "commandId": format!("app:{}", self.commands), "type": kind });
        if let (Some(into), Value::Object(fields)) = (command.as_object_mut(), fields) {
            into.extend(fields);
        }
        match reduce_gameplay_command(&self.run, &command) {
            Ok(result) => {
                // A flip and a turn are seen on the board; everything else says what it did or why not.
                let quiet = matches!(kind, "board.tile_flip" | "board.turn_resolve" | "board.final_pair_reveal");
                let words = result.events.iter().rev().find_map(|e| e.get("message").or_else(|| e.get("reason")).and_then(Value::as_str));
                if let Some(words) = words.filter(|_| !quiet) {
                    self.say(words.to_string());
                }
                if result.accepted {
                    let mut run = result.run;
                    if kind == "board.turn_resolve" {
                        md_core::pass_and_play_rules::credit_turn(&mut run, &result.events);
                    }
                    if let Some(command) = result.command {
                        self.journal.append(command, result.events.clone());
                    }
                    self.replace(run, kind, result.events);
                }
                result.accepted
            }
            Err(Refusal::Unsupported(feature)) => self.refused(kind, &feature),
        }
    }

    /// Plays an action that is no gameplay command: the store, the doors, the chain's verbs.
    pub fn act(&mut self, action: Action) -> bool {
        match md_core::apply(&self.run, &action) {
            Ok(next) => {
                let changed = next != self.run;
                let name = format!("{action:?}");
                self.replace(next, name.split([' ', '{', '(']).next().unwrap_or_default(), Vec::new());
                changed
            }
            Err(Refusal::Unsupported(feature)) => self.refused(&format!("{action:?}"), &feature),
        }
    }

    fn refused(&mut self, what: &str, feature: &str) -> bool {
        // `hall.turn_refused` is the rules saying no; anything else is a rule md-core has not ported.
        if feature != "hall.turn_refused" {
            crate::platform::log(&format!("md-core refused {what}: {feature}"));
            self.say(format!("Not ported yet: {feature}"));
        }
        false
    }

    /// The run becomes `next`: `kind` names the command or action, and `events` is what the rules said of it.
    fn replace(&mut self, next: RunState, kind: &str, events: Vec<Value>) {
        let before = std::mem::replace(&mut self.run, next);
        self.sync(Some(&before));
        // A flip alone earns nothing; what it opened is recorded with the turn.
        if !(before.status == "playing" && matches!(self.run.status.as_str(), "playing" | "resolving") && before.stats == self.run.stats) {
            let mut step = self.run.clone();
            if step.status == "gameOver" {
                self.journal.write(&mut step);
            }
            self.steps.push((before.status.clone(), step));
        }
        let stat = |run: &RunState, key: &str| md_core::common::stat(run, key);
        let matched = stat(&self.run, "matchesFound") - stat(&before, "matchesFound");
        let missed = stat(&self.run, "mismatches") - stat(&before, "mismatches");
        self.matches_total += matched.max(0.0) as u32;
        self.misses_total += missed.max(0.0) as u32;
        self.best_chain = self.best_chain.max(self.hud.combo);
        if matched > 0.0 || missed > 0.0 {
            let turned = before.board.as_ref().map(|b| b.flipped_tile_ids.clone()).unwrap_or_default();
            let sparks = 12 + (22.0 * combo_soft_cap(combo_depth(self.hud.combo as f64), 1.0)) as usize;
            for card in self.cards.iter_mut().filter(|c| turned.contains(&c.id)) {
                card.flash_ms = 700.0;
                card.flash = if matched > 0.0 { 0xb4eb8d } else { 0xd86a58 };
                if self.reduce_motion {
                    continue;
                }
                if matched > 0.0 {
                    card.motion.pop();
                    self.effects.burst((card.place.cx, card.place.cy), card.place.w, card.look.suit.map_or(0xffd98a, Suit::rim), sparks, 0.0);
                } else {
                    card.motion.flinch();
                }
            }
        }
        if before != self.run {
            self.moments.push(Moment { kind: kind.to_string(), before, events });
        }
    }

    /// Re-reads the run: card states, the HUD and the host timers. Animated values are kept by card id.
    fn sync(&mut self, before: Option<&RunState>) {
        self.hud = Hud::read(&self.run);
        self.idle_ms = 0.0;
        let Some(board) = self.run.board.as_ref() else {
            self.cards.clear();
            return;
        };
        let same_board = self.cards.len() == board.tiles.len() && self.cards.iter().zip(&board.tiles).all(|(c, t)| c.id == t.id && c.pair_key == t.pair_key);
        // Another floor is dealt; a card of this one keeps its picture and glides to its new cell.
        let floor = |run: &RunState| run.board.as_ref().map(|b| b.level);
        let new_floor = before.map_or(true, |b| floor(b) != floor(&self.run) || (self.run.status == "memorize" && b.status != "memorize" && b.status != "paused"));
        if new_floor {
            self.cards.clear();
            self.seen.clear();
            self.effects.clear();
        }
        if !same_board || new_floor {
            let mut old: HashMap<String, CardView> = self.cards.drain(..).map(|c| (c.id.clone(), c)).collect();
            self.cards = board
                .tiles
                .iter()
                .map(|t| {
                    let kept = old.remove(&t.id).filter(|c| c.pair_key == t.pair_key);
                    kept.unwrap_or_else(|| CardView {
                        id: t.id.clone(),
                        pair_key: t.pair_key.clone(),
                        state: t.state.clone(),
                        lit: false,
                        seed: tile_layout_seed(&t.id),
                        look: CardLook::default(),
                        painted: Painted::default(),
                        motion: Motion::default(),
                        flip: 0.0,
                        place: CardPlace::default(),
                        flash_ms: 0.0,
                        flash: 0,
                    })
                })
                .collect();
        }
        // What left the board since: in waves, or thrown by a meteor.
        let strike = |b: &md_core::state::Board, key: &str| b.rest.get("meteorImpact").and_then(|m| m.get(key)).and_then(Value::as_f64);
        let struck = strike(board, "key").filter(|key| before.and_then(|b| b.board.as_ref()).and_then(|b| strike(b, "key")) != Some(*key) && !new_floor);
        let columns = md_core::board_turn_event_facts::safe_board_columns(board).max(1);
        let cell = |i: usize| ((i % columns) as f32, (i / columns) as f32);
        let crater = strike(board, "cell").map_or(0, |c| c as usize);
        for (i, (card, tile)) in self.cards.iter_mut().zip(&board.tiles).enumerate() {
            if tile.state == "removed" && card.state != "removed" && !new_floor {
                let number = |key: &str| tile.rest.get(key).and_then(Value::as_f64);
                let thrown = struck.is_some() && number("meteorStruck") == struck;
                let away = (cell(i).0 - cell(crater).0, cell(i).1 - cell(crater).1);
                if !self.reduce_motion {
                    let wait = card.motion.leave(number("brokenAtWave").unwrap_or(0.0) as f32, thrown.then_some(away));
                    self.effects.burst((card.place.cx, card.place.cy), card.place.w, card.look.suit.map_or(0xffd98a, Suit::rim), 9, wait);
                }
            }
            card.state = tile.state.clone();
        }
        if struck.is_some() && !self.reduce_motion {
            if let Some(card) = self.cards.get(crater) {
                self.effects.meteor((card.place.cx, card.place.cy), card.place.w);
            }
        }
        // A timer starts when its phase begins: pinning a card must not start the clock again.
        let entered = |status: &str| {
            self.run.status == status
                && before.map_or(true, |b| b.status != status || b.board.as_ref().map(|x| x.level) != self.run.board.as_ref().map(|x| x.level))
        };
        if entered("memorize") {
            self.memorize_window_ms = self.run.timer_state.memorize_remaining_ms.unwrap_or(0.0);
            self.memorize_ms = self.memorize_window_ms;
        }
        let up = |run: &RunState| run.board.as_ref().map_or(0, |b| b.flipped_tile_ids.len());
        if entered("resolving") || before.is_some_and(|b| up(b) != up(&self.run)) {
            self.resolve_ms = self.run.timer_state.resolve_remaining_ms;
        }
        if entered("levelComplete") {
            self.clear_ms = CLEAR_HOLD_MS;
        }
        if self.run.status != "playing" {
            self.disarm();
        }
        if !same_board || new_floor {
            self.relayout(true);
            if new_floor {
                self.deal();
            }
        } else {
            self.props.read(&self.run, &self.grid, false);
        }
        self.repaint();
    }

    /// Paints every card whose look has changed.
    fn repaint(&mut self) {
        let Some(board) = self.run.board.as_ref() else { return };
        let lit = crate::cards::look::lit_cards(&self.run);
        if self.run.status != "memorize" {
            self.seen.extend(board.tiles.iter().filter(|t| t.state != "hidden" || lit.contains(&t.id)).map(|t| t.id.clone()));
        }
        // A tool that is given face-down cards.
        let aiming = self.armed.is_some_and(|tool| matches!(tool, Tool::Peek | Tool::Pin | Tool::Swap | Tool::Meteor | Tool::Row | Tool::Inscribe));
        let first = self.armed_with.as_deref().filter(|_| self.armed == Some(Tool::Swap));
        let none = HashSet::new();
        let facts = Facts::read(&self.run, if self.seen_marked { &self.seen } else { &none }, aiming, first);
        for (i, (card, tile)) in self.cards.iter_mut().zip(&board.tiles).enumerate() {
            card.lit = facts.lit.contains(&card.id);
            // A card that has gone leaves as it was.
            if tile.state == "removed" && !card.painted.back.is_empty() {
                continue;
            }
            let now = look(tile, i, &facts, &self.strip);
            if now != card.look || card.painted.back.is_empty() {
                card.painted = paint::paint(&now, paint::sheet(), card.seed, self.reduce_motion);
                card.look = now;
            }
        }
    }

    pub fn mark_seen(&mut self, on: bool) {
        if on != self.seen_marked {
            self.seen_marked = on;
            self.repaint();
        }
    }

    pub fn show_seen(&mut self, ids: Vec<String>) {
        self.seen = ids.into_iter().collect();
        self.repaint();
    }

    fn deal(&mut self) {
        if self.reduce_motion || self.frame.w <= 0.0 {
            return;
        }
        let (count, deck) = (self.cards.len(), (self.frame.x + self.frame.w / 2.0, self.frame.y + self.frame.h * 1.1));
        for (i, card) in self.cards.iter_mut().enumerate() {
            card.motion.deal(deck, &card.place, i, count);
        }
    }

    pub fn set_frame(&mut self, frame: Rect) {
        if frame != self.frame {
            let opening = self.frame.w <= 0.0;
            self.frame = frame;
            self.relayout(false);
            if opening {
                self.deal();
            }
        }
    }

    /// Lays the board out in its frame. The run is given the column count that fits, so the neighbours the rules see
    /// are the ones on screen; a board that may not change (the Fold, a turn resolving) is drawn with its own.
    fn relayout(&mut self, glide: bool) {
        let above = rows_above(&self.run);
        let count = self.cards.len();
        if self.frame.w > 0.0 && !self.fixed_columns {
            let columns = responsive_columns(count, above, self.frame.w, self.frame.h, is_compact(self.frame));
            if let Some(next) = md_core::board_layout_rules::reflow_run_board(&self.run, columns as f64) {
                self.run = next;
            }
        }
        let columns = self.run.board.as_ref().map_or(1, md_core::board_turn_event_facts::safe_board_columns);
        self.grid = Grid::new(count, columns as u32, above, self.frame);
        for (i, card) in self.cards.iter_mut().enumerate() {
            let place = self.grid.place(i, &card.id);
            if glide && !self.reduce_motion && card.place.w > 0.0 {
                let shown = card.motion.pose(&card.place).center;
                card.motion.glide((shown[0], shown[1]), &place);
            }
            card.place = place;
        }
        self.props.read(&self.run, &self.grid, !glide);
    }

    /// Advances the host timers and the card animations by `dt` ms; a timer that runs out plays its command.
    /// `timers` is false under a sheet, and while the test player holds the board still.
    pub fn update(&mut self, dt: f64, timers: bool) {
        self.message_age_ms += dt;
        if self.painted_still != self.reduce_motion {
            self.painted_still = self.reduce_motion;
            self.cards.iter_mut().for_each(|c| c.look = CardLook::default());
            self.repaint();
        }
        if timers {
            match self.run.status.as_str() {
                "memorize" => {
                    self.memorize_ms -= dt;
                    if self.memorize_ms <= 0.0 {
                        self.command("phase.memorize_complete", json!({}));
                    }
                }
                "resolving" => {
                    if let Some(left) = self.resolve_ms.as_mut() {
                        *left -= dt;
                        if *left <= 0.0 {
                            self.resolve();
                        }
                    }
                }
                "playing" if self.armed.is_none() => {
                    self.idle_ms += dt;
                    if self.idle_ms > FINAL_PAIR_WAIT_MS && md_core::final_pair_rules::reveal_final_pair(&self.run).is_some() {
                        self.command("board.final_pair_reveal", json!({}));
                    }
                }
                "levelComplete" => self.clear_ms -= dt,
                _ => {}
            }
        }
        let status = self.run.status.clone();
        let step = if self.reduce_motion { 1.0 } else { dt as f32 / FLIP_MS };
        for card in &mut self.cards {
            let target = if card.face_up_in(&status) { 1.0 } else { 0.0 };
            card.flip = if card.flip < target { (card.flip + step).min(target) } else { (card.flip - step).max(target) };
            card.flash_ms = (card.flash_ms - dt as f32).max(0.0);
            card.motion.step(dt as f32);
            if self.reduce_motion && card.motion.busy() {
                card.motion.settle();
            }
        }
        self.effects.step(dt as f32);
        if self.reduce_motion {
            self.effects.clear();
        }
        self.props.step(dt as f32);
        if let Some(fire) = self.fire() {
            self.fire_clock += dt / 1000.0 * fire.pace * 2.2;
        }
    }

    /// The combo's fire on this board now.
    fn fire(&self) -> Option<Fire> {
        fire(self.hud.combo as f64, self.hud.tier == "fever", self.reduce_motion)
    }

    fn resolve(&mut self) {
        // A turn the reducer will not take would be asked again every frame.
        if !self.command("board.turn_resolve", json!({ "encorePairKeys": self.encore })) {
            self.resolve_ms = None;
        }
    }

    /// The player ends the run (`endRun`): it is over, and quit rather than lost.
    pub fn give_up(&mut self) {
        let mut run = self.run.clone();
        run.status = "gameOver".into();
        run.set("runEndReason", "quit".into());
        self.replace(run, "run.give_up", Vec::new());
    }

    /// The run as it is kept: paused, with the time its clocks have left. Between floors it is kept as it stands.
    pub fn paused(&self) -> RunState {
        let paused = md_core::run_timer_rules::pause_run(&self.run);
        let between_floors = paused.is_none();
        let mut run = paused.unwrap_or_else(|| self.run.clone());
        self.journal.write(&mut run);
        if between_floors {
            return run;
        }
        run.timer_state.memorize_remaining_ms = (self.run.status == "memorize").then_some(self.memorize_ms.max(0.0).round());
        run.timer_state.resolve_remaining_ms = self.resolve_ms.filter(|_| self.run.status == "resolving").map(|ms| ms.max(0.0).round());
        run
    }

    /// The cleared board has been looked at.
    pub fn clear_seen(&self) -> bool {
        self.run.status == "levelComplete" && self.clear_ms <= 0.0
    }

    /// True while any card is still turning or flashing.
    pub fn animating(&self) -> bool {
        let status = &self.run.status;
        self.cards.iter().any(|c| c.flash_ms > 0.0 || c.motion.busy() || (c.flip - if c.face_up_in(status) { 1.0 } else { 0.0 }).abs() > 1e-3)
    }

    pub fn memorize_left_ms(&self) -> Option<f64> {
        (self.run.status == "memorize").then_some(self.memorize_ms.max(0.0))
    }

    /// Ends the study now; the sooner, the more momentum it banks (`memorizeSkipReward`).
    pub fn start_early(&mut self) {
        let share = if self.memorize_window_ms > 0.0 { self.memorize_ms / self.memorize_window_ms } else { 0.0 };
        let momentum = if share >= SKIP_FULL_SHARE { 2 } else if share >= SKIP_MIN_SHARE { 1 } else { 0 };
        self.command("phase.memorize_complete", json!({ "skipMomentum": momentum }));
    }

    /// Goes on from a cleared floor: down, or to the end of the game where a table's last floor or a felled Warden is it.
    pub fn descend(&mut self) -> bool {
        if let Some(ended) = md_core::pass_and_play_rules::end_after_final_floor(&self.run) {
            self.replace(ended, "table.finished", Vec::new());
            return true;
        }
        if let Some(won) = md_core::warden_rules::end_run_after_warden_clear(&self.run) {
            self.replace(won, "warden.win", Vec::new());
            return true;
        }
        self.command("floor.advance", json!({}))
    }

    /// The Warden felled, the run goes on into Endless.
    pub fn descend_into_endless(&mut self) -> bool {
        let endless = md_core::warden_rules::descend_into_endless(&self.run);
        let cleared = std::mem::replace(&mut self.run, endless);
        let went = self.command("floor.advance", json!({}));
        if !went {
            self.run = cleared;
        }
        went
    }

    /// A card pressed, as the game reads it now: a Flurry grab, an armed tool's target, or a flip.
    pub fn press_card(&mut self, index: usize) {
        let Some(card) = self.cards.get(index) else { return };
        let (id, hidden) = (card.id.clone(), card.state == "hidden");
        if let Some(run) = md_core::pass_and_play_rules::acknowledge_handoff(&self.run) {
            self.run = run;
        }
        if let Some(tool) = self.armed {
            return self.aim(tool, id, index);
        }
        match self.run.status.as_str() {
            "memorize" if md_core::flurry_rules::can_flurry_grab(&self.run) => match md_core::flurry_rules::flurry_press(&self.run, &id) {
                Ok(next) => self.replace(next, "flurry", Vec::new()),
                Err(Refusal::Unsupported(feature)) => {
                    self.refused("flurry", &feature);
                }
            },
            // The Zone turns cards without resolving them.
            "playing" if self.run.get("zone").is_some_and(|z| !z.is_null()) => {
                self.act(Action::ZoneFlip { tile_id: id });
            }
            "playing" => {
                self.command("board.tile_flip", json!({ "targetTileId": id }));
            }
            // A third card is the Gambit's; a card already up says the miss has been seen.
            "resolving" if hidden && self.run.gambit_available_this_floor && !self.run.gambit_third_flip_used => {
                self.command("board.tile_flip", json!({ "targetTileId": id }));
            }
            "resolving" if !hidden => self.resolve(),
            _ => {}
        }
    }

    /// The armed tool has its trait, or the first of its two cards.
    pub fn has_choice(&self) -> bool {
        self.armed_with.is_some()
    }

    fn disarm(&mut self) {
        let was = self.armed.take().is_some();
        self.armed_with = None;
        if was {
            self.repaint();
        }
    }

    fn arm(&mut self, tool: Tool, words: &str) {
        self.armed = Some(tool);
        self.armed_with = None;
        self.repaint();
        self.say(words.to_string());
    }

    /// A dock tool pressed: it acts at once, or waits for its card; pressed again, it is put away.
    pub fn press_tool(&mut self, tool: Tool, tr: &md_ui::Tr) {
        if self.armed == Some(tool) {
            self.disarm();
            self.message.clear();
            return;
        }
        self.disarm();
        let face_up = self.run.board.as_ref().and_then(|b| b.flipped_tile_ids.first()).cloned().unwrap_or_default();
        match tool {
            Tool::Shuffle => { self.command("board.shuffle", json!({})); }
            Tool::Undo => { self.command("board.undo_resolve", json!({})); }
            Tool::Bomb => { self.command("board.bomb", json!({ "targetTileId": face_up })); }
            Tool::Crucible => { self.command("board.crucible", json!({ "targetTileId": face_up })); }
            Tool::StormGlass => { self.command("board.storm_glass", json!({})); }
            Tool::StillBell => { self.command("board.still_bell", json!({})); }
            Tool::Hold => {
                let holding = self.run.get("holding") == Some(&Value::Bool(true));
                self.act(if holding { Action::Release } else { Action::Hold });
            }
            Tool::Ignite => {
                let open = self.run.get("zone").is_some_and(|z| !z.is_null());
                self.act(if open { Action::ZoneResolve } else { Action::Ignite });
            }
            Tool::Reprise => { self.act(Action::Reprise); }
            Tool::MisersPurse if self.choices(tool, tr).is_empty() => { self.command("run.take_relic", json!({ "relicId": "misers_purse" })); }
            Tool::Swap => self.arm(tool, tr.t("Tap the first hidden tile to move")),
            Tool::Row => self.arm(tool, tr.t("Tap any tile to shuffle its row")),
            Tool::Peek | Tool::Pin | Tool::Meteor => self.arm(tool, tr.t("Tap hidden tile")),
            Tool::Sweep | Tool::Inscribe | Tool::Carve | Tool::MisersPurse => self.arm(tool, tr.t("Choose")),
        }
    }

    /// What an armed tool still asks for: (id, name).
    pub fn choices(&self, tool: Tool, tr: &md_ui::Tr) -> Vec<(String, String)> {
        use md_core::trait_charge_rules::{sweep_blocked, INSCRIBE_TRAITS, SWEEP_TRAITS};
        let named = |ids: Vec<&str>| {
            let name = |id: &str| match id {
                "echo" => tr.t("Echo").to_string(),
                "heavy" => tr.t("Heavy").to_string(),
                "conduit" => tr.t("Conduit").to_string(),
                "stasis" => tr.t("Stasis").to_string(),
                "up" => tr.t("Up").to_string(),
                "right" => tr.t("Right").to_string(),
                "down" => tr.t("Down").to_string(),
                "left" => tr.t("Left").to_string(),
                relic => tr.t(md_core::store_offer_rules::relic_title(relic)).to_string(),
            };
            ids.into_iter().map(|id| (id.to_string(), name(id))).collect::<Vec<_>>()
        };
        match tool {
            Tool::Sweep => named(SWEEP_TRAITS.into_iter().filter(|kind| !sweep_blocked(&self.run, kind)).collect()),
            Tool::Inscribe if self.armed_with.is_none() => named(INSCRIBE_TRAITS.to_vec()),
            Tool::Carve => named(vec!["up", "right", "down", "left"]),
            // With every slot held the purse needs a relic to replace; the rules take one of these four.
            Tool::MisersPurse if self.run.relics.len() >= 4 => {
                named(["deep_pockets", "gilded_chain", "long_look", "tallow_candle"].into_iter().filter(|id| self.run.has_relic(id)).collect())
            }
            _ => Vec::new(),
        }
    }

    pub fn press_choice(&mut self, id: String, tr: &md_ui::Tr) {
        match self.armed {
            Some(Tool::Sweep) => { self.command("board.sweep", json!({ "trait": id })); }
            Some(Tool::Carve) => { self.act(Action::Carve { direction: id }); }
            Some(Tool::MisersPurse) => { self.command("run.take_relic", json!({ "relicId": "misers_purse", "replaceRelicId": id })); }
            Some(Tool::Inscribe) => {
                self.say(tr.t("Tap hidden tile").to_string());
                self.armed_with = Some(id);
                return;
            }
            _ => {}
        }
        self.disarm();
    }

    /// An armed tool's card. A refused one leaves the tool in hand, with the reason shown.
    fn aim(&mut self, tool: Tool, id: String, index: usize) {
        let taken = match tool {
            Tool::Peek => self.command("board.peek", json!({ "targetTileId": id })),
            Tool::Pin => self.command("board.pin_toggle", json!({ "targetTileId": id })),
            Tool::Meteor => self.command("board.meteor", json!({ "targetTileId": id })),
            Tool::Row => {
                let columns = self.run.board.as_ref().map_or(1, md_core::board_turn_event_facts::safe_board_columns);
                self.command("board.region_shuffle", json!({ "rowIndex": index / columns }))
            }
            Tool::Swap => match self.armed_with.take() {
                None => {
                    self.armed_with = Some(id);
                    self.repaint();
                    return;
                }
                Some(first) => self.command("board.tile_swap", json!({ "firstTileId": first, "secondTileId": id })),
            },
            Tool::Inscribe => match self.armed_with.clone() {
                Some(kind) => self.command("board.inscribe", json!({ "targetTileId": id, "trait": kind })),
                None => return,
            },
            _ => true,
        };
        if taken {
            self.disarm();
        }
    }

    /// The card as it is drawn: its element and the marks on each side.
    pub(crate) fn look(&self, index: usize) -> &CardLook {
        &self.cards[index].look
    }

    pub(crate) fn columns(&self) -> usize {
        self.grid.columns.max(1) as usize
    }

    /// The whole board as quads, in the order they lie: what is under the cards, the cards, what is over them.
    pub fn card_instances(&self, out: &mut Vec<CardInstance>) {
        out.clear();
        let fire = self.fire();
        let mut burning = 0;
        if let Some(fire) = fire.filter(|f| f.fever) {
            // Fever: the table itself is lit.
            let breath = 0.8 + 0.2 * (self.fire_clock * 0.35).sin() as f32;
            let (x, y, w, h) = (self.frame.x, self.frame.y, self.frame.w, self.frame.h);
            out.push(CardInstance {
                kind: md_render::cards::KIND_LIGHT,
                center: [x + w / 2.0, y + h / 2.0],
                size: [w * 1.3, h * 1.3],
                color: rgba(0xff9a3a, 0.34 * fire.reach as f32 * breath),
                ..Default::default()
            });
        }
        self.props.draw_under(out);
        // Cards in the air are drawn over those that lie.
        for flying in [false, true] {
            for card in &self.cards {
                if card.motion.busy() == flying && (card.state != "removed" || card.motion.leaving()) {
                    self.draw_card(card, fire, &mut burning, out);
                }
            }
        }
        self.props.draw_over(out, self.reduce_motion);
        self.effects.draw(out);
        let knock = self.effects.knock(self.grid.scale);
        if knock != (0.0, 0.0) {
            out.iter_mut().for_each(|q| q.center = [q.center[0] + knock.0, q.center[1] + knock.1]);
        }
    }

    fn draw_card(&self, card: &CardView, fire: Option<Fire>, burning: &mut usize, out: &mut Vec<CardInstance>) {
        let pose = card.motion.pose(&card.place);
        if pose.alpha <= 0.0 {
            return;
        }
        // Slow at both ends of the turn.
        let turn = card.flip * card.flip * (3.0 - 2.0 * card.flip);
        let up = turn > 0.5;
        let start = out.len();
        if let Some(fire) = fire.filter(|f| f.takes(card.seed, card.state != "hidden", *burning)) {
            *burning += 1;
            out.push(fire.quad(card.seed, self.fire_clock, card.state != "hidden"));
        }
        let body = out.len();
        out.extend_from_slice(if up { &card.painted.face } else { &card.painted.back });
        if pose.hurt > 0.0 {
            let redden = |c: u8, to: f32| (c as f32 * (1.0 + (to - 1.0) * pose.hurt)) as u8;
            let c = &mut out[body].color;
            (c[1], c[2]) = (redden(c[1], 0.7), redden(c[2], 0.65));
        }
        if card.flash_ms > 0.0 {
            out.push(paint::rim(rgba(card.flash, (card.flash_ms / 400.0).min(1.0)), 0.012, 0.016));
        }
        for quad in &mut out[start..] {
            quad.center = pose.center;
            quad.size = pose.size;
            quad.turn = turn;
            quad.tilt = pose.tilt;
            quad.lift = pose.lift;
            quad.pitch = pose.pitch;
            if pose.alpha < 1.0 {
                quad.color[3] = (quad.color[3] as f32 * pose.alpha) as u8;
            }
        }
    }
}
