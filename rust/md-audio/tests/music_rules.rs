//! AGENTS.md rule 1 ("the realm's music is the run's music"), as tests of the music bus's state. No audio device:
//! the director is pure, driven by a clock in milliseconds.

use md_audio::director::*;

const EPS: f64 = 1e-12;

/// A director with every recorded loop preloaded (menu, run, the five realms).
fn director() -> MusicDirector {
    let mut d = MusicDirector::new();
    d.register_loop(TrackKey::Menu);
    d.register_loop(TrackKey::Run);
    for realm in REALM_IDS {
        d.register_loop(TrackKey::Realm(realm.into()));
    }
    d
}

fn realm(r: &str) -> TrackKey {
    TrackKey::Realm(r.into())
}

fn on_floor(r: Option<&str>) -> MusicInput {
    MusicInput { track: Track::Run, realm: r.map(Into::into), ..MusicInput::default() }
}

fn gain_of(d: &MusicDirector, key: &TrackKey) -> f64 {
    d.voices().iter().filter(|v| &v.key == key).map(|v| v.gain).sum()
}

#[test]
fn on_a_floor_the_realm_loop_is_the_music_and_run_is_only_the_fallback() {
    let mut d = director();
    d.set_input(MusicInput::default(), 0.0);
    assert_eq!(d.voices().last().unwrap().key, TrackKey::Menu);
    d.set_input(on_floor(Some("ember")), 10.0);
    assert_eq!(d.voices().last().unwrap().key, realm("ember"));
    // A run off any realm plays the run loop.
    let mut d = director();
    d.set_input(on_floor(None), 0.0);
    assert_eq!(d.voices().last().unwrap().key, TrackKey::Run);
    // A realm without a loop falls back to the run loop.
    let mut d = MusicDirector::new();
    d.register_loop(TrackKey::Run);
    d.set_input(on_floor(Some("tide")), 0.0);
    let v = d.voices();
    assert_eq!((v.len(), &v[0].key, v[0].source), (1, &TrackKey::Run, Some(Source::Loop)));
}

#[test]
fn the_days_piece_goes_ahead_of_the_loop_only_when_on_and_prepared() {
    let mut d = director();
    d.register_daily(realm("frost"));
    d.set_input(on_floor(Some("frost")), 0.0);
    assert_eq!(d.voices().last().unwrap().source, Some(Source::Daily));
    // Not prepared for ember: its recorded loop plays.
    d.set_input(on_floor(Some("ember")), 100.0);
    assert_eq!(d.voices().last().unwrap().source, Some(Source::Loop));
    // Today's Music off: the recorded loop, even where the piece is ready.
    d.set_input(MusicInput { daily_music: false, ..on_floor(Some("frost")) }, 5000.0);
    let last = d.voices().last().unwrap().clone();
    assert_eq!((last.key, last.source), (realm("frost"), Some(Source::Loop)));
    // The menu has no day's piece.
    d.register_daily(TrackKey::Menu);
    d.set_input(MusicInput::default(), 9000.0);
    assert_eq!(d.voices().last().unwrap().source, Some(Source::Loop));
}

#[test]
fn gain_is_master_times_the_music_volume_and_its_multipliers_clamped() {
    let mut d = director();
    d.set_input(MusicInput { master_volume: 0.5, music_volume: 0.8, layer_multiplier: 0.74, ..on_floor(Some("grove")) }, 0.0);
    assert!((d.voices()[0].gain - 0.5 * (0.8 * 0.74)).abs() < EPS);
    d.set_input(MusicInput { master_volume: 1.5, music_volume: 3.0, ..on_floor(Some("grove")) }, 1.0);
    assert_eq!(d.voices()[0].gain, 1.0);
    d.set_input(MusicInput { master_volume: -1.0, ..on_floor(Some("grove")) }, 2.0);
    assert_eq!(d.voices()[0].gain, 0.0);
    // The resolution gap ducks to 0.78 while the turn hangs, and only then.
    d.set_input(MusicInput { resolving: true, ..on_floor(Some("grove")) }, 3.0);
    assert!((d.voices()[0].gain - RESOLUTION_GAP_DUCK_MULTIPLIER).abs() < EPS);
    d.set_input(on_floor(Some("grove")), 4.0);
    assert_eq!(d.voices()[0].gain, 1.0);
}

