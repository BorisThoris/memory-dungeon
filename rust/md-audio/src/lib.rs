//! Memory Dungeon's audio (docs/rust-rewrite/PLAN.md, section 2.5; AGENTS.md rule 1).
//!
//! - [`composer`]: the day's music, ported note for note from `daily-music-composer.ts` (parity: `tests/composer_parity.rs`).
//! - [`director`]: the music bus's state with no audio in it: track, source, gain, crossfades, the ducks.
//! - [`mixer`]: kira on top of the director: a music bus and a cue bus, everything preloaded.
//! - [`assets`], [`decode`]: the shipped Ogg files, read in place and decoded by lewton.
pub mod assets;
pub mod composer;
pub mod decode;
pub mod director;
pub mod mixer;
