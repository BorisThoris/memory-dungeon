//! Plays a recorded call (`PLAY` in `rust/parity/audio-cues-page.ts`) on md-audio's `Sfx`.

use md_audio::cues::game_sfx::MatchPayoff;
use md_audio::cues::{manifest, Sfx};
use md_core::state::RunState;
use serde_json::Value;
use std::collections::BTreeMap;

fn tier(value: &Value) -> Option<&'static str> {
    ["none", "clean", "sharp", "fever"].into_iter().find(|t| value == t)
}

fn run(value: &Value) -> RunState {
    serde_json::from_value(value.clone()).expect("a run state")
}

fn payoff(value: &Value) -> MatchPayoff {
    let text = |v: &Value| v.as_str().map(str::to_string);
    let (summary, burst) = (&value["payoffSummary"], &value["rewardBurst"]);
    MatchPayoff {
        cascade_tier: text(&value["cascadeCue"]["tier"]),
        impact_label: text(&value["impactCue"]["label"]),
        lanes: value["payoffLaneMap"].as_array().map(|lanes| lanes.iter().map(|l| l["count"].as_f64().unwrap()).collect()).unwrap_or_default(),
        summary: summary.is_object().then(|| (text(&summary["label"]).unwrap(), text(&summary["tier"]).unwrap(), text(&summary["value"]).unwrap())),
        burst: burst.is_object().then(|| (text(&burst["label"]).unwrap(), text(&burst["tier"]).unwrap())),
    }
}

pub fn play(sfx: &mut Sfx, call: &Value) {
    let name = call[0].as_str().unwrap();
    let gain = call[1].as_f64().unwrap_or(0.0);
    let (a, b) = (&call[2], &call[3]);
    let word = a.as_str().unwrap_or("");
    let number = a.as_f64().unwrap_or(0.0);
    match name {
        "nothing" => {}
        "flip" => sfx.play_flip(gain, tier(a)),
        "studyTick" => sfx.play_study_closing_tick(gain, number),
        "gambit" => sfx.play_gambit_commit(gain),
        "match" => sfx.play_match(gain, number, tier(b)),
        "comboStage" => sfx.play_combo_stage(gain, number),
        "resolve" => sfx.play_resolve(&run(a), &run(b), gain),
        "deep" => sfx.play_deep_game((!a.is_null()).then(|| run(a)).as_ref(), &run(b), gain),
        "realmEvent" => sfx.play_realm_event(gain, word, b == true),
        "voidSpew" => sfx.play_void_spew(gain),
        "lookingGlass" => sfx.play_looking_glass(gain),
        "opportunity" => sfx.play_chain_opportunity_beat(gain, word, b.as_f64().unwrap()),
        "recovery" => sfx.play_mismatch_recovery_crescendo(gain, word, b.as_f64().unwrap()),
        "payoff" => sfx.play_match_payoff(gain, &payoff(a)),
        "powerArm" => sfx.play_power_arm(gain),
        "peek" => sfx.play_peek_power(gain),
        "shuffle" => sfx.play_shuffle(gain, a == true),
        "floorClear" => sfx.play_floor_clear(gain),
        "relicFire" => {
            sfx.play_relic_fire(gain, word);
        }
        "storeOpen" => {
            sfx.play_store_open(gain);
        }
        "bossIntro" => {
            sfx.play_boss_intro(gain);
        }
        "item" => sfx.play_item_effect(gain, word),
        "drop" => sfx.play_item_drop(gain, word),
        "ui" => sfx.play_ui(word, gain),
        _ => panic!("unknown call {name}"),
    }
}

/// The corpus names recordings by file (`sfx/flip`); `Sfx` by their manifest key.
pub fn durations(by_file: &Value) -> BTreeMap<String, f64> {
    manifest::samples().iter().filter_map(|s| Some((s.key.clone(), by_file.get(&s.cue)?.as_f64()?))).collect()
}
