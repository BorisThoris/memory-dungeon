//! Choose Your Path (`ChooseYourPathScreen.tsx`): the ways to start a run, the setup of a Classic one, and the authored
//! challenges. What is chosen is a `ClassicSetup`; a Start button carries the run it starts.

use super::archive::{self, Card, Frame};
use super::page::{self, fitted, outlined, outlined_to};
use super::{trial, MenuPress, Pick, Press};
use crate::art::WARES;
use crate::data::archive_text::COSMETICS;
use crate::data::setup_text::{CAMPS, DEPTHS, KITS, TABLE, TABLE_NOTE};
use crate::text::Face;
use crate::ui::{danger, faint, gold, ink, line, muted, style, Align, Rect, Ui};
use crate::{archive_model, trial_model, Tr};
use md_platform::run_start::{ClassicSetup, RunSetup, AUTHORED_CHALLENGES};
use md_platform::trials::{daily_date_key_utc, trial_modifiers, weekly_week_key_utc};
use md_platform::SaveData;
use md_render::srgb;

/// The field a run's key is typed or pasted into.
#[derive(Clone, Debug, Default)]
pub struct KeyField {
    pub text: String,
    pub typing: bool,
    /// What was in it could not be played.
    pub refused: bool,
}

pub struct Path<'a> {
    pub save: &'a SaveData,
    pub section: &'a str,
    pub listing: bool,
    pub scroll: f32,
    pub setup: &'a ClassicSetup,
    pub key: &'a KeyField,
    /// The clock as the page opened: the day and the week it speaks of.
    pub now_ms: f64,
}

/// The Depths the player has opened.
pub fn depths_open(save: &SaveData) -> usize {
    save.player_stats.descent.as_ref().map_or(0, |descent| descent.best_depth.0 as usize).min(DEPTHS.len())
}

fn evolve_open(save: &SaveData) -> bool {
    archive_model::unlocked(save, "option:camp_evolve")
}

/// Changes the setup by one choice.
pub fn pick(setup: &mut ClassicSetup, save: &SaveData, pick: Pick) {
    let named = |id: &str| Some(id.to_string()).filter(|id| !id.is_empty());
    match pick {
        Pick::Camp(id) => setup.camp = named(id),
        Pick::Kit(id) => setup.kit = named(id),
        Pick::Depth(depth) => setup.depth = depth.min(depths_open(save)) as f64,
        Pick::Scholar => setup.scholar = !setup.scholar,
        Pick::PinVow => setup.pin_vow = !setup.pin_vow,
        Pick::Calm => setup.calm = !setup.calm,
        Pick::Wild => setup.wild = !setup.wild,
        Pick::Unrecorded => setup.unrecorded = !setup.unrecorded,
    }
}

const NUMERALS: [&str; 6] = ["I", "II", "III", "IV", "V", "VI"];

/// One way to start: its name, a note on it, what it is, and its buttons (words, what they do, the main one).
struct Entry {
    title: String,
    note: String,
    /// Shown as a mark of its own: a line in ink.
    marks: Vec<String>,
    words: String,
    buttons: Vec<(String, Press, bool)>,
}

