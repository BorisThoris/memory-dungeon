//! What a run came to, read off its last state: how it ended and what would have helped (`run-death-cause.ts`), how far
//! into the Descent it got (`descent-run-summary.ts`), and what was new against the save it began with.

use crate::data::run_end_text::{ACTS, DREAD_TIERS, MUTATORS, PLACES, RELIC_ACTS_ON, VERDICTS};
use super::table::Table;
use super::trial;
use crate::Tr;
use md_core::common::stat;
use md_core::state::{nni_value, string_array, RunState};
use md_core::store_offer_rules::{relic_title, store_offer};
use md_platform::SaveData;
use serde_json::Value;

/// The deepest Depth (`MAX_DEPTH`).
const MAX_DEPTH: f64 = 20.0;
/// Pairs a Hold must free at once to fell the Warden behind its harder doors (`WARDEN_FELL_PAIRS`).
const WARDEN_FELL_PAIRS: u32 = 12;
const RELIC_SLOTS: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Best {
    Beaten,
    Matched,
}

pub struct RunEnd {
    pub reason: String,
    pub score: f64,
    pub floor: u32,
    pub best_streak: u32,
    pub perfect_floors: u32,
    pub biggest_break: u32,
    pub best_score: f64,
    pub personal_best: Option<Best>,
    /// How it ended, and what in reach would have helped.
    pub cause: String,
    pub help: Option<String>,
    /// Where in the Descent it stopped, what was new, and the Warden's word: a line each.
    pub lines: Vec<String>,
    /// The floor's mutators, the Dread, and what became of the curios.
    pub marks: Vec<String>,
    pub achievements_note: &'static str,
    /// The achievements the run earned, by id.
    pub earned: Vec<String>,
    /// A shared game's players.
    pub table: Option<Table>,
    /// The key that deals this run again.
    pub share_key: Option<String>,
}

/// (act, the boss ahead, its floor) of a floor.
pub fn place(floor: u32) -> (usize, &'static str, u32) {
    let row = PLACES.iter().rev().find(|(from, ..)| *from <= floor).unwrap_or(&PLACES[0]);
    (row.1, row.2, row.3.max(floor))
}

/// (tier, doublings past the last tier) of a Dread.
pub fn dread_tier(dread: f64) -> (usize, u32) {
    let tier = DREAD_TIERS.iter().rposition(|(_, _, from)| dread >= *from).unwrap_or(0);
    let beyond = if tier + 1 == DREAD_TIERS.len() { (dread / DREAD_TIERS[tier].2).log2().floor() as u32 } else { 0 };
    (tier, beyond)
}

