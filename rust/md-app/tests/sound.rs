//! The real shell played through a run on kira's mock backend (no device is opened; nothing is heard): which music and
//! which effects it asks for, and that the web build's sound folder holds every file the game plays.
//! The shell needs the baked fonts: run `rust/md-app/web/build.sh` once.

use std::path::{Path, PathBuf};
use std::process::Command;

use kira::backend::mock::{MockBackend, MockBackendSettings};
use md_app::game::{new_run, Game};
use md_app::shell::{Sheet, Shell};
use md_app::sound::{GamePlayer, Sound};
use md_audio::assets::sound_files;
use md_audio::cues::render::VoiceStream;
use md_audio::director::{Source, TrackKey};
use md_audio::mixer::Bus;
use md_audio::player::{KiraPlayer, Player};
use md_ui::Press;
use serde_json::json;

/// kira on its mock backend, which is run by hand, once a frame.
struct Pumped(KiraPlayer<MockBackend>);

impl Player for Pumped {
    type Clip = <KiraPlayer<MockBackend> as Player>::Clip;

    fn play_loop(&mut self, id: u64, clip: &Self::Clip, gain: f64) -> Result<(), String> {
        self.0.play_loop(id, clip, gain)
    }
    fn set_loop_gain(&mut self, id: u64, gain: f64) {
        self.0.set_loop_gain(id, gain)
    }
    fn set_loop_playing(&mut self, id: u64, playing: bool) {
        self.0.set_loop_playing(id, playing)
    }
    fn stop_loop(&mut self, id: u64) {
        self.0.stop_loop(id)
    }
    fn play_voice(&mut self, id: u64, voice: VoiceStream, wait: f64) -> Result<(), String> {
        self.0.play_voice(id, voice, wait)
    }
    fn stop_voice(&mut self, id: u64, seconds: f64) {
        self.0.stop_voice(id, seconds)
    }
    fn voices(&self) -> usize {
        self.0.voices()
    }
    fn tick(&mut self) {
        // 16 ms at 48 kHz, in kira's blocks.
        let backend = self.0.manager_mut().backend_mut();
        backend.on_start_processing();
        (0..6).for_each(|_| backend.process());
    }
}

fn web() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("web")
}

fn copied(name: &str) -> PathBuf {
    let folder = std::env::temp_dir().join(format!("md-sound-{name}-{}", std::process::id()));
    let status = Command::new("bash").arg(web().join("copy-sounds.sh")).arg(&folder).status().unwrap();
    assert!(status.success());
    folder
}

fn missing(folder: &Path) -> Vec<String> {
    sound_files().into_iter().map(|(_, path)| path).filter(|path| !folder.join(path).is_file()).collect()
}