fn entry(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, at: usize, entry: &Entry) -> f32 {
    let side = ui.w >= 720.0;
    let left = x + 42.0;
    let mut right = x + w;
    if side {
        for (words, press, main) in entry.buttons.iter().rev() {
            right = outlined_to(ui, right, y + 14.0, 42.0, words, Some(press.clone()), *main) - 10.0;
        }
    }
    let room = right - left - 12.0;
    ui.text(x + 2.0, y + 34.0, style(Face::Title, 17.0, gold()), Align::Left, NUMERALS[at]);
    let title = fitted(ui, style(Face::Title, 25.0, if at == 0 { gold() } else { ink() }), room, &entry.title);
    let used = ui.text(left, y + 35.0, title, Align::Left, &entry.title);
    let mut below = y + 58.0;
    let note = style(Face::BodyItalic, 14.5, gold());
    if !entry.note.is_empty() {
        // Beside the name where there is room for it.
        if used + 16.0 + ui.text_width(note, &entry.note) < room {
            ui.text(left + used + 16.0, y + 34.0, note, Align::Left, &entry.note);
        } else {
            let note = fitted(ui, note, room, &entry.note);
            ui.text(left, below, note, Align::Left, &entry.note);
            below += 21.0;
        }
    }
    for mark in &entry.marks {
        let s = style(Face::Body, ui.reading(14.5), ink());
        below = ui.paragraph(left, below, room, s, Align::Left, mark);
    }
    let s = style(Face::Body, ui.reading(14.0), muted());
    below = ui.paragraph(left, below, room, s, Align::Left, &entry.words) - 6.0;
    if !side && !entry.buttons.is_empty() {
        let count = entry.buttons.len() as f32;
        let each = (x + w - left - 8.0 * (count - 1.0)) / count;
        for (i, (words, press, main)) in entry.buttons.iter().enumerate() {
            outlined(ui, Rect::new(left + i as f32 * (each + 8.0), below, each, 44.0), words, Some(press.clone()), *main);
        }
        below += 56.0;
    }
    let end = below.max(y + 68.0);
    ui.rule(x, end, w, line());
    end + 1.0
}

fn trial_entry(tr: &Tr, save: &SaveData, key: &str, words: &str, setup: RunSetup) -> Entry {
    let spent = trial_model::attempt(save, key);
    let note = match spent {
        Some(day) if day.ended => tr.f("Counted: floor {0}, {1} score", &[&day.floor.0.to_string(), &tr.number(day.score.0)]),
        Some(_) => tr.t("Counted: the descent was left unfinished").into(),
        None => format!("{} · UTC", trial::date(tr, key)),
    };
    let modifiers = trial_modifiers(key).into_iter().map(|modifier| {
        let (name, does) = trial::modifier(tr, modifier);
        format!("{name}. {does}")
    });
    let start = if spent.is_some() { tr.t("Play it again") } else { tr.t("Descend") };
    Entry {
        title: trial::title(tr, key).into(),
        note,
        marks: modifiers.chain(trial::record(tr, save, key)).collect(),
        words: words.into(),
        buttons: vec![(start.into(), Press::Start(setup), spent.is_none())],
    }
}

fn runs(ui: &mut Ui<Press>, tr: &Tr, path: &Path, x: f32, y: f32, w: f32) -> f32 {
    let save = path.save;
    let fresh = !save.onboarding_dismissed;
    let done = archive_model::challenges_done(save).len().to_string();
    let entries = [
        Entry {
            title: tr.t("Classic Dungeon").into(),
            note: tr.t("Recommended").into(),
            marks: Vec::new(),
            words: if fresh {
                tr.t("A memory game with chain reactions. Your first floor shows you how.")
            } else {
                tr.t("Match pairs. Set off cascades. Clear each floor before you run out of turns.")
            }
            .into(),
            buttons: vec![
                (tr.t("Start run").into(), Press::Play, true),
                (tr.t("Set up your run").into(), Press::Menu(MenuPress::Section("setup")), false),
            ],
        },
        trial_entry(
            tr,
            save,
            &daily_date_key_utc(path.now_ms),
            tr.t("One board for every player today, in the UTC day. Your first descent counts for the day; any after it plays the same board without counting."),
            RunSetup::Daily,
        ),
        trial_entry(
            tr,
            save,
            &weekly_week_key_utc(path.now_ms),
            tr.t("One run for every player this week, with the same modifiers. Your first descent counts for the week; any after it plays the same run without counting."),
            RunSetup::Weekly,
        ),
        Entry {
            title: tr.t("Challenges").into(),
            note: tr.f("{0} of {1} completed", &[&done, &AUTHORED_CHALLENGES.len().to_string()]),
            marks: Vec::new(),
            words: tr.t("Hand-made runs with a fixed setup on a fresh board. Fell the Warden to complete one; a few name a title.").into(),
            buttons: vec![(tr.t("Open").into(), Press::Menu(MenuPress::Section("challenges")), false)],
        },
        Entry {
            title: tr.t("Pass and Play").into(),
            note: tr.t("Same device").into(),
            marks: vec![tr.say(TABLE)],
            words: tr.t(TABLE_NOTE).into(),
            buttons: [2.0, 3.0, 4.0].map(|seats: f64| (tr.f("{0} players", &[&seats.to_string()]), Press::Start(RunSetup::Table { seats }), false)).into(),
        },
    ];
    let mut y = y;
    for (i, way) in entries.iter().enumerate() {
        y = entry(ui, x, y, w, i, way);
    }
    shared_run(ui, tr, path.key, x, y, w, entries.len())
}

