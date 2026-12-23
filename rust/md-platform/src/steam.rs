//! Steam (`src/main/steam.ts`, `steam-leaderboards.ts`) through `steamworks-rs`, behind the `steam` feature. Without a
//! running Steam client `connect` answers a `Steam` that does nothing, and the game plays on. Nothing here fails a
//! caller: Steam is a side channel, and what goes wrong is only logged.
//!
//! steamworks-rs holds a lock while it runs an answer's closure, and asking Steam anything takes the same lock. So a
//! closure only posts an `Answer`, and `pump` acts on it once the closures have run.

use crate::steam_rules::{achievement_api_name, entries_of, is_recorded, stat_totals, trial_open, Board, BoardView, Entry, Presence, Row, BOARD_ROWS};
use indexmap::IndexMap;
use md_core::RunState;
use serde_json::Value;
use std::collections::VecDeque;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::time::{Duration, Instant};
use steamworks::{AppId, CallbackHandle, Client, GameOverlayActivated, Leaderboard, LeaderboardDataRequest, LeaderboardDisplayType, LeaderboardEntry, LeaderboardSortMethod, SteamId, UploadScoreMethod};

/// `STEAM_LEADERBOARD_CACHE_MS`: Steam limits how often a game may ask.
const BOARD_FRESH: Duration = Duration::from_secs(60);

/// `restartAppIfNecessary`: true when the game was started outside Steam and Steam is starting it again. The caller then
/// leaves at once. Always false with a `steam_appid.txt` beside the game, which is why none ships.
pub fn relaunches_through_steam(app_id: u32) -> bool {
    steamworks::restart_app_if_necessary(AppId(app_id))
}

enum Answer {
    Overlay(bool),
    /// The board asked for by name, and whether it would have been created; `None` when Steam has none.
    Found(String, bool, Option<Leaderboard>),
    /// An upload's new global rank, and the trial it was for.
    Uploaded(String, Option<String>, Option<u32>),
    /// One of a board's three lists, by its place in `BoardState::lists`.
    Rows(String, usize, Vec<LeaderboardEntry>),
}

/// The three lists a view is made of.
const LISTS: usize = 3;

#[derive(Default)]
struct BoardState {
    handle: Option<Leaderboard>,
    finding: bool,
    /// Scores waiting for the handle.
    waiting: Vec<Entry>,
    /// A screen asked for the rows.
    wanted: bool,
    lists: [Option<Vec<LeaderboardEntry>>; LISTS],
    downloading: bool,
    /// A score went up while the rows were on their way: they are asked for again.
    outdated: bool,
    view: Option<(Instant, BoardView)>,
}

struct Connected {
    client: Client,
    answers: Receiver<Answer>,
    post: Sender<Answer>,
    /// Dropping it would stop the overlay's news.
    _overlay: CallbackHandle,
    presence: Option<Presence>,
    boards: IndexMap<String, BoardState>,
    /// Trials posted this session: the attempt counts once.
    trials_sent: Vec<String>,
    ranks: VecDeque<(String, u32)>,
}

#[derive(Default)]
pub struct Steam(Option<Connected>);

impl Steam {
    /// Connects to the running client. Called before the window opens, so the overlay can hook the graphics device.
    /// Without an app id Steam supplies the one it started the game with.
    pub fn connect(app_id: Option<u32>) -> Self {
        let client = match app_id.map_or_else(Client::init, Client::init_app) {
            Ok(client) => client,
            Err(e) => {
                eprintln!("[steam] not available, playing without it: {e}");
                return Steam(None);
            }
        };
        let (post, answers) = channel();
        let overlay = post.clone();
        let _overlay = client.register_callback(move |news: GameOverlayActivated| {
            let _ = overlay.send(Answer::Overlay(news.active));
        });
        eprintln!("[steam] connected, app {}", client.utils().app_id().0);
        Steam(Some(Connected { client, answers, post, _overlay, presence: None, boards: IndexMap::new(), trials_sent: Vec::new(), ranks: VecDeque::new() }))
    }

    pub fn is_connected(&self) -> bool {
        self.0.is_some()
    }

    pub fn on_deck(&self) -> bool {
        self.0.as_ref().is_some_and(|steam| steam.client.utils().is_steam_running_on_steam_deck())
    }