fn shell(folder: &Path, player_key: Option<&str>) -> Shell {
    let fonts = std::fs::read(web().join("assets/ui-fonts.bin")).expect("the baked fonts: run rust/md-app/web/build.sh");
    let mut shell = Shell::new(md_ui::Fonts::from_pack(&fonts).unwrap(), md_app::keeper::Keeper::in_memory(), Some(1.0));
    let player: GamePlayer = Box::new(Pumped(KiraPlayer::new(MockBackendSettings { sample_rate: 48_000 }).unwrap()));
    shell.sound = Sound::with_player(player, &folder.display().to_string(), player_key.map(str::to_string));
    while !shell.sound.load() {
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    shell
}

/// Plays frames for `ms`, and says which cues started.
fn frames(shell: &mut Shell, ms: f64) -> Vec<String> {
    shell.sound.heard.clear();
    (0..(ms / 16.0).ceil() as usize).for_each(|_| shell.update(16.0, false));
    shell.sound.heard.iter().filter(|(bus, _)| *bus == Bus::Cue).map(|(_, name)| name.clone()).collect()
}

fn press(shell: &mut Shell, press: Press) -> Vec<String> {
    shell.press(press);
    frames(shell, 16.0)
}

fn track(shell: &Shell) -> Option<TrackKey> {
    shell.sound.music_bus().iter().filter(|v| v.playing).last().map(|v| v.key.clone())
}

/// Turns two cards of one pair, or of two, and waits for the turn to resolve.
fn turn(shell: &mut Shell, matching: bool) -> Vec<String> {
    let game = shell.game.as_mut().unwrap();
    let hidden: Vec<usize> = (0..game.cards.len()).filter(|&i| game.cards[i].state == "hidden").collect();
    let (a, b) = hidden
        .iter()
        .flat_map(|&a| hidden.iter().map(move |&b| (a, b)))
        .find(|&(a, b)| a != b && (game.cards[a].pair_key == game.cards[b].pair_key) == matching)
        .expect("two such cards");
    game.press_card(a);
    game.press_card(b);
    let mut heard = frames(shell, 16.0);
    assert_eq!(heard.iter().filter(|cue| *cue == "sfx/flip").count(), 2, "{heard:?}");
    for _ in 0..400 {
        if shell.game.as_ref().unwrap().status() != "resolving" {
            break;
        }
        heard.extend(frames(shell, 16.0));
    }
    heard
}

fn has(heard: &[String], cue: &str) {
    assert!(heard.iter().any(|h| h.starts_with(cue)), "no {cue} in {heard:?}");
}

#[test]
fn the_web_build_has_every_sound_the_game_plays() {
    let folder = copied("web");
    assert_eq!(missing(&folder), Vec::<String>::new());
    std::fs::remove_file(folder.join("music/realm/tide-ambience.ogg")).unwrap();
    assert_eq!(missing(&folder), vec!["music/realm/tide-ambience.ogg"]);
    std::fs::remove_dir_all(folder).unwrap();
}

#[test]
fn a_run_is_heard_from_the_menu_to_its_end() {
    let folder = copied("run");
    let mut shell = shell(&folder, None);
    std::fs::remove_dir_all(folder).unwrap();

    frames(&mut shell, 32.0);
    assert_eq!(track(&shell), Some(TrackKey::Menu));
    has(&press(&mut shell, Press::Settings), "ui/menu-open");
    assert_eq!(track(&shell), None);
    has(&press(&mut shell, Press::Back), "ui/ui-back");
    assert_eq!(track(&shell), Some(TrackKey::Menu));

    has(&press(&mut shell, Press::Play), "ui/run-start");
    let in_run = track(&shell).unwrap();
    assert!(in_run.is_run_family(), "{in_run}");
    has(&press(&mut shell, Press::Pause), "ui/pause-open");
    assert_eq!(track(&shell), None, "the music waits while paused");
    has(&press(&mut shell, Press::Resume), "ui/pause-resume");
    assert_eq!(track(&shell), Some(in_run.clone()));

    // The page hidden pauses the music at once, without a frame.
    shell.sound.set_visible(false);
    assert_eq!(track(&shell), None);
    shell.sound.set_visible(true);
    assert_eq!(track(&shell), Some(in_run));

    // The study's last moments tick; then a match, a miss and the rest of the floor.
    let study = frames(&mut shell, 60_000.0);
    assert!(!study.is_empty(), "the study closes in silence");
    assert_eq!(shell.game.as_ref().unwrap().status(), "playing");
    has(&turn(&mut shell, true), "sfx/match");
    has(&turn(&mut shell, false), "sfx/mismatch");
    let mut last = Vec::new();
    while shell.game.as_ref().unwrap().status() == "playing" {
        last = turn(&mut shell, true);
    }
    assert_eq!(shell.game.as_ref().unwrap().status(), "levelComplete");
    last.extend(frames(&mut shell, 100.0));
    has(&last, "sfx/floor-clear");
    frames(&mut shell, 3000.0);
    assert_eq!(shell.sheet, Sheet::Clear);

    // The volumes: no effects, then no music.
    shell.sound.set("sfxVolume", &json!(0.0));
    assert_eq!(press(&mut shell, Press::Pause), Vec::<String>::new());
    shell.sound.set("sfxVolume", &json!(0.8));
    shell.sound.set("musicVolume", &json!(0.0));
    frames(&mut shell, 100.0);
    assert!(shell.sound.music_bus().iter().all(|voice| voice.gain == 0.0 || !voice.playing));

    let end = press(&mut shell, Press::Abandon);
    has(&end, "ui/ui-back");
    has(&end, "ui/game-over-open");
    assert_eq!(track(&shell), None);
}

/// The first run waits for today's music, which is then what plays; and the store's own sounds.
#[test]
fn a_run_waits_for_todays_music_and_the_store_is_heard() {
    let folder = copied("day");
    let mut shell = shell(&folder, Some("a-player"));
    std::fs::remove_dir_all(folder).unwrap();
    shell.press(Press::Play);
    assert!(shell.game.is_none() && shell.holding.is_some());
    while shell.holding.is_some() {
        std::thread::sleep(std::time::Duration::from_millis(20));
        shell.update(1.0, false);
    }
    frames(&mut shell, 1500.0);
    assert_eq!(shell.sound.music_bus().last().unwrap().source, Source::Daily);

    // To the stop after floor 3.
    let mut opened = Vec::new();
    for _ in 0..2000 {
        match (shell.sheet, shell.game.as_ref().unwrap().status()) {
            (Sheet::Store, _) => break,
            (Sheet::Clear, _) => drop(press(&mut shell, Press::Descend)),
            (_, "memorize") => shell.game.as_mut().unwrap().start_early(),
            (_, "playing") => drop(turn(&mut shell, true)),
            _ => opened = frames(&mut shell, 50.0),
        }
    }
    assert_eq!(shell.sheet, Sheet::Store);
    has(&opened, "sfx/store-open");
    let bought = press(&mut shell, Press::Buy("shuffle".into()));
    has(&bought, "ui/menu-open");
}

/// A turn that breaks a chunk at Fever makes the music step aside, in every run.
#[test]
fn a_fever_break_ducks_the_music() {
    let folder = copied("fever");
    let mut shell = shell(&folder, None);
    std::fs::remove_dir_all(folder).unwrap();
    for seed in [1.0, 2.0] {
        shell.play(Game::new(new_run(seed).unwrap()));
        shell.game.as_mut().unwrap().start_early();
        frames(&mut shell, 1500.0);
        let level = |shell: &Shell| shell.sound.music_bus().last().unwrap().gain;
        let before = level(&shell);
        let game = shell.game.as_mut().unwrap();
        let mut turn = json!({ "type": "board.turn_resolved", "eventId": "app:9:1", "announcement": { "chunkPairsBrokenBefore": 0, "chunkPairsBrokenAfter": 3, "chainTierAfter": "sharp" } });
        let moment = |turn: &serde_json::Value, run: &md_core::RunState| md_app::cues::Moment { kind: "test".into(), before: run.clone(), events: vec![turn.clone()] };
        game.moments.push(moment(&turn, &game.run));
        frames(&mut shell, 16.0);
        assert_eq!(level(&shell), before, "no duck below Fever");
        turn["announcement"]["chainTierAfter"] = json!("fever");
        let game = shell.game.as_mut().unwrap();
        game.moments.push(moment(&turn, &game.run));
        frames(&mut shell, 16.0);
        assert!((level(&shell) / before - 0.6).abs() < 0.01, "run {seed}: {} of {before}", level(&shell));
        frames(&mut shell, 1200.0);
        assert!((level(&shell) - before).abs() < 1e-9);
    }
}
