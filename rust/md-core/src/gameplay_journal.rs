//! `gameplay-journal.ts`: the last commands a run took and the events they made, which its summary keeps.
//!
//! The TypeScript run carries the journal. Here a turn copies the run many times, so the host holds it beside the run and
//! writes it in when the run is kept or ends.

use serde_json::{Map, Value};

use crate::state::RunState;

pub const COMMAND_LIMIT: usize = 64;
pub const EVENT_LIMIT: usize = 256;
const COMMANDS: &str = "gameplayCommandJournal";
const EVENTS: &str = "gameplayEventJournal";

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Journal {
    pub commands: Vec<Value>,
    pub events: Vec<Value>,
}

/// `boundedUniqueBy`: a later entry replaces the one that shares its id, and the newest `limit` stay.
fn push(list: &mut Vec<Value>, entry: Value, id: &str, limit: usize) {
    list.retain(|held| held.get(id) != entry.get(id));
    list.push(entry);
    let over = list.len().saturating_sub(limit);
    list.drain(..over);
}

impl Journal {
    /// Takes the journal a kept run carries.
    pub fn take(run: &mut RunState) -> Self {
        let mut list = |key: &str| match run.rest.shift_remove(key) {
            Some(Value::Array(items)) => items,
            _ => Vec::new(),
        };
        Journal { commands: list(COMMANDS), events: list(EVENTS) }
    }

    /// `appendGameplayJournal`, for an accepted command.
    pub fn append(&mut self, command: Map<String, Value>, events: Vec<Value>) {
        push(&mut self.commands, Value::Object(command), "commandId", COMMAND_LIMIT);
        for event in events {
            push(&mut self.events, event, "eventId", EVENT_LIMIT);
        }
    }

    /// Writes the journal into a run about to be kept or recorded.
    pub fn write(&self, run: &mut RunState) {
        for (key, list) in [(COMMANDS, &self.commands), (EVENTS, &self.events)] {
            if !list.is_empty() {
                run.set(key, Value::Array(list.clone()));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_reissued_command_moves_to_the_end_and_the_oldest_leave() {
        let mut journal = Journal::default();
        let command = |id: usize| json!({ "commandId": format!("c{id}") }).as_object().unwrap().clone();
        for id in (0..COMMAND_LIMIT + 2).chain([5]) {
            journal.append(command(id), vec![json!({ "eventId": format!("c{id}:0") })]);
        }
        assert_eq!(journal.commands.len(), COMMAND_LIMIT);
        assert_eq!((&journal.commands[0]["commandId"], &journal.commands[COMMAND_LIMIT - 1]["commandId"]), (&json!("c2"), &json!("c5")));
        assert_eq!(journal.events.len(), COMMAND_LIMIT + 2);
    }
}