    /// Unlocks achievements by their in-game ids. Those Steam already holds are left alone, so the whole profile's can
    /// be handed over at start-up: that is how an unlock missed while Steam was away arrives.
    pub fn unlock<'a>(&mut self, ids: impl IntoIterator<Item = &'a str>) {
        let Some(steam) = &self.0 else { return };
        let stats = steam.client.user_stats();
        let mut changed = false;
        for name in ids.into_iter().map(achievement_api_name) {
            let achievement = stats.achievement(name);
            if achievement.get() == Ok(true) {
                continue;
            }
            match achievement.set() {
                Ok(()) => changed = true,
                Err(()) => eprintln!("[steam] {name} was not accepted (is it on the Partner site?)"),
            }
        }
        if changed && stats.store_stats().is_err() {
            eprintln!("[steam] the achievements could not be stored; the next start sends them again");
        }
    }

    /// A run ended and the profile holds it: the profile's totals, and the boards it may rank on.
    pub fn run_ended(&mut self, save: &Value, run: &RunState, now_ms: f64) {
        let Some(steam) = self.0.as_mut().filter(|_| is_recorded(run)) else { return };
        let stats = steam.client.user_stats();
        let mut changed = false;
        for (name, total) in stat_totals(save) {
            // A stat the Partner site does not define reads as an error; a total never goes down.
            if stats.get_stat_i32(name).is_ok_and(|held| total > held) {
                changed |= stats.set_stat_i32(name, total).is_ok();
            }
        }
        if changed && stats.store_stats().is_err() {
            eprintln!("[steam] the stats could not be stored");
        }
        let now_ms = steam.clock(now_ms);
        for entry in entries_of(run) {
            if let Board::Trial { key, .. } = &entry.board {
                if !trial_open(key, now_ms) || steam.trials_sent.contains(key) {
                    continue;
                }
                steam.trials_sent.push(key.clone());
            }
            let name = entry.board.api_name();
            steam.boards.entry(name.clone()).or_default().waiting.push(entry);
            steam.advance(&name);
        }
    }

    /// What friends see; sent only when it changes. `None` is the menus.
    pub fn presence(&mut self, run: Option<&RunState>) {
        let Some(steam) = self.0.as_mut() else { return };
        let next = Presence::of(run);
        if steam.presence.as_ref() != Some(&next) {
            let friends = steam.client.friends();
            for (key, value) in next.pairs() {
                friends.set_rich_presence(key, value);
            }
            steam.presence = Some(next);
        }
    }

    /// Hears Steam's news; called every frame. True when the overlay has just opened over the game.
    pub fn pump(&mut self) -> bool {
        let Some(steam) = self.0.as_mut() else { return false };
        steam.client.run_callbacks();
        let mut opened = false;
        while let Ok(answer) = steam.answers.try_recv() {
            match answer {
                Answer::Overlay(active) => opened |= active,
                answer => steam.heard(answer),
            }
        }
        opened
    }

    /// The place a trial's upload took, once: its key and the rank, for the profile's record.
    pub fn take_rank(&mut self) -> Option<(String, u32)> {
        self.0.as_mut()?.ranks.pop_front()
    }

    /// A board's rows, for a screen to ask each frame it shows them: `None` until they arrive, for a trial that is not
    /// open, and without Steam. Rows are kept for a minute and then asked for again behind the ones shown.
    pub fn board(&mut self, board: &Board, now_ms: f64) -> Option<BoardView> {
        let steam = self.0.as_mut()?;
        if matches!(board, Board::Trial { key, .. } if !trial_open(key, steam.clock(now_ms))) {
            return None;
        }
        let name = board.api_name();
        let state = steam.boards.entry(name.clone()).or_default();
        let view = state.view.clone();
        if view.as_ref().map_or(true, |(at, _)| at.elapsed() > BOARD_FRESH) && !state.wanted {
            state.wanted = true;
            steam.advance(&name);
        }
        view.map(|(_, view)| view)
    }
}

impl Connected {
    /// Steam's clock decides which day may post; the machine's stands in when Steam has none.
    fn clock(&self, now_ms: f64) -> f64 {
        match self.client.utils().get_server_real_time() {
            0 => now_ms,
            seconds => f64::from(seconds) * 1000.0,
        }
    }