/// The last way: a run someone else played, by its key.
fn shared_run(ui: &mut Ui<Press>, tr: &Tr, key: &KeyField, x: f32, y: f32, w: f32, at: usize) -> f32 {
    let left = x + 42.0;
    ui.text(x + 2.0, y + 34.0, style(Face::Title, 17.0, gold()), Align::Left, NUMERALS[at]);
    let s = fitted(ui, style(Face::Title, 25.0, ink()), x + w - left, tr.t("Play a shared run"));
    ui.text(left, y + 35.0, s, Align::Left, tr.t("Play a shared run"));
    let play = (!key.text.trim().is_empty()).then_some(Press::Menu(MenuPress::PlayKey));
    let button = outlined_to(ui, x + w, y + 52.0, 46.0, tr.t("Play it"), play, true);
    let field = Rect::new(left, y + 52.0, (button - left - 10.0).min(560.0), 46.0);
    let lit = ui.press(field, Press::Menu(MenuPress::TypeKey));
    ui.round(field, 4.0, srgb(21, 21, 25, 255));
    ui.stroke(field, 4.0, 1.0, if key.typing { gold() } else if lit { line() } else { page::hairline() });
    let (inner, base) = (field.w - 24.0, field.cy() + 5.0);
    let mut caret = field.x + 12.0;
    if key.text.is_empty() && !key.typing {
        let s = fitted(ui, style(Face::BodyItalic, 15.0, faint()), inner, tr.t("Paste a run key"));
        ui.text(caret, base, s, Align::Left, tr.t("Paste a run key"));
    } else {
        // A long text shows its end, where it is being typed.
        let s = style(Face::Sans, 15.0, ink());
        let mut shown = key.text.as_str();
        while ui.text_width(s, shown) > inner {
            let mut rest = shown.chars();
            rest.next();
            shown = rest.as_str();
        }
        caret += ui.text(caret, base, s, Align::Left, shown);
    }
    if key.typing {
        ui.fill(Rect::new(caret + 1.0, field.y + 12.0, 1.5, field.h - 24.0), gold());
    }
    let y = field.bottom() + 24.0;
    if key.refused {
        ui.text(left, y, style(Face::Body, 14.5, danger()), Align::Left, tr.t("That is not a run key."));
    }
    y + 12.0
}

/// A choice's line: a mark that says whether it is taken, a picture if it has one, its name and words.
#[allow(clippy::too_many_arguments)]
fn choice(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, on: bool, art: Option<&str>, name: &str, words: &str, note: &str, pick: Pick) -> f32 {
    let left = x + 36.0 + if art.is_some() { 46.0 } else { 0.0 };
    let room = x + w - left - 10.0;
    let (big, small) = (style(Face::Body, 15.5, if on { gold() } else { ink() }), style(Face::Body, ui.reading(13.5), muted()));
    let count = |ui: &mut Ui<Press>, s, text: &str| if text.is_empty() { 0.0 } else { ui.line_count(s, room, text) as f32 };
    let h = 20.0 + count(ui, big, name) * 22.0 + count(ui, small, words) * small.size * 1.5 + count(ui, small, note) * small.size * 1.5;
    let r = Rect::new(x, y, w, h.max(if art.is_some() { 54.0 } else { 44.0 }));
    let lit = ui.press(r, Press::Menu(MenuPress::Pick(pick)));
    if lit || on {
        ui.fill(r, srgb(225, 173, 102, if on { 26 } else { 16 }));
    }
    let mark = Rect::new(x + 10.0, r.y + 15.0, 14.0, 14.0);
    ui.stroke(mark, 7.0, 1.0, if on { gold() } else { muted() });
    if on {
        ui.round(mark.inset(3.5), 3.5, gold());
    }
    if let Some(id) = art.filter(|id| !id.is_empty()) {
        ui.icon(Rect::new(x + 34.0, r.y + 8.0, 38.0, 38.0), if WARES.contains(&id) { "ware" } else { "relic" }, id, [255; 4]);
    }
    let mut at = r.y + if words.is_empty() { (r.h - count(ui, big, name) * 22.0) / 2.0 + 16.0 } else { 25.0 };
    for line in ui.lines(big, room, name) {
        ui.text(left, at, big, Align::Left, &line);
        at += 22.0;
    }
    at -= 1.0;
    if !words.is_empty() {
        at = ui.paragraph(left, at, room, small, Align::Left, words);
    }
    if !note.is_empty() {
        let s = crate::ui::Style { color: gold(), ..small };
        ui.paragraph(left, at, room, s, Align::Left, note);
    }
    ui.rule(x, r.bottom(), w, page::soft_line());
    r.bottom() + 1.0
}

