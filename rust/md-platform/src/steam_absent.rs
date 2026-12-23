//! Steam in a build without it (the web, and any build without the `steam` feature): the same calls as `steam.rs`,
//! which do nothing.

use crate::steam_rules::{Board, BoardView};
use md_core::RunState;
use serde_json::Value;

pub fn relaunches_through_steam(_app_id: u32) -> bool {
    false
}

#[derive(Default)]
pub struct Steam;

impl Steam {
    pub fn connect(_app_id: Option<u32>) -> Self {
        Steam
    }
    pub fn is_connected(&self) -> bool {
        false
    }
    pub fn on_deck(&self) -> bool {
        false
    }
    pub fn unlock<'a>(&mut self, _ids: impl IntoIterator<Item = &'a str>) {}
    pub fn run_ended(&mut self, _save: &Value, _run: &RunState, _now_ms: f64) {}
    pub fn presence(&mut self, _run: Option<&RunState>) {}
    pub fn pump(&mut self) -> bool {
        false
    }
    pub fn take_rank(&mut self) -> Option<(String, u32)> {
        None
    }
    pub fn board(&mut self, _board: &Board, _now_ms: f64) -> Option<BoardView> {
        None
    }
}
