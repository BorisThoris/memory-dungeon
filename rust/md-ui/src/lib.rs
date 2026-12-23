//! Memory Dungeon's screens over md-render's quads (`docs/rust-rewrite/PLAN.md` 2.4). A screen is a function that draws
//! into a `Ui` and names what each button does; md-app plays what was pressed. Nothing here changes a run.

pub mod archive_model;
pub mod art;
pub mod data;
pub mod i18n;
pub mod key_bindings;
pub mod screens;
pub mod settings_model;
pub mod text;
pub mod trial_model;
pub mod ui;

pub use i18n::Tr;
pub use screens::{List, MenuPress, Press, Tool};
pub use text::{Face, Fonts};
pub use ui::Ui;