#[test]
fn moving_from_one_realm_to_the_next_crossfades_and_never_cuts() {
    let mut d = director();
    d.set_input(on_floor(Some("frost")), 0.0);
    d.set_input(on_floor(Some("ember")), 10_000.0);
    // At the hand-over the old one is still at full gain and the new one comes up from silence.
    assert_eq!(gain_of(&d, &realm("frost")), 1.0);
    assert_eq!(gain_of(&d, &realm("ember")), 0.0);
    let mut last_old = 1.0;
    let mut last_new = 0.0;
    for step in 1..=24 {
        let now = 10_000.0 + step as f64 * 50.0;
        d.advance(now);
        let (old, new) = (gain_of(&d, &realm("frost")), gain_of(&d, &realm("ember")));
        let p = fade_progress(10_000.0, now);
        assert!((old - (1.0 - p)).abs() < EPS && (new - p).abs() < EPS, "at {now}: {old} {new}");
        assert!(old <= last_old && new >= last_new);
        if p < 1.0 {
            assert!(old > 0.0 && new > 0.0, "both audible mid-fade");
            let fading: Vec<Fade> = d.voices().iter().map(|v| v.fade).collect();
            assert_eq!(fading, vec![Fade::Out, Fade::In]);
        }
        last_old = old;
        last_new = new;
    }
    // After MUSIC_CROSSFADE_MS only the new realm is left, at full gain.
    let v = d.voices();
    assert_eq!(v.len(), 1);
    assert_eq!((&v[0].key, v[0].gain, v[0].fade), (&realm("ember"), 1.0, Fade::None));
}

#[test]
fn a_crossfade_also_runs_from_and_into_the_plain_run_loop() {
    let mut d = director();
    d.set_input(on_floor(None), 0.0);
    d.set_input(on_floor(Some("storm")), 5000.0);
    d.advance(5600.0);
    assert!(gain_of(&d, &TrackKey::Run) > 0.0 && gain_of(&d, &realm("storm")) > 0.0);
}

#[test]
fn a_realm_change_mid_fade_hands_on_again_without_a_cut() {
    let mut d = director();
    d.set_input(on_floor(Some("frost")), 0.0);
    d.set_input(on_floor(Some("ember")), 10_000.0);
    d.advance(10_600.0); // ember at 0.5, frost at 0.5
    d.set_input(on_floor(Some("tide")), 10_600.0);
    let keys: Vec<(TrackKey, Fade)> = d.voices().iter().map(|v| (v.key.clone(), v.fade)).collect();
    assert_eq!(keys, vec![(realm("frost"), Fade::Out), (realm("ember"), Fade::Out), (realm("tide"), Fade::In)]);
    // Ember fades from where it had got to, not from full.
    assert!((gain_of(&d, &realm("ember")) - 0.5).abs() < EPS);
    d.advance(11_200.0);
    assert!(d.voices().iter().all(|v| v.key != realm("frost")), "frost's fade is done");
    assert!((gain_of(&d, &realm("ember")) - 0.25).abs() < EPS);
    d.advance(11_800.0);
    let v = d.voices();
    assert_eq!((v.len(), &v[0].key, v[0].gain), (1, &realm("tide"), 1.0));
}

#[test]
fn going_back_to_a_realm_mid_fade_starts_it_again_as_a_new_voice() {
    let mut d = director();
    d.set_input(on_floor(Some("frost")), 0.0);
    let first = d.voices()[0].id;
    d.set_input(on_floor(Some("ember")), 1000.0);
    d.set_input(on_floor(Some("frost")), 1300.0);
    let v = d.voices();
    let frosts: Vec<&VoiceState> = v.iter().filter(|x| x.key == realm("frost")).collect();
    assert_eq!(frosts.len(), 2);
    assert!(frosts.iter().any(|x| x.id == first && x.fade == Fade::Out));
    assert!(frosts.iter().any(|x| x.id != first && x.fade == Fade::In));
}

#[test]
fn the_menu_and_the_run_hand_over_as_the_ts_does_without_a_fade() {
    let mut d = director();
    d.set_input(MusicInput::default(), 0.0);
    d.set_input(on_floor(Some("ember")), 1000.0);
    let v = d.voices();
    assert_eq!((v.len(), &v[0].key, v[0].fade, v[0].gain), (1, &realm("ember"), Fade::None, 1.0));
    d.set_input(MusicInput::default(), 2000.0);
    let v = d.voices();
    assert_eq!((v.len(), &v[0].key), (1, &TrackKey::Menu));
}

#[test]
fn a_settings_change_mid_fade_moves_the_incoming_target() {
    let mut d = director();
    d.set_input(on_floor(Some("frost")), 0.0);
    d.set_input(on_floor(Some("ember")), 1000.0);
    d.set_input(MusicInput { music_volume: 0.5, ..on_floor(Some("ember")) }, 1600.0);
    assert!((gain_of(&d, &realm("ember")) - 0.5 * 0.5).abs() < EPS);
    // The outgoing track keeps the gain it left with.
    assert!((gain_of(&d, &realm("frost")) - 0.5).abs() < EPS);
}