/// A group's name and what it is about; returns the y below them.
fn group(ui: &mut Ui<Press>, x: f32, y: f32, w: f32, name: &str, hint: &str) -> f32 {
    let y = page::heading(ui, x, y, w, name);
    let s = style(Face::BodyItalic, ui.reading(13.5), muted());
    ui.paragraph(x + 2.0, y + 20.0, w - 4.0, s, Align::Left, hint) - 8.0
}

fn kits(ui: &mut Ui<Press>, tr: &Tr, path: &Path, x: f32, y: f32, w: f32) -> f32 {
    let mut y = group(ui, x, y, w, tr.t("Starting kit"), tr.t("Swap what the run starts with. A kit trades, it never adds: every one gives something up."));
    // Where the Warden has fallen to this start.
    let mark = |id: &str| match path.save.player_stats.kit_marks.as_ref().and_then(|marks| marks.get(id)).map(|depth| depth.0) {
        None => String::new(),
        Some(0.0) => tr.t("Marked: the Warden fell to this start.").to_string(),
        Some(depth) => tr.f("Marked: the Warden fell to this start at Depth {0}.", &[&depth.to_string()]),
    };
    let held = path.setup.kit.as_deref();
    y = choice(ui, x, y, w, held.is_none(), Some(""), tr.t("No kit"), tr.t("One peek, one bomb, three lives."), &mark("plain"), Pick::Kit(""));
    for kit in KITS {
        y = choice(ui, x, y, w, held == Some(kit.id), Some(kit.art), tr.t(kit.name), tr.t(kit.words), &mark(kit.id), Pick::Kit(kit.id));
    }
    let bans = archive_model::bans(path.save).len();
    if bans > 0 {
        let words = tr.plural(bans as u64, "{0} relic is banned from the shelf (Collection, Relics).", "{0} relics are banned from the shelf (Collection, Relics).");
        y = page::prose(ui, x, y, w, &words);
    }
    y + 14.0
}

