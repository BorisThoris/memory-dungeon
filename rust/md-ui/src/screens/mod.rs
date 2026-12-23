//! The game's screens, each a function from what it shows to quads and pressable areas.

pub mod menu;
pub mod page;
pub mod results;
pub mod run;
pub mod settings;
pub mod sheet;
pub mod store;

/// The board powers on the dock (`RUN_SHELL_TOOL_CATALOG`), in the dock's order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tool {
    Shuffle,
    Swap,
    Row,
    Pin,
    Peek,
    Bomb,
    Sweep,
    Inscribe,
    Meteor,
    Crucible,
    StormGlass,
    StillBell,
    MisersPurse,
    Ignite,
    Hold,
    Carve,
    Reprise,
    Undo,
}

/// A choice drawn as one line that opens into a list, on a narrow window.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum List {
    Section,
    Language,
}

/// What a button on a menu page does. A setting is named by its key in the save.
#[derive(Clone, Debug, PartialEq)]
pub enum MenuPress {
    /// The category or section shown.
    Section(&'static str),
    Tab(&'static str),
    Open(List),
    Toggle(&'static str),
    Choose(&'static str, &'static str),
    /// A slider's thread: the value is where it was pressed.
    Slide(&'static str),
    /// Waits for the key this action is to have.
    Rebind(&'static str),
    ResetKeys,
    ResetSettings,
    SaveSettings,
    DiscardSettings,
    KeepEditing,
}

/// What a button does.
#[derive(Clone, Debug, PartialEq)]
pub enum Press {
    Play,
    Settings,
    Back,
    Pause,
    Resume,
    Abandon,
    MainMenu,
    PlayAgain,
    Quit,
    Language(&'static str),
    /// Something on a menu page (`md-app/src/menus.rs` answers it).
    Menu(MenuPress),
    Tool(Tool),
    /// The trait, direction or relic an armed tool asked for.
    Choice(String),
    Buy(String),
    SetAside(String),
    Reroll,
    /// The next floor's realm, by its door.
    Door(usize),
    Descend,
    /// A sheet's own ground: takes the press so nothing under it does.
    Nothing,
}