#[test]
fn the_fever_duck_holds_for_its_beat_once_per_break() {
    let mut d = director();
    let fever = |id: Option<&str>| MusicInput { fever_event: id.map(Into::into), ..on_floor(Some("storm")) };
    d.set_input(fever(None), 0.0);
    assert_eq!(d.voices()[0].gain, 1.0);
    d.set_input(fever(Some("turn-7")), 1000.0);
    assert!((d.voices()[0].gain - FEVER_DUCK_MULTIPLIER).abs() < EPS);
    // Re-rendering with the same event inside the beat keeps the duck; it does not restart it.
    d.set_input(fever(Some("turn-7")), 1500.0);
    assert!((d.voices()[0].gain - FEVER_DUCK_MULTIPLIER).abs() < EPS);
    d.set_input(fever(Some("turn-7")), 1000.0 + FEVER_DUCK_MS - 1.0);
    assert!((d.voices()[0].gain - FEVER_DUCK_MULTIPLIER).abs() < EPS);
    d.advance(1000.0 + FEVER_DUCK_MS);
    assert_eq!(d.voices()[0].gain, 1.0);
    // The same event never ducks twice.
    d.set_input(fever(Some("turn-7")), 5000.0);
    assert_eq!(d.voices()[0].gain, 1.0);
    // A new break does.
    d.set_input(fever(Some("turn-9")), 6000.0);
    assert!((d.voices()[0].gain - FEVER_DUCK_MULTIPLIER).abs() < EPS);
}

#[test]
fn the_fever_duck_acts_on_the_realm_loop_during_a_crossfade_too() {
    let mut d = director();
    d.set_input(on_floor(Some("frost")), 0.0);
    d.set_input(on_floor(Some("ember")), 1000.0);
    d.set_input(MusicInput { fever_event: Some("e".into()), ..on_floor(Some("ember")) }, 1600.0);
    assert!((gain_of(&d, &realm("ember")) - 0.5 * FEVER_DUCK_MULTIPLIER).abs() < EPS);
    assert!((d.fever_multiplier() - FEVER_DUCK_MULTIPLIER).abs() < EPS);
}

#[test]
fn pause_suppression_and_a_hidden_page_stop_the_music() {
    for input in [
        MusicInput { active: false, ..on_floor(Some("tide")) },
        MusicInput { suppressed: true, ..on_floor(Some("tide")) },
        MusicInput { page_visible: false, ..on_floor(Some("tide")) },
    ] {
        let mut d = director();
        d.set_input(on_floor(Some("tide")), 0.0);
        assert!(d.voices()[0].playing);
        d.set_input(input, 10.0);
        assert!(!d.voices()[0].playing);
        d.set_input(on_floor(Some("tide")), 20.0);
        let v = d.voices();
        assert!(v[0].playing && v.len() == 1, "the same voice resumes");
    }
}

#[test]
fn a_paused_track_does_not_fade_out_when_the_realm_changes() {
    let mut d = director();
    d.set_input(MusicInput { active: false, ..on_floor(Some("frost")) }, 0.0);
    d.set_input(MusicInput { active: false, ..on_floor(Some("ember")) }, 100.0);
    assert_eq!(d.voices().len(), 1);
}

#[test]
fn nothing_streams_a_track_not_preloaded_is_silent_and_recorded() {
    let mut d = MusicDirector::new();
    d.register_loop(TrackKey::Menu);
    d.set_input(on_floor(None), 0.0);
    let v = d.voices();
    assert_eq!((v[0].source, v[0].playing), (None, false));
    assert_eq!(d.unpreloaded, vec![TrackKey::Run]);
    let mut d = director();
    for (i, r) in REALM_IDS.iter().enumerate() {
        d.set_input(on_floor(Some(r)), i as f64 * 3000.0);
    }
    assert!(d.unpreloaded.is_empty());
}

#[test]
fn a_clock_that_steps_back_never_gives_a_negative_gain() {
    let mut d = director();
    d.set_input(on_floor(Some("frost")), 10_000.0);
    d.set_input(on_floor(Some("ember")), 20_000.0);
    d.advance(19_000.0);
    for v in d.voices() {
        assert!((0.0..=1.0).contains(&v.gain), "{v:?}");
    }
    assert_eq!(fade_progress(5000.0, 0.0), 0.0);
}
