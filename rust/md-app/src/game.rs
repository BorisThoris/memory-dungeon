//! The play scene over md-core: the run, the timers the host owns (memorize, resolve), taps turned into md-core
//! actions, and the flat card list the renderer draws. Every change to the run goes through `md_core::apply`.
//! The run is read only after an action (`sync`), never per frame: it is JSON-heavy.

use md_core::{miss_bank, Action, CreateRunOptions, Refusal, RunState};
use md_render::atlas;
use md_render::layout::{layout_board, CardPlace, Rect};
use md_render::{hud, srgb, CardInstance, UiInstance};

/// How long a floor's clear banner shows before a tap can descend (ms).
const CLEAR_HOLD_MS: f64 = 600.0;
/// Card turn speed: a full turn in this many ms.
const FLIP_MS: f32 = 220.0;

#[derive(Clone, Debug)]
pub struct CardView {
    pub id: String,
    pub pair_key: String,
    pub state: String,
    label: [u32; 2],
    panel_cell: u32,
    /// Shown turn, 0 = face down .. 1 = face up, animated towards the run's.
    pub flip: f32,
    pub place: CardPlace,
    /// A short rim after a match (green) or a miss (red), counting down in ms.
    flash_ms: f32,
    flash: [u8; 4],
}

impl CardView {
    pub fn face_up_in(&self, status: &str) -> bool {
        status == "memorize" || self.state != "hidden"
    }
}

/// What the HUD shows, read from the run after each action.
#[derive(Clone, Debug, Default)]
pub struct HudInfo {
    pub floor: u32,
    pub matched: u32,
    pub pairs: u32,
    pub misses: u32,
    pub miss_cap: u32,
    pub score: f64,
}

pub struct Game {
    pub run: RunState,
    pub cards: Vec<CardView>,
    strip: Vec<u32>,
    /// The memorize and resolve countdowns, started from the run's timers.
    memorize_ms: f64,
    resolve_ms: f64,
    clear_ms: f64,
    pub hud: HudInfo,
    /// The last action md-core refused, shown until the next one plays.
    pub refusal: Option<String>,
    pub misses_total: u32,
    /// Misses the bank paid for (a miss can be free, e.g. while the floor's grace holds).
    pub misses_charged: u32,
    pub matches_total: u32,
    pub floors_cleared: u32,
    frame: Rect,
    pub seed: f64,
}

pub fn new_run(seed: f64) -> Result<RunState, String> {
    md_core::create_run(&CreateRunOptions { run_seed: seed, game_mode: Some("endless".into()), ..Default::default() })
        .map_err(|Refusal::Unsupported(f)| f)
}

/// A board of `pairs` pairs dealt by md-core's own `createTiles` on the run's first floor, for the frame-time bench.
pub fn with_bench_board(mut run: RunState, pairs: usize) -> RunState {
    use md_core::board_tile_generation_rules::create_tiles;
    let tiles = create_tiles(1.0, pairs as f64, run.run_seed, run.run_rules_version, false);
    if let Some(board) = run.board.as_mut() {
        let columns = (tiles.len() as f64).sqrt().ceil();
        board.rest.insert("columns".into(), columns.into());
        board.rest.insert("rows".into(), (tiles.len() as f64 / columns).ceil().into());
        board.rest.insert("pairCount".into(), (pairs as f64).into());
        board.tiles = tiles;
        board.matched_pairs = 0.0;
    }
    run
}

fn misses_in_bank(run: &RunState) -> u32 {
    miss_bank::read_miss_bank(run).map(|g| miss_bank::sum_misses(&g) as u32).unwrap_or(0)
}

impl Game {
    pub fn new(run: RunState) -> Self {
        let seed = run.run_seed;
        let mut game = Game {
            run,
            cards: Vec::new(),
            strip: atlas::weighted_panel_strip(),
            memorize_ms: 0.0,
            resolve_ms: 0.0,
            clear_ms: 0.0,
            hud: HudInfo::default(),
            refusal: None,
            misses_total: 0,
            misses_charged: 0,
            matches_total: 0,
            floors_cleared: 0,
            frame: Rect::default(),
            seed,
        };
        game.sync();
        game
    }

    pub fn status(&self) -> &str {
        &self.run.status
    }

    /// Plays one action through md-core. A refusal leaves the run as it was and is shown.
    pub fn apply(&mut self, action: Action) -> bool {
        let bank_before = misses_in_bank(&self.run);
        let matched_before = self.run.board.as_ref().map_or(0.0, |b| b.matched_pairs);
        let level_before = self.hud.floor;
        let flipped: Vec<String> = self.run.board.as_ref().map(|b| b.flipped_tile_ids.clone()).unwrap_or_default();
        match md_core::apply(&self.run, &action) {
            Ok(next) => {
                self.run = next;
                self.refusal = None;
            }
            Err(Refusal::Unsupported(feature)) => {
                eprintln!("md-core refused {action:?}: {feature}");
                self.refusal = Some(feature);
                return false;
            }
        }
        self.sync();
        if self.hud.floor != level_before {
            self.floors_cleared += 1;
            self.relayout();
        }
        if matches!(action, Action::Resolve) && flipped.len() == 2 {
            let matched_after = self.run.board.as_ref().map_or(0.0, |b| b.matched_pairs);
            let color = if matched_after > matched_before {
                self.matches_total += 1;
                srgb(120, 230, 140, 255)
            } else {
                self.misses_total += 1;
                self.misses_charged += bank_before.saturating_sub(misses_in_bank(&self.run));
                srgb(235, 80, 70, 255)
            };
            for card in self.cards.iter_mut().filter(|c| flipped.contains(&c.id)) {
                card.flash_ms = 700.0;
                card.flash = color;
            }
        }
        true
    }

