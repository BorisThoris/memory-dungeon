//! The native game: `cargo run -p md-app --release -- [--seed=N] [--autoplay=slice] [--bench=1024] [--require-gpu=3090]`.
#![cfg_attr(feature = "packaged", windows_subsystem = "windows")]

fn main() {
    md_app::run();
}
