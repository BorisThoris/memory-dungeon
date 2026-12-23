//! Which music each screen and run calls for, against the TypeScript's answers (`recordMusic` in
//! `rust/parity/audio-page.ts`): every view with every status, and every turn of real runs. Record first:
//! `rust/parity/audio.sh`.

mod support;

use md_audio::adaptive::{fever_duck_event_id, game_music, resolve_adaptive_music_state, Layer, MusicSettings};
use md_audio::cues::sfx_gain_from_settings;
use md_audio::director::{music_gain_from_settings, MusicDirector, Track, TrackKey, FEVER_DUCK_MULTIPLIER, REALM_IDS, RESOLUTION_GAP_DUCK_MULTIPLIER};
use md_core::state::RunState;
use serde_json::{json, Value};
use support::read;

fn track(track: Track) -> &'static str {
    match track {
        Track::Menu => "menu",
        Track::Run => "run",
    }
}

#[test]
fn every_screen_and_run_calls_for_the_typescripts_music() {
    let settings = MusicSettings { master_volume: 0.8, music_volume: 0.5, daily_music: true };
    let (mut states, mut ducks, mut realms) = (0, 0, 0);
    for line in String::from_utf8(read("music.jsonl")).unwrap().lines() {
        let line: Value = serde_json::from_str(line).unwrap();
        if let Some(gains) = line["gains"].as_array() {
            for row in gains {
                let [master, music, gain] = [0, 1, 2].map(|i| row[i].as_f64().unwrap());
                assert_eq!(music_gain_from_settings(master, music).to_bits(), gain.to_bits(), "{row}");
                assert_eq!(sfx_gain_from_settings(master, music).to_bits(), gain.to_bits(), "{row}");
            }
            continue;
        }
        let run: Option<RunState> = (!line["run"].is_null()).then(|| serde_json::from_value(line["run"].clone()).unwrap());
        let view = line["view"].as_str().unwrap();
        let label = format!("{view}, hidden {}, {:?}", line["hidden"], run.as_ref().map(|r| &r.status));
        let ours = resolve_adaptive_music_state(line["hidden"] == true, view, run.as_ref());
        let ours = json!({
            "active": ours.active, "layer": ours.layer.as_str(), "suppressed": ours.suppressed,
            "track": track(ours.track), "volumeMultiplier": ours.volume_multiplier,
        });
        let theirs = &line["state"];
        for key in ["active", "layer", "suppressed", "track"] {
            assert_eq!(ours[key], theirs[key], "{key} for {label}");
        }
        assert_eq!(ours["volumeMultiplier"].as_f64(), theirs["volumeMultiplier"].as_f64(), "volume for {label}");
        let fever = run.as_ref().and_then(fever_duck_event_id);
        assert_eq!(fever.as_deref(), line["fever"].as_str(), "fever duck for {label}");

        // What the game hands the director, put together as App.tsx does.
        let input = game_music(view, run.as_ref(), &settings, true, true);
        assert_eq!(input.realm.as_deref(), line["realm"].as_str(), "realm for {label}");
        assert_eq!(if input.resolving { RESOLUTION_GAP_DUCK_MULTIPLIER } else { 1.0 }, line["gap"].as_f64().unwrap(), "gap duck for {label}");
        states += 1;
        ducks += usize::from(fever.is_some());
        realms += usize::from(input.realm.is_some());
    }
    eprintln!("music states: {states} the same ({ducks} with a Fever duck, {realms} in a realm)");
    assert!(states > 600 && ducks > 0 && realms > 0, "{states} {ducks} {realms}");
}

/// The whole way from a run to the music bus: a paused run is silent, a boss floor is louder, a break at Fever ducks.
#[test]
fn the_layer_reaches_the_music_bus() {
    let run: RunState = String::from_utf8(read("music.jsonl"))
        .unwrap()
        .lines()
        .map(|line| serde_json::from_str::<Value>(line).unwrap())
        .find(|line| line["fever"].is_string() && line["realm"].is_string())
        .map(|line| serde_json::from_value(line["run"].clone()).unwrap())
        .expect("a real turn that broke at Fever in a realm");
    let run = RunState { status: "playing".into(), active_mutators: Vec::new(), ..run };
    let settings = MusicSettings::from_settings(&json!({ "masterVolume": 0.8, "musicVolume": 0.5, "dailyMusicEnabled": false }));
    let mut director = MusicDirector::new();
    director.register_loop(TrackKey::Menu);
    REALM_IDS.iter().for_each(|realm| director.register_loop(TrackKey::Realm(realm.to_string())));
    let level = resolve_adaptive_music_state(false, "playing", Some(&run)).volume_multiplier;

    director.set_input(game_music("playing", Some(&run), &settings, true, true), 0.0);
    assert!(matches!(director.voices()[0].key, TrackKey::Realm(_)));
    assert!((director.target_gain() - 0.8 * 0.5 * level * FEVER_DUCK_MULTIPLIER).abs() < 1e-12);
    director.advance(900.0);
    assert!((director.target_gain() - 0.8 * 0.5 * level).abs() < 1e-12);

    let paused = RunState { status: "paused".into(), ..run.clone() };
    director.set_input(game_music("playing", Some(&paused), &settings, true, true), 1000.0);
    assert!(!director.voices().last().unwrap().playing);
    // The settings over a run: silent, and not the menu's music either.
    assert_eq!(resolve_adaptive_music_state(false, "settings", Some(&run)).layer, Layer::Silent);
    director.set_input(game_music("settings", Some(&run), &settings, true, true), 2000.0);
    assert!(!director.voices().last().unwrap().playing);
}
