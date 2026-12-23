//! A run that ends well: the Warden felled, and what the results say of it.

use md_app::game::{new_run, Game};
use md_app::keeper::Keeper;
use md_app::shell::{Sheet, Shell};
use md_core::RunState;
use md_platform::SaveData;
use md_ui::screens::results::RunEnd;
use md_ui::{Fonts, Press, Tr};
use serde_json::{json, Value};

/// The Warden's floor just cleared, under a challenge.
fn cleared() -> RunState {
    let mut run = new_run(5.0).unwrap();
    run.status = "levelComplete".into();
    run.set("wardenOutcome", "cleared".into());
    run.set("challengeId", "scholars_road".into());
    let board = run.board.as_mut().unwrap();
    board.level = 40.0;
    board.rest.insert("floorArchetypeId".into(), "warden_hall".into());
    run
}

fn shell() -> Option<Shell> {
    let Ok(pack) = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/web/assets/ui-fonts.bin")) else {
        eprintln!("skipped: ui-fonts.bin is not baked");
        return None;
    };
    let mut shell = Shell::new(Fonts::from_pack(&pack).unwrap(), Keeper::in_memory(), Some(1.0));
    shell.play(Game::new(cleared()));
    for _ in 0..200 {
        shell.update(50.0, false);
    }
    assert_eq!(shell.sheet, Sheet::Warden);
    shell.draw(&mut Vec::new(), 390.0, 844.0, 1.0, false);
    assert!(shell.offers(|p| *p == Press::Descend) && shell.offers(|p| *p == Press::Endless));
    Some(shell)
}

#[test]
fn the_win_taken_ends_the_run_and_completes_the_challenge() {
    let Some(mut shell) = shell() else { return };
    assert!(shell.click_on(|p| *p == Press::Descend));
    for _ in 0..200 {
        shell.update(50.0, false);
    }
    assert_eq!(shell.sheet, Sheet::Results);
    let stats = &shell.keeper.save["playerStats"];
    assert_eq!(stats["challengesCompleted"], json!(["scholars_road"]));
    assert_eq!(stats["descent"]["wardenClears"].as_f64(), Some(1.0));
    assert_eq!(shell.keeper.save["lastRunSummary"]["runEndReason"], "warden_cleared");
}

#[test]
fn endless_goes_on_with_the_same_run() {
    let Some(mut shell) = shell() else { return };
    assert!(shell.click_on(|p| *p == Press::Endless));
    let game = shell.game.as_ref().unwrap();
    assert_eq!((shell.sheet, game.hud.floor, game.status()), (Sheet::None, 41, "memorize"));
    assert_eq!(game.run.get("endless"), Some(&Value::Bool(true)));
}

#[test]
fn the_results_say_how_the_run_ended() {
    let mut save: SaveData = Keeper::in_memory().typed();
    save.player_stats.descent = serde_json::from_value(json!({ "wardenClears": 0, "deepestFloor": 9, "deepestActId": "gate", "deepestDreadTierId": null, "bestDepth": 0 })).unwrap();
    let read = |run: &RunState| RunEnd::read(&Tr::english(), run, &save);
    let won = read(&md_core::warden_rules::end_run_after_warden_clear(&cleared()).unwrap());
    assert_eq!((won.verdict(), won.cause.as_str()), ("THE WARDEN FALLS", "You cleared the Warden's hall on floor 40. The Descent is won."));
    assert_eq!(won.lines[0], "Challenge completed: The Scholar’s Road.");
    assert!(won.help.is_none());
    assert!(won.lines[2].contains("the first Warden felled") && won.lines[2].contains("Depth 1 opened"), "{:?}", won.lines);

    let mut table = new_run(5.0).unwrap();
    table.set("passAndPlay", md_core::pass_and_play_rules::create_pass_and_play(2.0));
    table.status = "gameOver".into();
    table.set("runEndReason", "pass_and_play_final_floor".into());
    let done = read(&table);
    assert_eq!((done.verdict(), done.cause.as_str()), ("TABLE SETTLED", "The table played its last floor, floor 1."));
    assert!(done.lines.is_empty(), "{:?}", done.lines);

    let mut lost = cleared();
    lost.status = "gameOver".into();
    lost.set("wardenOutcome", "fell".into());
    lost.set("runEndReason", "miss_budget".into());
    assert_eq!(read(&lost).lines[0], "Challenge: The Scholar’s Road. Fell the Warden to complete it.");
}
