//! The kira mixer on kira's mock backend (no device is opened; nothing is heard): the shipped assets preload, the
//! music bus mirrors the director, a realm loop plays only there, and nothing is decoded in play.

use kira::backend::mock::{MockBackend, MockBackendSettings};
use kira::sound::PlaybackState;
use md_audio::assets::AudioAssets;
use md_audio::director::{MusicInput, Source, Track, TrackKey, REALM_IDS};
use md_audio::mixer::{gain_to_decibels, AppliedVoice, Bus, Mixer};

fn pump(mixer: &mut Mixer<MockBackend>) {
    let backend = mixer.manager_mut().backend_mut();
    backend.on_start_processing();
    backend.process();
}

fn on_floor(r: &str) -> MusicInput {
    MusicInput { track: Track::Run, realm: Some(r.into()), ..MusicInput::default() }
}

/// One mixer for the whole file: preloading decodes every shipped track and cue.
fn preloaded() -> (Mixer<MockBackend>, AudioAssets) {
    let assets = AudioAssets::shipped();
    let mut mixer = Mixer::<MockBackend>::new(MockBackendSettings { sample_rate: 48_000 }).expect("mock mixer");
    let report = mixer.preload(&assets);
    assert!(report.failed.is_empty(), "{:?}", report.failed);
    assert_eq!(report.tracks, assets.music.len());
    assert_eq!(report.cues, assets.cues.len());
    (mixer, assets)
}

#[test]
fn the_shipped_assets_are_all_there() {
    let assets = AudioAssets::shipped();
    assert!(assets.music.contains_key(&TrackKey::Menu));
    assert!(assets.music.contains_key(&TrackKey::Run));
    for realm in REALM_IDS {
        assert!(assets.music.contains_key(&TrackKey::Realm(realm.into())), "{realm} has no loop");
    }
    assert!(assets.cues.len() >= 50, "{} cues", assets.cues.len());
    // A realm loop (any music file) is not also a cue: it plays nowhere but the music bus.
    for path in assets.music.values() {
        assert!(!assets.cues.values().any(|c| c == path), "{} is also a cue", path.display());
    }
}

#[test]
fn the_mixer_plays_the_rules_of_the_music_bus() {
    let (mut mixer, assets) = preloaded();
    let decoded = mixer.decodes;
    assert_eq!(decoded, assets.music.len() + assets.cues.len());

    // The menu.
    mixer.update(MusicInput::default(), 0.0);
    pump(&mut mixer);
    assert_eq!(mixer.music_bus(), vec![AppliedVoice { key: TrackKey::Menu, source: Source::Loop, gain: 1.0, playing: true }]);
    assert_eq!(mixer.music_playback_states(), vec![(TrackKey::Menu, PlaybackState::Playing)]);

    // Into a run on frost: the menu stops, frost's loop is the music.
    mixer.update(on_floor("frost"), 1000.0);
    pump(&mut mixer);
    let bus = mixer.music_bus();
    assert_eq!(bus.len(), 1);
    assert_eq!(bus[0].key, TrackKey::Realm("frost".into()));

    // Frost to ember crossfades: both on the bus, then only ember.
    mixer.update(on_floor("ember"), 5000.0);
    mixer.advance(5600.0);
    pump(&mut mixer);
    let bus = mixer.music_bus();
    assert_eq!(bus.iter().map(|v| v.key.to_string()).collect::<Vec<_>>(), vec!["realm:frost", "realm:ember"]);
    assert!(bus.iter().all(|v| v.gain > 0.0 && v.gain < 1.0));
    mixer.advance(6200.0);
    pump(&mut mixer);
    assert_eq!(mixer.music_bus(), vec![AppliedVoice { key: TrackKey::Realm("ember".into()), source: Source::Loop, gain: 1.0, playing: true }]);

    // The fever duck reaches the bus, and lets go after its beat.
    mixer.update(MusicInput { fever_event: Some("t1".into()), ..on_floor("ember") }, 7000.0);
    assert!((mixer.music_bus()[0].gain - 0.6).abs() < 1e-12);
    mixer.advance(7900.0);
    assert_eq!(mixer.music_bus()[0].gain, 1.0);

    // Pause holds the voice paused; play resumes it.
    mixer.update(MusicInput { active: false, ..on_floor("ember") }, 8000.0);
    pump(&mut mixer);
    assert!(!mixer.music_bus()[0].playing);
    assert_ne!(mixer.music_playback_states()[0].1, PlaybackState::Playing);
    mixer.update(on_floor("ember"), 8100.0);
    pump(&mut mixer);
    assert!(mixer.music_bus()[0].playing);

    // Effects go to the cue bus, and only recordings of the cue manifests do: a track is not one.
    mixer.effect(8200.0, |sfx, gain| sfx.play_flip(gain, None));
    mixer.effect(8300.0, |sfx, gain| sfx.play_realm_event(gain, "wildfire", false));
    for (bus, name) in &mixer.started {
        match bus {
            Bus::Music => assert!(name == "menu" || name == "run" || name.starts_with("realm:"), "{name}"),
            Bus::Cue => assert!(assets.cues.contains_key(name), "{name}"),
        }
    }
    let cues: Vec<&str> = mixer.started.iter().filter(|(b, _)| *b == Bus::Cue).map(|(_, name)| name.as_str()).collect();
    assert_eq!(cues, vec!["sfx/flip", "sfx/realm-fire-2"]);

    // Every realm in turn: still nothing decoded in play, and nothing asked for that was not preloaded.
    for (i, realm) in REALM_IDS.iter().enumerate() {
        mixer.update(on_floor(realm), 10_000.0 + i as f64 * 2000.0);
        pump(&mut mixer);
    }
    assert_eq!(mixer.decodes, decoded);
    assert!(mixer.director().unpreloaded.is_empty());
}