    /// Re-reads the run: card states, the HUD and the host timers. Animated values are kept by card id.
    fn sync(&mut self) {
        let Some(board) = self.run.board.as_ref() else {
            self.cards.clear();
            return;
        };
        let same_board = self.cards.len() == board.tiles.len() && self.cards.iter().zip(&board.tiles).all(|(c, t)| c.id == t.id);
        if same_board {
            for (card, tile) in self.cards.iter_mut().zip(&board.tiles) {
                card.state = tile.state.clone();
            }
        } else {
            self.cards = board
                .tiles
                .iter()
                .map(|t| {
                    let symbol = t.rest.get("symbol").and_then(|v| v.as_str()).unwrap_or("?");
                    CardView {
                        id: t.id.clone(),
                        pair_key: t.pair_key.clone(),
                        state: t.state.clone(),
                        label: CardInstance::pack_label(symbol),
                        panel_cell: atlas::panel_cell_for(symbol, &t.pair_key, &self.strip),
                        flip: 0.0,
                        place: CardPlace::default(),
                        flash_ms: 0.0,
                        flash: [0; 4],
                    }
                })
                .collect();
        }
        let real_pairs = {
            let mut keys: Vec<&str> = board.tiles.iter().map(|t| t.pair_key.as_str()).filter(|k| *k != md_core::common::WILD_PAIR_KEY).collect();
            keys.sort_unstable();
            keys.dedup();
            keys.len() as u32
        };
        self.hud = HudInfo {
            floor: board.level as u32,
            matched: board.matched_pairs as u32,
            pairs: real_pairs,
            misses: misses_in_bank(&self.run),
            miss_cap: miss_bank::miss_bank_cap_plain(&self.run) as u32,
            score: self.run.stats.get("totalScore").and_then(|v| v.as_f64()).unwrap_or(0.0),
        };
        self.memorize_ms = self.run.timer_state.memorize_remaining_ms.unwrap_or(0.0);
        self.resolve_ms = self.run.timer_state.resolve_remaining_ms.unwrap_or(0.0);
        if self.run.status == "levelComplete" {
            self.clear_ms = CLEAR_HOLD_MS;
        }
        if !same_board {
            self.relayout();
        }
    }

    pub fn set_frame(&mut self, frame: Rect) {
        if frame != self.frame {
            self.frame = frame;
            self.relayout();
        }
    }

    fn relayout(&mut self) {
        let ids: Vec<&str> = self.cards.iter().map(|c| c.id.as_str()).collect();
        let (_, places) = layout_board(&ids, self.frame);
        for (card, place) in self.cards.iter_mut().zip(places) {
            card.place = place;
        }
    }

    /// Advances the host timers and the card animations by `dt` ms; a timer that runs out plays its action.
    /// `timers` is false while the test player holds the board still for a screenshot.
    pub fn update(&mut self, dt: f64, timers: bool) {
        match if timers { self.run.status.as_str() } else { "" } {
            "memorize" => {
                self.memorize_ms -= dt;
                if self.memorize_ms <= 0.0 {
                    self.apply(Action::Study);
                }
            }
            "resolving" => {
                self.resolve_ms -= dt;
                if self.resolve_ms <= 0.0 {
                    self.apply(Action::Resolve);
                }
            }
            "levelComplete" => self.clear_ms -= dt,
            _ => {}
        }
        let status = self.run.status.clone();
        let step = dt as f32 / FLIP_MS;
        for card in &mut self.cards {
            let target = if card.face_up_in(&status) { 1.0 } else { 0.0 };
            card.flip = if card.flip < target { (card.flip + step).min(target) } else { (card.flip - step).max(target) };
            card.flash_ms = (card.flash_ms - dt as f32).max(0.0);
        }
    }

    /// True while any card is still turning or flashing.
    pub fn animating(&self) -> bool {
        let status = &self.run.status;
        self.cards.iter().any(|c| c.flash_ms > 0.0 || (c.flip - if c.face_up_in(status) { 1.0 } else { 0.0 }).abs() > 1e-3)
    }

    /// The card under a point, if any.
    pub fn card_at(&self, x: f32, y: f32) -> Option<usize> {
        self.cards.iter().rposition(|c| c.place.rect().contains(x, y))
    }

