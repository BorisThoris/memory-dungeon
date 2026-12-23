//! The game's screens, each a function from what it shows to quads and pressable areas.

pub mod archive;
pub mod codex;
pub mod collection;
pub mod inventory;
pub mod menu;
pub mod page;
pub mod path;
pub mod profile;
pub mod results;
pub mod run;
pub mod run_end;
pub mod settings;
pub mod sheet;
pub mod store;
pub mod table;
pub mod trial;
pub mod tutorial;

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

/// The pages that open from the title page, and some from a paused run.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Page {
    /// The ways to start a run.
    Path,
    Codex,
    Collection,
    Profile,
    Inventory,
    Tutorial,
}

/// One choice of a run's setup; "" is the usual camp and no kit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pick {
    Camp(&'static str),
    Kit(&'static str),
    Depth(usize),
    Scholar,
    PinVow,
    Calm,
    Wild,
    Unrecorded,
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
    /// An entry of the open Codex section, by its place in it, or back to the section.
    Entry(Option<usize>),
    /// Begins a lesson, or begins it again; goes on to its next step.
    Lesson(&'static str),
    LessonNext,
    /// Wears something from the Collection.
    Wear(&'static str),
    /// Keeps a relic off the store's shelf, or lets it back.
    Ban(&'static str),
    Pick(Pick),
    /// Types into the field for a run's key; plays the key in it.
    TypeKey,
    PlayKey,
    /// Copies a run's key.
    Copy(String),
    /// The run's numbers, opened from its end or put away.
    Record(bool),
    /// The stop's question before leaving gold unspent, asked or put away.
    LeaveCamp(bool),
}

/// What a button does.
#[derive(Clone, Debug, PartialEq)]
pub enum Press {
    /// A Classic run, as it comes.
    Play,
    /// The run a setup asks for.
    Start(md_platform::run_start::RunSetup),
    /// Goes on with the run put down.
    Continue,
    /// Leaves the run waiting on the menu.
    SaveAndLeave,
    Settings,
    Open(Page),
    Back,
    Pause,
    Resume,
    Abandon,
    MainMenu,
    PlayAgain,
    /// The same board again.
    Rematch,
    Quit,
    Language(&'static str),
    /// Something on a menu page (`md-app/src/menus.rs` answers it).
    Menu(MenuPress),
    Tool(Tool),
    /// The trait, direction or relic an armed tool asked for.
    Choice(String),
    Buy(String),
    SetAside(String),
    /// A held relic, sold at the stop.
    Sell(String),
    Reroll,
    /// The next floor's realm, by its door.
    Door(usize),
    Descend,
    /// Past the felled Warden, instead of taking the win (`Descend`).
    Endless,
    /// A sheet's own ground: takes the press so nothing under it does.
    Nothing,
}