/// The Depth: one step down or up, and a mark for each rung, lit up to the one chosen.
fn depth(ui: &mut Ui<Press>, tr: &Tr, path: &Path, x: f32, y: f32, w: f32) -> f32 {
    let open = depths_open(path.save);
    if open == 0 {
        return y;
    }
    let mut y = group(ui, x, y, w, tr.t("Depth"), tr.t("Every rung up to the Depth you pick is in play. Fell the Warden to open the next.")) + 4.0;
    let at = path.setup.depth as usize;
    for (left, to, plus) in [(x, at.checked_sub(1), false), (x + w - 44.0, Some(at + 1).filter(|to| *to <= open), true)] {
        let r = Rect::new(left, y, 44.0, 44.0);
        outlined(ui, r, "", to.map(|to| Press::Menu(MenuPress::Pick(Pick::Depth(to)))), false);
        let color = if to.is_some() { gold() } else { faint() };
        ui.fill(Rect::new(r.cx() - 7.0, r.cy() - 0.75, 14.0, 1.5), color);
        if plus {
            ui.fill(Rect::new(r.cx() - 0.75, r.cy() - 7.0, 1.5, 14.0), color);
        }
    }
    let name = match at {
        0 => tr.t("Depth 0 · the Descent as it is").to_string(),
        _ => tr.f("Depth {0} · {1}", &[&at.to_string(), tr.t(DEPTHS[at - 1].0)]),
    };
    ui.label(Rect::new(x + 52.0, y, w - 104.0, 44.0), style(Face::Title, 21.0, gold()), &name);
    y += 54.0;
    let each = w / DEPTHS.len() as f32;
    for rung in 1..=DEPTHS.len() {
        let color = if rung <= at { gold() } else if rung <= open { muted() } else { page::hairline() };
        ui.fill(Rect::new(x + (rung - 1) as f32 * each + 1.5, y, each - 3.0, if rung <= at { 5.0 } else { 3.0 }), color);
    }
    y += 6.0;
    // The rungs in play, the newest first.
    for rung in DEPTHS[..at].iter().rev() {
        y = page::prose(ui, x, y, w, &format!("{}. {}", tr.t(rung.0), tr.t(rung.1)));
    }
    let words = tr.f("Depth {0} of {1} open: the Warden you felled lit the first.", &[&open.to_string(), &DEPTHS.len().to_string()]);
    let s = style(Face::BodyItalic, ui.reading(13.5), muted());
    ui.paragraph(x + 2.0, y + 22.0, w - 4.0, s, Align::Left, &words) + 8.0
}

fn vows_and_pacing(ui: &mut Ui<Press>, tr: &Tr, path: &Path, x: f32, y: f32, w: f32) -> f32 {
    let setup = path.setup;
    let mut y = group(ui, x, y, w, tr.t("Vows"), tr.t("Extra restrictions."));
    y = choice(ui, x, y, w, setup.scholar, None, tr.t("Scholar: no shuffle, no destroy"), "", "", Pick::Scholar);
    y = choice(ui, x, y, w, setup.pin_vow, None, tr.t("Pin vow: ten pins for the whole run"), "", "", Pick::PinVow) + 14.0;
    let hint = tr.t("Calm gives a longer look at the board and slower turns, and a miss waits for you while a Gambit or Undo is in hand. More help: Settings › Gameplay › Assist.");
    y = group(ui, x, y, w, tr.t("Pacing"), hint);
    y = choice(ui, x, y, w, setup.calm, None, tr.t("Calm: slower resolves"), "", "", Pick::Calm);
    y = choice(ui, x, y, w, setup.wild, None, tr.t("Wild: a joker tile and a chaotic floor set"), "", "", Pick::Wild);
    choice(ui, x, y, w, setup.unrecorded, None, tr.t("Do not record this run"), "", "", Pick::Unrecorded) + 14.0
}

fn camp(ui: &mut Ui<Press>, tr: &Tr, path: &Path, x: f32, y: f32, w: f32) -> f32 {
    let mut y = group(ui, x, y, w, tr.t("Automatic camp spending"), tr.t("One reward every 3 floors. Default keeps the current balanced policy."));
    let held = path.setup.camp.as_deref().unwrap_or("");
    for (id, name) in CAMPS.iter().filter(|(id, _)| *id != "evolve" || evolve_open(path.save)) {
        y = choice(ui, x, y, w, held == *id, None, tr.t(name), "", "", Pick::Camp(id));
    }
    y + 14.0
}