    /// A tap or click at (x, y), as the game reads it in the current phase.
    pub fn tap(&mut self, x: f32, y: f32) {
        match self.run.status.as_str() {
            // A tap ends the study early, as the Study button does.
            "memorize" => {
                self.apply(Action::Study);
            }
            "playing" => {
                if let Some(i) = self.card_at(x, y) {
                    if self.cards[i].state == "hidden" {
                        let id = self.cards[i].id.clone();
                        self.apply(Action::Flip { tile_id: id });
                    }
                }
            }
            "levelComplete" if self.clear_ms <= 0.0 => {
                self.apply(Action::Descend);
            }
            "gameOver" => {
                if let Ok(run) = new_run(self.seed + 1.0) {
                    self.seed += 1.0;
                    self.run = run;
                    self.cards.clear();
                    self.sync();
                }
            }
            _ => {}
        }
    }

    pub fn memorize_left_ms(&self) -> f64 {
        self.memorize_ms.max(0.0)
    }

    pub fn card_instances(&self, out: &mut Vec<CardInstance>) {
        out.clear();
        let dim = srgb(150, 150, 150, 255);
        // Sticky fingers: the card the rules will not let a turn open with shows an amber rim.
        let sticky = self.run.sticky_block_index.filter(|_| self.run.status == "playing" && self.run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.is_empty()));
        for (index, c) in self.cards.iter().enumerate() {
            let matched = c.state == "matched";
            let glow = if c.flash_ms > 0.0 {
                [c.flash[0], c.flash[1], c.flash[2], (255.0 * (c.flash_ms / 700.0).min(1.0)) as u8]
            } else if sticky == Some(index as f64) && c.state == "hidden" {
                srgb(240, 170, 60, 200)
            } else {
                [0; 4]
            };
            out.push(CardInstance {
                center: [c.place.cx, c.place.cy],
                size: [c.place.w, c.place.h],
                flip: c.flip,
                tilt: c.place.tilt,
                back_cell: atlas::CELL_BACK,
                panel_cell: c.panel_cell,
                label: c.label,
                tint: if matched && c.flash_ms <= 0.0 { dim } else { [255; 4] },
                glow,
            });
        }
    }

    /// The HUD: the run bar (floor, pairs, miss bank as pips, score) and the phase banner.
    pub fn hud_quads(&self, out: &mut Vec<UiInstance>, w: f32, h: f32, bar_h: f32) {
        out.clear();
        let px = ((bar_h * 0.42 / 8.0).floor() * 8.0).max(8.0);
        let ink = srgb(236, 224, 196, 255);
        let gold = srgb(240, 196, 110, 255);
        hud::rect(out, 0.0, 0.0, w, bar_h, srgb(14, 12, 20, 235));
        hud::rect(out, 0.0, bar_h - 2.0, w, 2.0, srgb(120, 92, 48, 255));
        let y = (bar_h - px) / 2.0;
        let pad = px;
        let floor = format!("FLOOR {}", self.hud.floor);
        hud::text(out, pad, y, px, gold, &floor);
        let pairs = format!("PAIRS {}/{}", self.hud.matched, self.hud.pairs);
        let x = pad + hud::text_width(&floor, px) + 2.0 * px;
        hud::text(out, x, y, px, ink, &pairs);
        // The miss bank: a filled pip per miss held, an empty one up to the cap.
        let label = "MISSES";
        let x = x + hud::text_width(&pairs, px) + 2.0 * px;
        hud::text(out, x, y, px, ink, label);
        let pip = px * 0.8;
        let mut px_x = x + hud::text_width(label, px) + px * 0.6;
        for i in 0..self.hud.miss_cap.max(self.hud.misses) {
            let held = i < self.hud.misses;
            let c = if held { srgb(230, 70, 70, 255) } else { srgb(70, 56, 60, 255) };
            hud::rect(out, px_x, y + (px - pip) / 2.0, pip, pip, c);
            px_x += pip * 1.4;
        }
        let score = format!("SCORE {}", self.hud.score as i64);
        hud::text(out, w - pad - hud::text_width(&score, px), y, px, ink, &score);

        let banner = match self.run.status.as_str() {
            "memorize" => Some(format!("MEMORIZE  {:.1}s   TAP TO START", self.memorize_left_ms() / 1000.0)),
            "levelComplete" => Some(format!("FLOOR {} CLEAR   TAP TO DESCEND", self.hud.floor)),
            "gameOver" => Some("THE RUN IS OVER   TAP FOR A NEW RUN".to_string()),
            _ => None,
        };
        let banner = match &self.refusal {
            Some(f) => Some(format!("NOT PORTED YET: {f}")),
            None => banner,
        };
        if let Some(text) = banner {
            let bpx = px.max(16.0);
            let bh = bpx * 2.2;
            let by = h - bh - bpx * 0.6;
            let bw = (hud::text_width(&text, bpx) + 2.0 * bpx).min(w);
            hud::rect(out, (w - bw) / 2.0, by, bw, bh, srgb(14, 12, 20, 225));
            hud::rect(out, (w - bw) / 2.0, by, bw, 2.0, srgb(120, 92, 48, 255));
            hud::text_centered(out, w / 2.0, by + (bh - bpx) / 2.0, bpx, gold, &text);
        }
    }
}
