//! `runStartState.ts`, `classic-run-setup.ts`, `run-from-share-key.ts` and `authored-challenges.ts`: what the player
//! chose, with what the profile brings to it, made into a run. Compared with the TypeScript by `rust/parity/start-dual.mts`.

use md_core::floor_mutator_schedule::CHAOS_MUTATORS;
use md_core::run_creation_rules::GAME_RULES_VERSION;
use md_core::state::{js_truthy, nni_value, string_array};
use md_core::{CreateRunOptions, Refusal, RunState};
use serde_json::{json, Value};

use crate::progress::apply_run_settings;
use crate::share_key::ShareKey;
use crate::trials;

/// The setup sheet's choices (`ClassicRunSetup`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct ClassicSetup {
    /// `survive`, `study`, `score` or `evolve`.
    pub camp: Option<String>,
    pub depth: f64,
    pub kit: Option<String>,
    /// No shuffle all run.
    pub scholar: bool,
    /// Ten pins for the whole run.
    pub pin_vow: bool,
    /// The slower pace, which also waits on a miss.
    pub calm: bool,
    /// A joker and the chaotic mutators on every floor.
    pub wild: bool,
    /// Practice: no achievements.
    pub unrecorded: bool,
    /// Mutators to study on the first floor.
    pub focus_mutators: Vec<String>,
    /// Play again: the last run's contract as it was worded, in place of the vows'.
    pub contract: Option<Value>,
}

impl ClassicSetup {
    /// `isDefaultClassicRunSetup`.
    pub fn is_plain(&self) -> bool {
        *self == Self::default()
    }

    /// `buildClassicRunOptions`.
    fn options(&self) -> CreateRunOptions {
        let vows = (self.scholar || self.pin_vow)
            .then(|| json!({ "maxMismatches": null, "maxPinsTotalRun": if self.pin_vow { json!(10) } else { Value::Null }, "noShuffle": self.scholar }));
        let chaos = if self.wild { CHAOS_MUTATORS.map(String::from).to_vec() } else { Vec::new() };
        CreateRunOptions {
            camp_preference: self.camp.clone(),
            depth: self.depth,
            starting_kit: self.kit.clone(),
            active_contract: self.contract.clone().or(vows),
            active_mutators: md_core::common::uniq(chaos.into_iter().chain(self.focus_mutators.iter().cloned())),
            wild: self.wild,
            resolve_delay_multiplier: self.calm.then_some(1.35),
            wait_on_miss: self.calm,
            practice_mode: self.unrecorded,
            weaker_shuffle_mode: self.scholar.then(|| "rows_only".into()),
            ..Default::default()
        }
    }
}

/// Which run to start.
#[derive(Clone, Debug, PartialEq)]
pub enum RunSetup {
    Endless(ClassicSetup),
    /// Two to four people on one device.
    Table { seats: f64 },
    /// A pasted key (`parse_share_key`).
    Shared(ShareKey),
    /// Today's descent, and the week's trial. The first start of each counts.
    Daily,
    Weekly,
    /// One of `AUTHORED_CHALLENGES`, by id.
    Challenge(String),
}

impl Default for RunSetup {
    fn default() -> Self {
        RunSetup::Endless(ClassicSetup::default())
    }
}

/// `AuthoredChallenge`: its texts are message ids, as every English string is.
pub struct AuthoredChallenge {
    pub id: &'static str,
    pub name: &'static str,
    pub premise: &'static str,
    wild: bool,
    scholar: bool,
    pin_vow: bool,
    pub depth: f64,
    pub kit: Option<&'static str>,
}

impl AuthoredChallenge {
    pub fn setup(&self) -> ClassicSetup {
        ClassicSetup {
            wild: self.wild,
            scholar: self.scholar,
            pin_vow: self.pin_vow,
            depth: self.depth,
            kit: self.kit.map(String::from),
            ..Default::default()
        }
    }
}

const PLAIN: AuthoredChallenge = AuthoredChallenge { id: "", name: "", premise: "", wild: false, scholar: false, pin_vow: false, depth: 0.0, kit: None };

