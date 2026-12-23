//! Memory Dungeon's audio (docs/rust-rewrite/PLAN.md, section 2.5; AGENTS.md rule 1).
//!
//! - [`composer`]: the day's music, ported note for note from `daily-music-composer.ts` (parity: `tests/composer_parity.rs`).
//! - [`director`]: the music bus's state with no audio in it: track, source, gain, crossfades, the ducks.
//! - [`cues`]: the sound effects: what each moment plays (`gameSfx.ts`, `uiSfx.ts`), and the voices made sound.
//! - [`webaudio`]: the Web Audio nodes the game's sound is built from, as functions over buffers.
//! - [`daily_render`]: the day's piece made sound, as `dailyMusicRender.ts` builds it.
//! - [`finish`]: a rendered piece made a seamless, levelled loop, byte for byte `dailyMusicFinish.ts`.
//! - [`adaptive`]: which music the screen and the run call for, and how loud (`resolveAdaptiveMusicState`).
//! - [`mixer`]: the director and the effects together: a music bus and a cue bus, everything preloaded.
//! - [`player`]: what makes the mixer heard: kira here, the browser's audio in `md-app` on the web.
//! - [`assets`], [`decode`]: the shipped Ogg files, read in place and decoded by lewton.
pub mod adaptive;
pub mod assets;
pub mod composer;
pub mod cues;
pub mod daily_render;
pub mod decode;
pub mod director;
pub mod finish;
pub mod mixer;
pub mod player;
pub mod webaudio;