    /// Asks Steam for whatever the board needs next: its handle, then its uploads, then its rows.
    fn advance(&mut self, name: &str) {
        let Some(state) = self.boards.get_mut(name) else { return };
        let stats = self.client.user_stats();
        let Some(handle) = state.handle.clone() else {
            if state.finding || (state.waiting.is_empty() && !state.wanted) {
                return;
            }
            state.finding = true;
            // Only an upload creates a trial's board: a day nobody has posted to reads as empty.
            let create = state.waiting.iter().any(|entry| matches!(entry.board, Board::Trial { .. }));
            let (post, asked) = (self.post.clone(), name.to_string());
            let found = move |found: Result<Option<Leaderboard>, _>| {
                let _ = post.send(Answer::Found(asked, create, found.ok().flatten()));
            };
            if create {
                stats.find_or_create_leaderboard(name, LeaderboardSortMethod::Descending, LeaderboardDisplayType::Numeric, found);
            } else {
                stats.find_leaderboard(name, found);
            }
            return;
        };
        for entry in std::mem::take(&mut state.waiting) {
            let trial = match entry.board {
                Board::Trial { key, .. } => Some(key),
                _ => None,
            };
            let (post, asked) = (self.post.clone(), name.to_string());
            // KeepBest: a worse run changes nothing.
            stats.upload_leaderboard_score(&handle, UploadScoreMethod::KeepBest, entry.score, &[entry.detail], move |sent| {
                let rank = sent.ok().flatten().map(|sent| sent.global_rank_new.max(0) as u32);
                let _ = post.send(Answer::Uploaded(asked, trial, rank));
            });
        }
        if state.wanted && !state.downloading {
            state.downloading = true;
            state.lists = Default::default();
            // The friends' range is ignored by Steam; "around the player" with nobody either side is the player's row.
            let lists = [(LeaderboardDataRequest::Global, 1, BOARD_ROWS), (LeaderboardDataRequest::Friends, 0, 0), (LeaderboardDataRequest::GlobalAroundUser, 0, 0)];
            for (at, (list, from, to)) in lists.into_iter().enumerate() {
                let (post, asked) = (self.post.clone(), name.to_string());
                stats.download_leaderboard_entries(&handle, list, from, to, 0, move |rows| {
                    let _ = post.send(Answer::Rows(asked, at, rows.unwrap_or_default()));
                });
            }
        }
    }

    fn heard(&mut self, answer: Answer) {
        let name = match answer {
            Answer::Overlay(_) => return,
            Answer::Found(name, created, handle) => {
                let Some(state) = self.boards.get_mut(&name) else { return };
                state.finding = false;
                // A trial's score that arrived behind a plain look-up still creates its board: asked again below.
                let may_create = !created && state.waiting.iter().any(|entry| matches!(entry.board, Board::Trial { .. }));
                if handle.is_none() && !may_create {
                    // Not on the Partner site, or Steam is offline: skipped, and shown empty for a while.
                    if !state.waiting.is_empty() {
                        eprintln!("[steam] no board {name}; the score was not sent");
                        state.waiting.clear();
                    }
                    if std::mem::take(&mut state.wanted) {
                        state.view = Some((Instant::now(), BoardView::default()));
                    }
                    return;
                }
                state.handle = handle;
                name
            }
            Answer::Uploaded(name, trial, rank) => {
                let Some(state) = self.boards.get_mut(&name) else { return };
                state.view = None;
                state.outdated = state.downloading;
                match (rank, trial) {
                    (None, _) => eprintln!("[steam] the score for {name} was not taken"),
                    (Some(rank), Some(key)) if rank > 0 => self.ranks.push_back((key, rank)),
                    _ => {}
                }
                return;
            }
            Answer::Rows(name, at, rows) => {
                let Some(state) = self.boards.get_mut(&name) else { return };
                state.lists[at] = Some(rows);
                if state.lists.iter().any(Option::is_none) {
                    return;
                }
                state.downloading = false;
                if !std::mem::take(&mut state.outdated) {
                    state.wanted = false;
                    let [world, friends, own] = std::mem::take(&mut state.lists).map(Option::unwrap_or_default);
                    let count = state.handle.as_ref().map_or(0, |handle| self.client.user_stats().get_leaderboard_entry_count(handle));
                    state.view = Some((Instant::now(), view(&self.client, world, friends, own, count)));
                    return;
                }
                name
            }
        };
        self.advance(&name);
    }
}

fn view(client: &Client, world: Vec<LeaderboardEntry>, mut friends: Vec<LeaderboardEntry>, own: Vec<LeaderboardEntry>, count: i32) -> BoardView {
    let (me, people) = (client.user().steam_id(), client.friends());
    let name = |id: SteamId| if id == me { people.name() } else { people.get_friend(id).name() };
    let row = |entry: &LeaderboardEntry| Row {
        rank: entry.global_rank.max(0) as u32,
        name: name(entry.user).chars().take(64).collect(),
        score: entry.score.max(0),
        is_player: entry.user == me,
    };
    // Among friends the player is always shown: in the last row when their place is below the cut.
    if let Some(at) = friends.iter().position(|entry| entry.user == me).filter(|at| *at >= BOARD_ROWS) {
        friends.swap(BOARD_ROWS - 1, at);
    }
    friends.truncate(BOARD_ROWS);
    let player = own.iter().chain(&world).find(|entry| entry.user == me).map(row);
    BoardView {
        entries: (count.max(0) as u32).max(world.len() as u32).max(player.as_ref().map_or(0, |row| row.rank)),
        world: world.iter().take(BOARD_ROWS).map(row).collect(),
        friends: friends.iter().map(row).collect(),
        player,
    }
}