/// A piece rendered here goes to the music bus ahead of the recorded loop, and leaves it when the player turns
/// Today's Music off.
#[test]
fn the_days_piece_plays_ahead_of_the_loop() {
    use md_audio::{composer::compose_daily_piece, daily_render::daily_piece_sound};
    let (mut mixer, _) = preloaded();
    let piece = compose_daily_piece("player-a|2026-10-18", "frost");
    let sound = daily_piece_sound(&piece);
    let seconds = sound.frames.len() as f64 / f64::from(sound.sample_rate);
    assert!((seconds - md_audio::daily_render::daily_piece_seconds(&piece)).abs() < 1e-3);
    let frost = TrackKey::Realm("frost".into());
    mixer.add_daily_piece(frost.clone(), sound);
    mixer.update(on_floor("frost"), 0.0);
    pump(&mut mixer);
    assert_eq!(mixer.music_bus(), vec![AppliedVoice { key: frost.clone(), source: Source::Daily, gain: 1.0, playing: true }]);
    assert_eq!(mixer.music_playback_states(), vec![(frost, PlaybackState::Playing)]);
    mixer.update(MusicInput { daily_music: false, ..on_floor("frost") }, 1000.0);
    assert_eq!(mixer.music_bus().last().unwrap().source, Source::Loop);
}

/// The effects through kira: queued notes play when the clock reaches them, a voice over the limit is cut, the volume
/// is each cue's own level, and no volume plays nothing.
#[test]
fn the_effects_play_on_the_cue_bus() {
    let (mut mixer, _) = preloaded();
    let decoded = mixer.decodes;
    let cues = |mixer: &Mixer<MockBackend>| mixer.started.iter().filter(|(bus, _)| *bus == Bus::Cue).count();

    // A legendary drop: its bell at once, then six notes 70 ms apart and a shimmer.
    mixer.effect(0.0, |sfx, gain| sfx.play_item_drop(gain, "legendary"));
    pump(&mut mixer);
    assert_eq!(mixer.started, vec![(Bus::Cue, "sfx/drop-legendary".to_string())]);
    mixer.advance(140.0);
    assert_eq!(cues(&mixer), 4);
    mixer.advance(1000.0);
    assert_eq!(cues(&mixer), 8);
    assert_eq!(mixer.started.last(), Some(&(Bus::Cue, "noise".to_string())));

    // Six flips at once: five may sound.
    mixer.advance(60_000.0);
    let before = mixer.cue_voices();
    for _ in 0..6 {
        mixer.effect(60_000.0, |sfx, gain| sfx.play_flip(gain, None));
    }
    assert_eq!(mixer.cue_voices() - before, 5);

    // Muted: the sting's first note was already due, its other two are dropped, and nothing else starts.
    mixer.effect(61_000.0, |sfx, gain| sfx.play_combo_stage(gain, 3.0));
    let started = cues(&mixer);
    mixer.set_effects_volume(1.0, 0.0);
    mixer.effect(61_000.0, |sfx, gain| sfx.play_shuffle(gain, false));
    mixer.advance(62_000.0);
    assert_eq!(cues(&mixer), started + 1);

    // Half volume is in the gain each cue is handed.
    mixer.set_effects_volume(0.5, 0.5);
    assert_eq!(mixer.effect(63_000.0, |_, gain| gain), 0.25);
    assert_eq!(mixer.decodes, decoded);
}

#[test]
fn a_mixer_without_the_preload_plays_nothing_rather_than_stream() {
    let mut mixer = Mixer::<MockBackend>::new(MockBackendSettings { sample_rate: 48_000 }).expect("mock mixer");
    mixer.update(on_floor("tide"), 0.0);
    pump(&mut mixer);
    assert!(mixer.music_bus().is_empty());
    assert_eq!(mixer.decodes, 0);
    assert_eq!(mixer.director().unpreloaded, vec![TrackKey::Run]);
}

#[test]
fn gain_to_decibels_is_twenty_log10_down_to_silence() {
    assert_eq!(gain_to_decibels(1.0).0, 0.0);
    assert!((gain_to_decibels(0.5).0 + 6.0206).abs() < 1e-3);
    assert_eq!(gain_to_decibels(0.0), kira::Decibels::SILENCE);
}
