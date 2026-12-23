//! The painted rooms (`docs/rust-rewrite/PLAN.md` 2.3; the TS in `src/renderer/components`): the painting behind the
//! board, everything that lives in it, its weather, and the gold that lands and stays (AGENTS.md rules 2 to 4).
//!
//! Two halves, kept apart:
//! - The simulation, pure and seeded: `frame` turns a `RoomInput` and a clock into a list of draws, from `life` (each
//!   room's creatures, lights and moving parts), `weather`, `gold` and `ambient`. It needs no GPU, and is what the
//!   tests and `rust/parity/rooms.sh` check against the TypeScript.
//! - The drawing: `pack` reads the art `bake-rooms` packed, `gpu` paints a draw list.

pub mod ambient;
pub mod clock;
pub mod draw;
pub mod frame;
pub mod gold;
pub mod gpu;
pub mod life;
pub mod pack;
pub mod weather;

pub use ambient::DriftTone;
pub use clock::{Clock, FixedClock, SceneClock};
pub use frame::{RoomFrame, RoomInput, Tier};
pub use gold::GoldPile;
pub use life::{Realm, RoomId};
