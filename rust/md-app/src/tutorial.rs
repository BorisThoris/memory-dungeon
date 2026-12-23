//! Lessons of the Tutorial Hall (`tutorial-hall.ts`): a small board that the game's own rules play, one shown card at a
//! time. A lesson borrows the shell's game while it is open; nothing of it reaches the save.

use crate::game::Game;
use crate::platform;
use crate::shell::{Sheet, Shell};
use md_core::{CreateRunOptions, RunState};
use md_ui::data::tutorial_text::LESSONS;
use md_ui::data::Lesson;
use md_ui::screens::tutorial::{Guide, Phase};
use md_ui::screens::Page;
use md_ui::ui::Rect;
use md_ui::Tr;
use serde_json::{json, Value};

const SEED: f64 = 90210.0;

pub struct Session {
    lesson: &'static Lesson,
    step: usize,
    phase: Phase,
    second: bool,
    strayed: bool,
}

/// The run a lesson starts from (`createTutorialRun`).
fn lesson_run(lesson: &Lesson) -> Result<RunState, String> {
    let options = CreateRunOptions { run_seed: SEED, game_mode: Some("endless".into()), echo_feedback_enabled: Some(false), ..Default::default() };
    let run = md_core::create_run(&options).map_err(|e| format!("{e:?}"))?;
    let begin = json!({ "schemaVersion": 1, "commandId": "lesson:0", "type": "phase.memorize_complete" });
    let run = md_core::gameplay_core::reduce_gameplay_command(&run, &begin).map_err(|e| format!("{e:?}"))?.run;
    let mut run = serde_json::to_value(&run).map_err(|e| e.to_string())?;
    let tiles: Value = serde_json::from_str(lesson.tiles).map_err(|e| e.to_string())?;
    let ground: Value = serde_json::from_str(lesson.ground).map_err(|e| e.to_string())?;
    let set = |into: &mut Value, changes: Value| {
        if let (Some(into), Value::Object(changes)) = (into.as_object_mut(), changes) {
            into.extend(changes);
        }
    };
    set(&mut run["stats"], json!({ "currentStreak": 0, "highestLevel": 4 }));
    set(
        &mut run["board"],
        json!({
            "level": 4, "rows": 3, "columns": 4, "pairCount": 6, "matchedPairs": 0, "flippedTileIds": [],
            "cursedPairKey": null, "wardPairKey": null, "bountyPairKey": null, "featuredObjectiveId": null,
            "tiles": tiles, "elementalGround": ground,
        }),
    );
    set(
        &mut run,
        json!({
            "status": "playing", "activeMutators": [], "turnsThisFloor": 0, "missBank": [{ "floor": 4, "misses": 3 }],
            "realmId": lesson.realm, "realmSeverity": "calm", "realmSecondaryId": null, "elementResonance": {}, "elementStreak": null,
        }),
    );
    serde_json::from_value(run).map_err(|e| e.to_string())
}

/// What a reaction did, in words (`elementReactionResult`), when the last match set one off by its elements.
fn reaction(tr: &Tr, run: &RunState) -> Option<String> {
    let cast = run.board.as_ref()?.rest.get("elementCast")?;
    let impact = cast.get("reactions")?.as_array()?.iter().find(|r| r.get("scope").and_then(Value::as_str) == Some("streak"))?;
    let changes = impact.get("changes").and_then(Value::as_array).cloned().unwrap_or_default();
    let mut parts = Vec::new();
    // The TypeScript has these words, but for one, in English only.
    for (effect, word) in [("doused", "doused"), ("revealed", "revealed"), ("growth-cleared", tr.t("growth cleared")), ("thawed", "thawed"), ("ripened", "ripened"), ("charged", "charged")] {
        let mut tiles: Vec<&str> = changes.iter().filter(|c| c["effect"] == effect).filter_map(|c| c["tileId"].as_str()).collect();
        tiles.sort_unstable();
        tiles.dedup();
        if !tiles.is_empty() {
            parts.push(format!("{} {word}", tiles.len()));
        }
    }
    let amount = |key: &str| Some(md_core::state::nni_value(impact.get(key))).filter(|n| *n > 0.0).map(|n| n.to_string());
    parts.extend(amount("gold").map(|n| tr.f("+{0} gold", &[&n])));
    parts.extend(amount("score").map(|n| tr.f("+{0} score", &[&n])));
    parts.extend(amount("stillTurns").map(|n| tr.f("{0} calm turns", &[&n])));
    parts.extend(amount("resonanceGain").map(|n| tr.f("+{0} Water & Grove", &[&n])));
    Some(if parts.is_empty() { tr.t("No cards changed").to_string() } else { parts.join(" · ") })
}

