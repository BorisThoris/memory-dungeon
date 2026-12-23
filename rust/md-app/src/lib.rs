//! Memory Dungeon in Rust: the game shell (`docs/rust-rewrite/PLAN.md` 2.1). `app` is the window and the GPU, `shell` the
//! screens and what a press does, `game` a run played through md-core's commands.

pub mod access;
pub mod app;
pub mod autoplay;
pub mod cards;
pub mod cues;
pub mod game;
pub mod keeper;
pub mod menu_tour;
pub mod menus;
pub mod pad;
pub mod platform;
pub mod rooms;
pub mod run_setup;
pub mod shell;
pub mod steam;
pub mod sound;
pub mod tutorial;
#[cfg(target_arch = "wasm32")]
pub mod web_audio;

/// Opens the window and runs the game until it closes.
pub fn run() {
    let cfg = platform::config();
    if steam::launch(&cfg) {
        return;
    }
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
    // The workers that make the day's music load this same module, and have no window.
    if web_sys::window().is_some() {
        run();
    }
}
