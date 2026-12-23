//! The game's screens, each a function from what it shows to quads and pressable areas.

pub mod menu;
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

/// What a button does.
#[derive(Clone, Debug, PartialEq)]
pub enum Press {
    Play,
    /// Goes on with the run put down.
    Continue,
    /// Leaves the run waiting on the menu.
    SaveAndLeave,
    Settings,
    Back,
    Pause,
    Resume,
    Abandon,
    MainMenu,
    PlayAgain,
    Quit,
    Language(&'static str),
    ReduceMotion(bool),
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
