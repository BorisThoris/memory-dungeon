//! What one action costs on a big board, by part: `cargo run --release -p md-core --example turn_cost -- [pairs]`.

use md_core::board_tile_generation_rules::create_tiles;
use md_core::{apply, create_run, Action, CreateRunOptions, RunState};
use std::hint::black_box;
use std::time::Instant;

/// The fastest and the median of `n` runs, in ms (the fastest is what the code costs; the VM is shared).
fn time<T>(name: &str, n: usize, mut f: impl FnMut() -> T) -> T {
    let mut ms = Vec::new();
    let mut last = None;
    for _ in 0..n {
        let start = Instant::now();
        last = Some(black_box(f()));
        ms.push(start.elapsed().as_secs_f64() * 1000.0);
    }
    ms.sort_by(f64::total_cmp);
    println!("{name:24} min {:9.3} ms   median {:9.3} ms", ms[0], ms[n / 2]);
    last.unwrap()
}

fn step(run: &RunState, action: Action) -> RunState {
    apply(run, &action).expect("the action is ported")
}

fn main() {
    let pairs: usize = std::env::args().nth(1).and_then(|a| a.parse().ok()).unwrap_or(1024);
    let mut run = create_run(&CreateRunOptions { run_seed: 1.0, game_mode: Some("endless".into()), ..Default::default() }).expect("a run");
    let tiles = create_tiles(1.0, pairs as f64, run.run_seed, run.run_rules_version, false);
    let board = run.board.as_mut().unwrap();
    let columns = (tiles.len() as f64).sqrt().ceil();
    board.rest.insert("columns".into(), columns.into());
    board.rest.insert("rows".into(), (tiles.len() as f64 / columns).ceil().into());
    board.rest.insert("pairCount".into(), (pairs as f64).into());
    board.tiles = tiles;
    let playing = step(&run, Action::Study);
    let tiles = &playing.board.as_ref().unwrap().tiles;
    let first = tiles[0].clone();
    let twin = tiles.iter().find(|t| t.id != first.id && t.pair_key == first.pair_key).unwrap().id.clone();
    let other = tiles.iter().find(|t| t.pair_key != first.pair_key).unwrap().id.clone();
    let flip = |id: &str| Action::Flip { tile_id: id.to_string() };
    println!("{} cards", tiles.len());
    let copy = time("clone", 20, || playing.clone());
    time("compare equal runs", 20, || copy == playing);
    let one = time("first flip", 20, || step(&playing, flip(&first.id)));
    let miss = time("second flip", 20, || step(&one, flip(&other)));
    let pair = step(&one, flip(&twin));
    time("resolve a miss", 10, || step(&miss, Action::Resolve));
    time("resolve a match", 10, || step(&pair, Action::Resolve));
}