fn challenges(ui: &mut Ui<Press>, tr: &Tr, path: &Path, x: f32, y: f32, w: f32) -> f32 {
    let done = archive_model::challenges_done(path.save);
    let y = page::prose(ui, x, y - 10.0, w, tr.t("Fell the Warden under the setup to complete a challenge. Nothing here changes any other run.")) + 12.0;
    let cards = AUTHORED_CHALLENGES.iter().map(|challenge| {
        let finished = done.contains(&challenge.id);
        let mut status = trial::setup(tr, &challenge.setup());
        if let Some(title) = COSMETICS.iter().find(|item| item.challenge == challenge.id) {
            status.push(tr.f("Title: {0}", &[&tr.say(title.label)]));
        }
        Card {
            kicker: if finished { tr.t("Completed").into() } else { String::new() },
            title: tr.t(challenge.name).into(),
            words: tr.t(challenge.premise).into(),
            status: status.join(" · "),
            lit: finished,
            press: Some(Press::Start(RunSetup::Challenge(challenge.id.into()))),
        }
    });
    archive::cards(ui, x, y, w, 300.0, cards.collect())
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, path: &Path) -> f32 {
    let done = archive_model::challenges_done(path.save).len();
    let sections = vec![
        ("runs", tr.t("The runs").to_string(), String::new()),
        ("setup", tr.t("Set up your run").to_string(), String::new()),
        ("challenges", tr.t("Challenges").to_string(), format!("{done}/{}", AUTHORED_CHALLENGES.len())),
    ];
    let current = sections.iter().find(|s| s.0 == path.section).map_or("runs", |s| s.0);
    let frame = Frame {
        title: "Choose your path",
        note: tr.t("Every descent begins with a road taken.").into(),
        sections,
        current,
        listing: path.listing,
        scroll: path.scroll,
    };
    if current != "setup" || path.listing {
        return archive::frame(ui, tr, &frame, |ui, x, y, w| match current {
            "challenges" => challenges(ui, tr, path, x, y, w),
            _ => runs(ui, tr, path, x, y - 8.0, w),
        });
    }
    let foot = 62.0;
    let max = archive::frame_over(ui, tr, &frame, foot, |ui, x, y, w| {
        if w < 760.0 {
            let y = kits(ui, tr, path, x, y - 8.0, w);
            let y = depth(ui, tr, path, x, y, w);
            let y = vows_and_pacing(ui, tr, path, x, y, w);
            return camp(ui, tr, path, x, y, w);
        }
        let each = (w - 32.0) / 2.0;
        let left = kits(ui, tr, path, x, y - 8.0, each);
        let left = camp(ui, tr, path, x, left, each);
        let right = depth(ui, tr, path, x + each + 32.0, y - 8.0, each);
        vows_and_pacing(ui, tr, path, x + each + 32.0, right, each).max(left)
    });
    // Start stays in sight, with what was chosen beside it.
    let w = (ui.w - if ui.w <= 760.0 || ui.short() { 24.0 } else { 64.0 }).min(1152.0);
    let x = (ui.w - w) / 2.0;
    let top = ui.h - foot;
    ui.fill(Rect::new(0.0, top, ui.w, foot), crate::ui::page());
    ui.rule(x, top, w, line());
    let start = Press::Start(RunSetup::Endless(path.setup.clone()));
    let button = outlined_to(ui, x + w, top + 9.0, 44.0, tr.t("Start run"), Some(start), true);
    let chosen = trial::setup(tr, path.setup).join(" · ");
    let s = fitted(ui, style(Face::BodyItalic, 15.0, muted()), button - x - 16.0, &chosen);
    ui.text(x + 2.0, top + 36.0, s, Align::Left, &chosen);
    max
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_depth_past_the_opened_ones_cannot_be_picked() {
        let save_at = |depth: u32| SaveData::from_unknown(&serde_json::json!({ "schemaVersion": 1, "playerStats": { "descent": { "bestDepth": depth } } }));
        let mut save = save_at(0);
        let mut setup = ClassicSetup::default();
        pick(&mut setup, &save, Pick::Depth(4));
        assert_eq!(setup.depth, 0.0);
        save = save_at(3);
        pick(&mut setup, &save, Pick::Depth(4));
        assert_eq!(setup.depth, 3.0);
        pick(&mut setup, &save, Pick::Kit("seer"));
        pick(&mut setup, &save, Pick::Kit(""));
        pick(&mut setup, &save, Pick::Wild);
        pick(&mut setup, &save, Pick::Wild);
        pick(&mut setup, &save, Pick::Depth(0));
        assert!(setup.is_plain());
    }
}
