//! Memory Dungeon in Rust: the game shell (`docs/rust-rewrite/PLAN.md` 2.1). Phase 3's vertical slice: a run from a
//! seed, the memorize phase, cards turned with the mouse or a touch, matches and misses, the miss bank and the floor
//! clear into the next floor, every step an md-core action, drawn by md-render.

pub mod app;
pub mod autoplay;
pub mod game;
pub mod platform;
pub mod rooms;

/// Opens the window and runs the game until it closes.
pub fn run() {
    let cfg = platform::config();
    let event_loop = winit::event_loop::EventLoop::new().expect("event loop");
    #[cfg(not(target_arch = "wasm32"))]
    {
        let mut app = app::App::new(cfg);
        event_loop.run_app(&mut app).expect("event loop");
    }
    #[cfg(target_arch = "wasm32")]
    {
        use winit::platform::web::EventLoopExtWebSys;
        event_loop.spawn_app(app::App::new(cfg));
    }
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(start)]
pub fn start() {
    run();
}