impl Session {
    pub fn target(&self) -> Option<&'static str> {
        (self.phase == Phase::Select).then(|| self.lesson.steps[self.step].0[usize::from(self.second)])
    }

    /// A card pressed: the one shown is turned, any other is only told of.
    fn press(&mut self, game: &mut Game, index: usize) {
        let (Some(target), Some(card)) = (self.target(), game.cards.get(index)) else { return };
        self.strayed = card.id != target;
        let up = |game: &Game| game.run.board.as_ref().map_or(0, |b| b.flipped_tile_ids.len());
        let before = up(game);
        if self.strayed {
            return;
        }
        game.press_card(index);
        if up(game) > before {
            self.phase = if self.second { Phase::Resolve } else { Phase::Select };
            self.second = !self.second;
        }
    }

    fn update(&mut self, game: &mut Game, dt: f64) {
        game.update(dt, self.phase == Phase::Resolve);
        if self.phase == Phase::Resolve && game.status() != "resolving" {
            self.phase = Phase::Result;
        }
    }

    pub fn guide<'a>(&self, tr: &Tr, game: &'a Game, scale: f32) -> Guide<'a> {
        let streak = game.run.get("elementStreak").and_then(|s| Some((s.get("suit")?.as_str()?, s.get("links")?.as_f64()? as u32)));
        let card = self.target().and_then(|id| game.cards.iter().find(|card| card.id == id));
        Guide {
            lesson: self.lesson,
            step: self.step,
            second: self.second,
            phase: self.phase,
            strayed: self.strayed,
            combo: game.hud.combo,
            streak,
            reaction: if self.phase == Phase::Result { reaction(tr, &game.run) } else { None },
            target: card.map(|card| {
                let r = card.place.rect();
                Rect::new(r.x / scale, r.y / scale, r.w / scale, r.h / scale)
            }),
        }
    }
}

impl Shell {
    /// Opens a lesson, or begins it again.
    pub(crate) fn begin_lesson(&mut self, id: &str) {
        let Some(lesson) = LESSONS.iter().find(|lesson| lesson.id == id) else { return };
        match lesson_run(lesson) {
            Ok(run) => {
                let mut game = Game::new(run);
                game.fixed_columns = true;
                game.reduce_motion = self.settings().reduce_motion;
                self.game = Some(game);
                self.lesson = Some(Session { lesson, step: 0, phase: Phase::Select, second: false, strayed: false });
                self.open(Sheet::None);
            }
            Err(e) => platform::log(&format!("lesson {id}: {e}")),
        }
    }

    pub(crate) fn leave_lesson(&mut self) {
        let Some(session) = self.lesson.take() else { return };
        self.game = None;
        self.open_page(Sheet::Page(Page::Tutorial));
        self.show_section(session.lesson.category);
    }

    pub(crate) fn next_step(&mut self) {
        let Some(session) = self.lesson.as_mut() else { return };
        self.focus = None;
        if session.phase == Phase::Complete {
            self.leave_lesson();
        } else if session.phase == Phase::Result {
            if session.step + 1 < session.lesson.steps.len() {
                session.step += 1;
                session.phase = Phase::Select;
            } else {
                session.phase = Phase::Complete;
                if !self.practised.contains(&session.lesson.id) {
                    self.practised.push(session.lesson.id);
                }
            }
        }
    }

    pub(crate) fn update_lesson(&mut self, dt: f64) {
        if let (Some(session), Some(game)) = (self.lesson.as_mut(), self.game.as_mut()) {
            session.update(game, dt);
        }
    }

    pub(crate) fn lesson_card(&mut self, index: usize) {
        if let (Some(session), Some(game)) = (self.lesson.as_mut(), self.game.as_mut()) {
            session.press(game, index);
        }
    }

    pub(crate) fn offers_lesson_card(&self) -> bool {
        self.lesson.as_ref().and_then(Session::target).is_some()
    }

    /// Enter with nothing chosen does the lesson's next thing.
    pub(crate) fn lesson_enter(&mut self) {
        let target = self.lesson.as_ref().and_then(Session::target);
        match target.and_then(|id| self.game.as_ref()?.cards.iter().position(|card| card.id == id)) {
            Some(index) => self.lesson_card(index),
            None => self.next_step(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every lesson plays to its end card by card, and ends in what it teaches.
    #[test]
    fn every_lesson_plays_by_the_rules() {
        for lesson in LESSONS {
            let mut game = Game::new(lesson_run(lesson).unwrap());
            // A wide window does not reflow the board: the rules' neighbours stay the lesson's.
            game.fixed_columns = true;
            game.set_frame(md_render::layout::Rect { x: 0.0, y: 0.0, w: 1600.0, h: 400.0 });
            assert_eq!(md_core::board_turn_event_facts::safe_board_columns(game.run.board.as_ref().unwrap()), 4, "{}", lesson.id);
            let mut session = Session { lesson, step: 0, phase: Phase::Select, second: false, strayed: false };
            for step in 0..lesson.steps.len() {
                session.step = step;
                session.phase = Phase::Select;
                for _ in 0..2 {
                    let target = session.target().unwrap();
                    let wrong = game.cards.iter().position(|c| c.id != target && c.state == "hidden").unwrap();
                    session.press(&mut game, wrong);
                    assert!(session.strayed, "{}", lesson.id);
                    let index = game.cards.iter().position(|c| c.id == target).unwrap();
                    session.press(&mut game, index);
                }
                assert_eq!(session.phase, Phase::Resolve, "{} step {step}: {}", lesson.id, game.message);
                for _ in 0..400 {
                    session.update(&mut game, 50.0);
                }
                assert_eq!(session.phase, Phase::Result, "{} step {step}: {}", lesson.id, game.message);
            }
            if !lesson.reaction.is_empty() {
                let event = game.run.get("lastRealmEvent").and_then(|e| e.get("kind")).and_then(Value::as_str);
                assert_eq!(event, Some(lesson.reaction), "{}", lesson.id);
                assert!(reaction(&Tr::english(), &game.run).is_some(), "{}", lesson.id);
            }
            let combo = if lesson.id == "combo" { 0 } else { lesson.steps.len() as u32 };
            assert_eq!(game.hud.combo, combo, "{}", lesson.id);
        }
    }
}