pub const AUTHORED_CHALLENGES: [AuthoredChallenge; 10] = [
    AuthoredChallenge { id: "scholars_road", name: "The Scholar’s Road", premise: "No shuffle all run, and two peeks to read the board with.", scholar: true, kit: Some("seer"), ..PLAIN },
    AuthoredChallenge { id: "sappers_oath", name: "Sapper’s Oath", premise: "Two bombs to open the way, and ten pins for the whole descent.", pin_vow: true, kit: Some("sapper"), ..PLAIN },
    AuthoredChallenge { id: "fools_gold", name: "Fool’s Gold", premise: "Wild from the first floor, with a purse of gold and nothing else in hand.", wild: true, kit: Some("purse"), ..PLAIN },
    AuthoredChallenge { id: "gilded_chaos", name: "Gilded Chaos", premise: "Wild, holding the Gilded Chain from the start: every chain is worth keeping.", wild: true, kit: Some("gilded"), ..PLAIN },
    AuthoredChallenge { id: "twin_vows", name: "Twin Vows", premise: "Both vows at once: no shuffle, and ten pins for the whole descent.", scholar: true, pin_vow: true, ..PLAIN },
    AuthoredChallenge { id: "last_reserve", name: "Last Reserve", premise: "Depth 3 with one life more: every rung to Two to open, and a spare miss to meet them.", depth: 3.0, kit: Some("spare"), ..PLAIN },
    AuthoredChallenge { id: "hard_lessons", name: "Hard Lessons", premise: "Depth 2 under the Scholar vow: a short study, no misses sold, no shuffle.", depth: 2.0, scholar: true, ..PLAIN },
    AuthoredChallenge { id: "thin_purse", name: "A Thin Purse", premise: "Thirty gold and Depth 2: the store sells no misses, so spend it on something else.", depth: 2.0, kit: Some("purse"), ..PLAIN },
    AuthoredChallenge { id: "every_vow", name: "Every Vow", premise: "Wild, the Scholar vow and the Pin vow together, all the way to the Warden.", wild: true, scholar: true, pin_vow: true, ..PLAIN },
    AuthoredChallenge { id: "the_long_dark", name: "The Long Dark", premise: "Depth 4 from the first floor: a short study, no misses sold, two to open, no calm door.", depth: 4.0, ..PLAIN },
];

/// `createRunFromShareKey`'s options: the key's own bans, kit, camp and Depth, and nothing of the profile's.
fn shared_options(key: &ShareKey) -> CreateRunOptions {
    CreateRunOptions {
        rules_version: Some(key.rules_version),
        run_seed: key.seed,
        camp_preference: key.camp.map(String::from),
        depth: key.depth,
        relic_bans: key.bans.iter().map(|id| id.to_string()).collect(),
        starting_kit: key.kit.map(String::from),
        wild: key.variant == "wild",
        practice_mode: key.variant == "practice",
        active_contract: match key.variant {
            "pin_vow" => Some(json!({ "maxMismatches": null, "maxPinsTotalRun": 10, "noShuffle": false })),
            "scholar" => Some(json!({ "maxMismatches": null, "noShuffle": true })),
            _ => None,
        },
        ..Default::default()
    }
}

pub struct Started {
    pub run: RunState,
    /// The profile with the day's or the week's attempt spent, when this run is that attempt.
    pub save: Option<Value>,
}