fn roman(mut n: u32) -> String {
    let mut out = String::new();
    for (value, glyph) in [(50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")] {
        while n >= value {
            out.push_str(glyph);
            n -= value;
        }
    }
    out
}

pub fn dread_name(tr: &Tr, dread: f64) -> String {
    let (tier, beyond) = dread_tier(dread);
    let name = tr.t(DREAD_TIERS[tier].1);
    if beyond > 0 { format!("{name} {}", roman(beyond + 1)) } else { name.to_string() }
}

fn misses(tr: &Tr, n: u32) -> String {
    tr.plural(n as u64, "{0} miss", "{0} misses")
}

fn count(run: &RunState, key: &str) -> u32 {
    run.nni(key) as u32
}

fn text(run: &RunState, key: &str) -> Option<String> {
    run.get(key).and_then(Value::as_str).map(str::to_string)
}

fn is_set(run: &RunState, key: &str) -> bool {
    run.get(key).is_some_and(md_core::state::js_truthy)
}

/// Ended by the charge for a turn past the Warden's par.
fn past_warden_par(run: &RunState) -> bool {
    let board = run.board.as_ref();
    board.is_some_and(|b| b.str("floorArchetypeId") == Some("warden_hall")) && run.nni("turnsThisFloor") > md_core::floor_par::par_turns_for_board(board)
}

fn why(tr: &Tr, run: &RunState, reason: &str, floor: u32) -> String {
    let at = floor.to_string();
    let board = run.board.as_ref();
    let charged = stat(run, "tries") as u32;
    match reason {
        // A shared table's end is no one player's: the plain line.
        "miss_budget" if md_core::pass_and_play_rules::is_shared_table(run) => tr.f("You ran out of misses on floor {0}.", &[&at]),
        "miss_budget" => {
            if past_warden_par(run) {
                let (turns, par) = (count(run, "turnsThisFloor"), md_core::floor_par::par_turns_for_board(board));
                let key = "The Warden's floor charges a miss for every turn past its par of {0}, and the run ended on turn {1} of floor {2}.";
                return tr.f(key, &[&par.to_string(), &turns.to_string(), &at]);
            }
            let Some(pairs) = board.map(|b| nni_value(b.rest.get("pairCount"))).filter(|_| charged > 0) else {
                return tr.f("You ran out of misses on floor {0}.", &[&at]);
            };
            let cap = md_core::miss_bank::miss_bank_cap_plain(run);
            if run.get("missBank").is_some_and(|b| !b.is_null()) && f64::from(charged) > cap {
                let key = "You ran out of misses on floor {0}: its {1} pairs charged {2}, more than the {3} your bank can hold.";
                tr.f(key, &[&at, &pairs.to_string(), &misses(tr, charged), &cap.to_string()])
            } else {
                tr.f("You ran out of misses on floor {0}: its {1} pairs charged {2}.", &[&at, &pairs.to_string(), &misses(tr, charged)])
            }
        }
        "rent_unpaid" => {
            let rent = md_core::endless_rent_rules::endless_rent_for_floor(floor.into(), run.run_rules_version);
            let last = run.last_level_result.as_ref().filter(|last| nni_value(last.get("level")) == f64::from(floor));
            let paid = last.map_or_else(|| stat(run, "currentLevelScore"), |last| nni_value(last.get("scoreGained")));
            tr.f("Floor {0} owed {1} score in rent and paid {2}.", &[&at, &tr.number(rent), &tr.number(paid)])
        }
        "warden_cleared" => tr.f("You cleared the Warden's hall on floor {0}. The Descent is won.", &[&at]),
        "pass_and_play_final_floor" => tr.f("The table played its last floor, floor {0}.", &[&at]),
        "contract" => match run.get("activeContract").and_then(|c| c.get("maxMismatches")).filter(|limit| !limit.is_null()) {
            Some(limit) => {
                let allowed = misses(tr, nni_value(Some(limit)) as u32);
                tr.f("The contract allowed {0} a floor, and floor {1} reached {2}.", &[&allowed, &at, &charged.to_string()])
            }
            None => tr.f("The contract's mismatch limit ended the run on floor {0}.", &[&at]),
        },
        "slain" => tr.f("The monsters of floor {0} brought you down.", &[&at]),
        "turn_ceiling" => tr.f("Your turns ran out on floor {0}.", &[&at]),
        _ => tr.f("You stopped on floor {0}.", &[&at]),
    }
}

/// What the run still held that costs no miss, or else what its last stop had on the shelf and a free slot for.
fn helped(tr: &Tr, run: &RunState, reason: &str) -> Option<String> {
    let answers: &[&str] = match reason {
        "contract" => &["knowledge"],
        "miss_budget" if past_warden_par(run) => &["lives", "knowledge"],
        "miss_budget" => &["lives", "mistakes", "knowledge"],
        _ => return None,
    };
    let (peeks, bombs) = (count(run, "peekCharges"), count(run, "bombCharges"));
    if peeks > 0 && bombs > 0 {
        let held = [tr.plural(peeks.into(), "{0} peek", "{0} peeks"), tr.plural(bombs.into(), "{0} bomb", "{0} bombs")];
        return Some(tr.f("You ended with {0} and {1} unused, and neither costs a miss.", &[&held[0], &held[1]]));
    }
    if peeks > 0 {
        return Some(tr.plural(
            peeks.into(),
            "You ended with {0} peek unused: it shows a hidden card without spending a turn or a miss.",
            "You ended with {0} peeks unused: each shows a hidden card without spending a turn or a miss.",
        ));
    }
    if bombs > 0 {
        return Some(tr.plural(
            bombs.into(),
            "You ended with {0} bomb unused: it takes a pair off the board with no miss and no turn.",
            "You ended with {0} bombs unused: each takes a pair off the board with no miss and no turn.",
        ));
    }
    let shelf = string_array(run.get("storeStock"));
    if shelf.is_empty() || run.relics.len() >= RELIC_SLOTS {
        return None;
    }
    let rows = store_offer(run).ok()?;
    for (wanted, clause) in [
        ("lives", tr.t("it gives you more misses to spend")),
        ("mistakes", tr.t("it softens what a miss costs")),
        ("knowledge", tr.t("it shows you more of the board")),
    ] {
        if !answers.contains(&wanted) {
            continue;
        }
        let found = shelf.iter().find(|id| !run.has_relic(id) && RELIC_ACTS_ON.iter().any(|(relic, acts)| relic == id && *acts == wanted));
        let Some(row) = found.and_then(|id| rows.iter().find(|row| row.id == *id)) else { continue };
        let gold = md_core::common::run_gold(run);
        let (name, price, gold_text) = (tr.t(relic_title(&row.id)), row.price.to_string(), gold.to_string());
        return Some(if gold >= row.price {
            tr.f("The last stop had {0} on its shelf for {1} gold, and {2}. The run ended with {3} gold in the purse.", &[name, &price, clause, &gold_text])
        } else {
            tr.f("The last stop had {0} on its shelf for {1} gold, and {2}.", &[name, &price, clause])
        });
    }
    None
}

/// The day's, the week's or the challenge this run was, and what it counted for.
fn trial_lines(tr: &Tr, run: &RunState, felled: bool) -> Vec<String> {
    let mut lines = Vec::new();
    if let Some((mark, key)) = run.get("dailySeed").and_then(|mark| Some((mark, mark.get("dateKey")?.as_str()?))) {
        let date = trial::date(tr, key);
        let (week, counted) = (crate::trial_model::is_week(key), mark.get("counted") == Some(&Value::Bool(true)));
        lines.push(if week { tr.f("This week's trial · {0}", &[&date]) } else { tr.f("Today's descent · {0}", &[&date]) });
        let what = match (week, counted) {
            (false, true) => tr.t("This was the day's counted descent."),
            (true, true) => tr.t("This was the week's counted descent."),
            (false, false) => tr.t("Not counted for the day: today's descent was already played."),
            (true, false) => tr.t("Not counted for the week: this week's trial was already played."),
        };
        lines.push(if counted { format!("{what} {}", tr.t("Kept in this profile.")) } else { what.into() });
    }
    let id = text(run, "challengeId");
    if let Some(challenge) = md_platform::run_start::AUTHORED_CHALLENGES.iter().find(|c| Some(c.id) == id.as_deref()) {
        let name = tr.t(challenge.name);
        lines.push(if felled && !is_set(run, "practiceMode") { tr.f("Challenge completed: {0}.", &[name]) } else { tr.f("Challenge: {0}. Fell the Warden to complete it.", &[name]) });
    }
    lines
}

impl RunEnd {
    /// `start` is the save as the run began, which its records are measured against.
    pub fn read(tr: &Tr, run: &RunState, start: &SaveData) -> RunEnd {
        let reason = text(run, "runEndReason").unwrap_or_else(|| "quit".into());
        let level = run.board.as_ref().map_or(1.0, |b| b.level);
        let floor = level.max(stat(run, "highestLevel")).max(1.0) as u32;
        let score = stat(run, "totalScore");
        let counted = run.get("achievementsEnabled") == Some(&Value::Bool(true));
        let won = reason == "warden_cleared";
        let table = Table::read(run);
        let felled = won || run.get("endless") == Some(&Value::Bool(true)) || text(run, "wardenOutcome").as_deref() == Some("cleared");

        let (act, boss, boss_floor) = place(floor);
        let depth = run.nni("depth").min(MAX_DEPTH);
        let depth_words = if depth > 0.0 { tr.f(" · Depth {0}", &[&depth.to_string()]) } else { String::new() };
        let mut here = tr.f("Floor {0} · {1}{2}", &[&floor.to_string(), tr.t(ACTS[act].1), &depth_words]);
        if !won {
            here = match boss_floor - floor {
                0 => tr.f("{0} · fell at {1}", &[&here, tr.t(boss)]),
                short => tr.f("{0} · {1} from {2}", &[&here, &tr.plural(short.into(), "{0} floor", "{0} floors"), tr.t(boss)]),
            };
        }
        let mut lines = trial_lines(tr, run, felled);
        if table.is_none() {
            lines.push(here);
        }

        let dread = md_core::dread_rules::dread_at(level, run.nni("dreadRagingFloors"), run.nni("dreadWildFloors"));
        let tier = dread_tier(dread).0;
        if let Some(before) = start.player_stats.descent.as_ref().filter(|_| table.is_none()) {
            // Its place in the list, or before the first.
            let known = |id: &Option<String>, all: Vec<&str>| id.as_deref().and_then(|id| all.iter().position(|known| *known == id)).map_or(-1, |at| at as i32);
            let mut firsts = Vec::new();
            if act > 0 && act as i32 > known(&before.deepest_act_id, ACTS.iter().map(|a| a.0).collect()) {
                firsts.push(tr.f("first time in {0}", &[tr.t(ACTS[act].1)]));
            }
            if felled && before.warden_clears.0 == 0.0 {
                firsts.push(tr.t("the first Warden felled").into());
            }
            if tier > 0 && tier as i32 > known(&before.deepest_dread_tier_id, DREAD_TIERS.iter().map(|t| t.0).collect()) {
                firsts.push(tr.f("first time at {0}", &[tr.t(DREAD_TIERS[tier].1)]));
            }
            if before.deepest_floor.0 > 0.0 && f64::from(floor) > before.deepest_floor.0 {
                firsts.push(tr.f("deepest yet, past floor {0}", &[&before.deepest_floor.0.to_string()]));
            }
            // `depthOpenedByWin`: a trial or a challenge opens one rung past the ladder, not its own Depth's next.
            let trial = is_set(run, "dailySeed") || is_set(run, "challengeId");
            let opened = (depth + 1.0).min(if trial { before.best_depth.0 + 1.0 } else { MAX_DEPTH });
            if felled && depth < MAX_DEPTH && opened > before.best_depth.0 {
                firsts.push(tr.f("Depth {0} opened", &[&opened.to_string()]));
            }
            if !firsts.is_empty() {
                lines.push(tr.f("New this run: {0}.", &[&firsts.join(", ")]));
            }
        }
        let fell_pairs = WARDEN_FELL_PAIRS.to_string();
        let warden_floor = md_core::descent_length_rules::descent_length_for(run.run_rules_version) as u32;
        if won && is_set(run, "wardenFelled") {
            lines.push(tr.f("Felled by a Hold released at {0} pairs or more.", &[&fell_pairs]));
        } else if reason == "miss_budget" && !felled && floor + 2 >= warden_floor {
            let ask = tr.f("Behind the wild or raging door it falls only to a Hold released at {0} pairs.", &[&fell_pairs]);
            lines.push(match warden_floor.saturating_sub(floor) {
                0 => tr.f("The Warden stood. {0}", &[&ask]),
                short => tr.f("{0} short of the Warden. {1}", &[&tr.plural(short.into(), "{0} floor", "{0} floors"), &ask]),
            });
        }

        let mut marks: Vec<String> =
            run.active_mutators.iter().filter_map(|id| MUTATORS.iter().find(|(known, _)| known == id)).map(|(_, name)| tr.t(name).to_string()).collect();
        if table.is_none() {
            marks.push(tr.f("Dread: {0}{1}", &[&dread_name(tr, dread), ""]));
        }
        match run.nni("depth") {
            0.0 => {}
            depth => marks.push(tr.f("Depth {0} · {1}", &[&depth.to_string(), tr.t(trial::depth_name(depth))])),
        }
        marks.extend(text(run, "startingKit").map(|id| trial::kit_name(tr, &id).to_string()).filter(|name| !name.is_empty()));
        match count(run, "curiosClaimedThisRun") {
            0 => {}
            found => {
                marks.push(if found == 1 { tr.t("1 curio found").into() } else { tr.f("{0} curios found", &[&found.to_string()]) });
                for (name, key) in [(tr.t("Crucible"), "crucibleUsesThisRun"), (tr.t("Storm Glass"), "stormGlassUsesThisRun"), (tr.t("Still Bell"), "stillBellUsesThisRun")] {
                    if count(run, key) > 0 {
                        marks.push(format!("{name} ×{}", count(run, key)));
                    }
                }
                if run.has_relic("misers_purse") {
                    marks.push(tr.t("Miser's Purse carried").into());
                }
            }
        }

        let previous = start.best_score.0;
        let personal_best = match score {
            score if !counted || score <= 0.0 => None,
            score if score > previous => Some(Best::Beaten),
            score if score == previous => Some(Best::Matched),
            _ => None,
        };
        RunEnd {
            cause: why(tr, run, &reason, floor),
            help: table.is_none().then(|| helped(tr, run, &reason)).flatten(),
            reason,
            score,
            floor,
            best_streak: stat(run, "bestStreak") as u32,
            perfect_floors: stat(run, "perfectClears").min(stat(run, "levelsCleared")) as u32,
            biggest_break: count(run, "biggestChunkPairs"),
            best_score: previous.max(score),
            personal_best,
            lines,
            marks,
            share_key: md_platform::progress::run_share_key(run),
            achievements_note: match (counted, run.get("powersUsedThisRun") == Some(&Value::Bool(true))) {
                (true, true) => "Achievements counted for this run, except Perfect Clear and the no-powers record: a power was used.",
                (true, false) => "Achievements counted for this run.",
                (false, _) if table.is_some() => "Achievements are off in a shared game.",
                (false, _) if is_set(run, "practiceMode") => "Achievements are off in practice.",
                (false, _) => "Achievements were off (debug tools used).",
            },
            table,
            earned: string_array(run.get("lastRunSummary").and_then(|last| last.get("unlockedAchievements"))),
        }
    }

    pub fn verdict(&self) -> &'static str {
        VERDICTS.iter().find(|(reason, _)| *reason == self.reason).map_or("EXPEDITION OVER", |(_, words)| words)
    }
}
