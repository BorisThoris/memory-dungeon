//! The native game: `cargo run -p md-app --release -- [--seed=N] [--autoplay=slice] [--bench=1024] [--require-gpu=3090]`.
fn main() {
    md_app::run();
}