/// `createRunStartPlan`: the run a setup asks for, with the profile's part in it and its settings. A trial and a shared
/// key bring their own seed. A refusal is named, as md-core's are.
pub fn start(setup: &RunSetup, seed: f64, save: &Value, now_ms: f64) -> Result<Started, String> {
    let mut trial = None;
    let mut challenge = None;
    let runs_finished = nni_value(save["playerStats"].get("runsFinished"));
    let mut options = match setup {
        RunSetup::Endless(classic) => CreateRunOptions {
            run_seed: seed,
            runs_finished,
            relic_bans: string_array(save.get("relicBans")),
            // For someone's first run, not for one who has just asked for more.
            onboarding_safe_first_floor: classic.is_plain() && !save.get("onboardingDismissed").is_some_and(js_truthy),
            ..classic.options()
        },
        RunSetup::Table { seats } => CreateRunOptions { run_seed: seed, pass_and_play_seats: Some(*seats), ..Default::default() },
        RunSetup::Shared(key) => shared_options(key),
        RunSetup::Daily | RunSetup::Weekly => {
            let key = if *setup == RunSetup::Daily { trials::daily_date_key_utc(now_ms) } else { trials::weekly_week_key_utc(now_ms) };
            let options = shared_options(&trials::trial_share_key(&key, GAME_RULES_VERSION));
            trial = Some((!trials::attempt_used(save, &key), key));
            options
        }
        RunSetup::Challenge(id) => {
            let authored = AUTHORED_CHALLENGES.iter().find(|c| c.id == id).ok_or("challenge.unknown")?;
            challenge = Some(authored.id);
            CreateRunOptions { run_seed: seed, runs_finished, ..authored.setup().options() }
        }
    };
    options.best_score = save["bestScore"].as_f64().unwrap_or(0.0);
    let run = md_core::create_run(&options).map_err(|Refusal::Unsupported(feature)| feature)?;
    let mut run = apply_run_settings(&run, &save["settings"]);
    if let Some(id) = challenge {
        run.set("challengeId", id.into());
    }
    let mut spent = None;
    if let Some((counted, key)) = trial {
        // The two shuffle settings that change the board or the score keep their defaults, so everyone plays the same trial.
        run.set("weakerShuffleMode", "full".into());
        run.set("shuffleScoreTaxActive", false.into());
        run.set("dailySeed", json!({ "dateKey": key, "counted": counted }));
        spent = counted.then(|| trials::record_attempt_start(save, &key, run.run_rules_version));
    }
    Ok(Started { run, save: spent })
}

/// `createRestartRun`: Play again asks for the same kind of run, on a fresh seed.
pub fn restart_setup(previous: &RunState, save: &Value) -> RunSetup {
    let text = |key: &str| previous.get(key).and_then(Value::as_str).filter(|t| !t.is_empty()).map(String::from);
    let flag = |key: &str| previous.get(key) == Some(&Value::Bool(true));
    if let Some(id) = text("challengeId").filter(|id| AUTHORED_CHALLENGES.iter().any(|c| c.id == id)) {
        return RunSetup::Challenge(id);
    }
    if let Some(seats) = previous.get("passAndPlay").and_then(|t| t.get("seats")).and_then(Value::as_array) {
        return RunSetup::Table { seats: seats.len() as f64 };
    }
    let contract = previous.get("activeContract").filter(|c| !c.is_null());
    let of_contract = |key: &str| contract.and_then(|c| c.get(key));
    let mut depth = previous.nni("depth");
    // A trial may have been deeper than the profile has opened; its restart is not.
    if previous.get("dailySeed").is_some_and(|d| !d.is_null()) {
        depth = depth.min(nni_value(save["playerStats"]["descent"].get("bestDepth")));
    }
    let mut setup = ClassicSetup {
        camp: text("campPreference"),
        depth,
        kit: text("startingKit"),
        scholar: of_contract("noShuffle") == Some(&Value::Bool(true)),
        pin_vow: of_contract("maxPinsTotalRun").is_some_and(|cap| !cap.is_null()),
        calm: previous.resolve_delay_multiplier > 1.0,
        wild: flag("wildMenuRun"),
        unrecorded: flag("practiceMode"),
        focus_mutators: Vec::new(),
        contract: None,
    };
    if !setup.is_plain() {
        setup.contract = contract.cloned();
    }
    RunSetup::Endless(setup)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The comparison with TypeScript runs a release build; this one has md-core's field checks on.
    #[test]
    fn every_kind_of_run_starts_and_starts_again() {
        let save = crate::normalize::create_default_save_data();
        let key = crate::share_key::parse_share_key("md1:wild:127:b1:k2:77:score:d5").unwrap();
        let ids = crate::catalog::AUTHORED_CHALLENGE_IDS;
        assert!(AUTHORED_CHALLENGES.iter().map(|c| c.id).eq(ids.iter().copied()));
        let challenges = ids.iter().map(|id| RunSetup::Challenge(id.to_string()));
        for setup in [RunSetup::default(), RunSetup::Table { seats: 3.0 }, RunSetup::Shared(key), RunSetup::Daily, RunSetup::Weekly].into_iter().chain(challenges) {
            let started = start(&setup, 5.0, &save, 1_798_000_000_000.0).unwrap();
            assert_eq!(started.save.is_some(), matches!(setup, RunSetup::Daily | RunSetup::Weekly));
            start(&restart_setup(&started.run, &save), 6.0, &save, 0.0).unwrap();
        }
    }
}
