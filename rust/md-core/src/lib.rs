//! Memory Dungeon's rules in Rust (`docs/rust-rewrite/PLAN.md`). Phase 1: ported from `src/shared` function by
//! function, proved against the TypeScript rules by `md-parity`.
//!
//! Every entry point takes a run and returns the next run, as the TS functions do. A run in a state the port does not
//! cover yet (a mutator, a relic, a trait it has not learnt) is refused with `Unsupported(feature)`: the port never
//! guesses.

pub mod common;
pub mod flip;
pub mod realm;
pub mod resolve;
pub mod rng;
pub mod state;
pub mod study;

use serde::Deserialize;
pub use state::RunState;

/// What a step of play is: the soak's actions and the test hall's steps, in one vocabulary.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "do", rename_all = "camelCase")]
pub enum Action {
    Study,
    Flip {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    Resolve,
    Descend,
    Shuffle,
    Bomb {
        #[serde(rename = "tileId")]
        tile_id: Option<String>,
    },
    Peek {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    Buy {
        id: String,
    },
    /// The test hall's turn steps: every named card flipped (one already up is the turn's own), then resolved.
    Match {
        #[serde(rename = "pairKey")]
        pair_key: String,
    },
    Miss {
        a: String,
        b: String,
    },
    Turn {
        a: String,
        b: String,
    },
    /// Anything else the corpus holds; the port names it and refuses it.
    #[serde(other)]
    Other,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Refusal {
    /// A rule or an action the port has not covered yet.
    Unsupported(String),
}

pub type Step = Result<RunState, Refusal>;

pub(crate) fn unsupported<T>(feature: &str) -> Result<T, String> {
    Err(feature.to_string())
}

impl From<String> for Refusal {
    fn from(feature: String) -> Self {
        Refusal::Unsupported(feature)
    }
}

/// Plays one action on the run.
pub fn apply(run: &RunState, action: &Action) -> Step {
    if run.rules() != 127 {
        return Err(Refusal::Unsupported(format!("rules_version.{}", run.rules())));
    }
    match action {
        Action::Study => study::finish_memorize_phase(run),
        Action::Flip { tile_id } => flip::flip_tile(run, tile_id),
        Action::Resolve => resolve::resolve_board_turn(run),
        Action::Match { pair_key } => resolve::play_match_step(run, pair_key),
        Action::Miss { a, b } | Action::Turn { a, b } => resolve::play_whole_turn(run, &[a.clone(), b.clone()]),
        Action::Descend => Err(Refusal::Unsupported("action.descend".into())),
        Action::Shuffle => Err(Refusal::Unsupported("action.shuffle".into())),
        Action::Bomb { .. } => Err(Refusal::Unsupported("action.bomb".into())),
        Action::Peek { .. } => Err(Refusal::Unsupported("action.peek".into())),
        Action::Buy { .. } => Err(Refusal::Unsupported("action.buy".into())),
        Action::Other => Err(Refusal::Unsupported("action.other".into())),
    }
}
