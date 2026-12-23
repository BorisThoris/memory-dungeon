//! The painted room behind the board: reads the run for what the room shows, keeps its clock and its gold, loads its
//! art on the loading screen, and draws it before the board. The room itself is `md_render::rooms`.
//!
//! `--room=ember:0,storm+warden:4` shows rooms by themselves, for screenshots: a realm (`+` an act boss whose room it
//! is: `keeper`, `cartographer`, `warden`) and the combo depth, `log2(1 + links / 6)`. With it:
//! - `--room-at=5000,9000` holds each room at those moments (ms) instead of playing it;
//! - `--room-gold=40@900` pays 40 coins that long before each moment (`40` alone: found lying there);
//! - `--room-tier=full|lean|still` picks the tier the window's width would otherwise pick;
//! - `--room-board` keeps the board and the run bar over it, `--room-hold=5000` is how long each is shown (ms; a screen
//!   grab that takes longer photographs the next room).
//!
//! `--room=none` turns the rooms off (their art is not loaded).

use crate::game::Game;
use crate::platform::{self, log, now_ms, Pending};
use md_core::combo_heat_rules::{combo_heat_stage, HEAT_ORDER};
use md_render::rooms::clock::{combo_depth, combo_heat, combo_surge, js_round};
use md_render::rooms::draw::Draw;
use md_render::rooms::gold::Shower;
use md_render::rooms::gpu::{PlateView, RoomRenderer};
use md_render::rooms::pack::Pack;
use md_render::rooms::*;
use md_render::{CardInstance, UiInstance};

/// How often the room is painted; the board over it keeps its own rate (`SCENE_FPS_FULL`, `SCENE_FPS_LEAN`).
const FPS_FULL: f64 = 30.0;
const FPS_LEAN: f64 = 24.0;
/// A window narrower than this is a phone (`SCENE_LEAN_MAX_WIDTH`), in points: a phone has two or three pixels to one.
const LEAN_BELOW: f32 = 900.0;

#[derive(Clone, Debug, Default)]
pub struct RoomOptions {
    show: Option<String>,
    at: Vec<f64>,
    gold: Option<String>,
    tier: Option<Tier>,
    board: bool,
    hold_ms: Option<f64>,
    pack: Option<String>,
}

impl RoomOptions {
    /// Takes one launch option; false if it is not one of the room's.
    pub fn set(&mut self, key: &str, value: &str) -> bool {
        match key {
            "room" => self.show = Some(value.into()),
            "room-at" => self.at = value.split(',').filter_map(|v| v.parse().ok()).collect(),
            "room-gold" => self.gold = Some(value.into()),
            "room-tier" => {
                self.tier = match value {
                    "full" => Some(Tier::Full),
                    "lean" => Some(Tier::Lean),
                    "still" => Some(Tier::Still),
                    _ => return false,
                }
            }
            "room-board" => self.board = true,
            "room-hold" => self.hold_ms = value.parse().ok(),
            "room-pack" => self.pack = Some(value.into()),
            _ => return false,
        }
        true
    }
}

/// One room of the screenshot viewer.
#[derive(Clone, Debug)]
struct Shown {
    room: RoomId,
    weather: Realm,
    depth: f64,
}

fn parse_shown(list: &str) -> Result<Vec<Shown>, String> {
    list.split(',')
        .map(|item| {
            let wrong = || format!("--room={item}: want <realm>[+<boss>]:<depth>, for example ember:0 or storm+warden:4");
            let (place, depth) = item.split_once(':').ok_or_else(wrong)?;
            let (realm, boss) = place.split_once('+').map_or((place, None), |(r, b)| (r, Some(b)));
            let Some(RoomId::Realm(weather)) = RoomId::from_name(realm) else { return Err(wrong()) };
            let room = match boss {
                None => RoomId::Realm(weather),
                Some(b) => RoomId::from_name(b).filter(|r| r.is_boss()).ok_or_else(wrong)?,
            };
            Ok(Shown { room, weather, depth: depth.parse().map_err(|_| wrong())? })
        })
        .collect()
}

/// The rooms shown one after another, each at every moment asked for.
struct Viewer {
    rooms: Vec<Shown>,
    at: Vec<f64>,
    gold: Option<(f64, Option<f64>)>,
    board: bool,
    hold_ms: f64,
    /// Which one is up and since when.
    step: usize,
    since: f64,
    shot: bool,
}

#[derive(Default)]
enum Loading {
    #[default]
    Off,
    Pack(Pending<Vec<u8>>),
    Rooms(Pack, Vec<RoomId>),
    Ready,
}

#[derive(Default)]
pub struct RoomHost {
    options: RoomOptions,
    renderer: Option<RoomRenderer>,
    loading: Loading,
    failed: Option<String>,
    viewer: Option<Viewer>,
    frame: RoomFrame,
    clock: SceneClock,
    pile: GoldPile,
    look: (f64, f64),
    alive_ms: f64,
    painted_at: f64,
    draws: Vec<Draw>,
    view: Option<PlateView>,
    repaint: bool,
    /// The combo and its last frost stage, to see a stage or an ascension reached.
    combo: f64,
    freeze: Option<String>,
}

/// Which suit of specks the realm's heat sends up through its room (`sceneMood.ts`), and how thickly.
fn drift_of(realm: Realm, combo: f64) -> Option<(DriftTone, f64)> {
    let tone = match realm {
        Realm::Ember => DriftTone::Ember,
        Realm::Grove => DriftTone::Spore,
        Realm::Tide => DriftTone::Bubble,
        _ => return None,
    };
    Some((tone, 0.45 + 0.55 * combo_heat(combo)))
}

impl RoomHost {
    pub fn new(options: RoomOptions) -> Self {
        RoomHost { options, ..Default::default() }
    }

    /// The loading screen's first step: every pipeline built and run once, and the art asked for.
    pub fn begin(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, format: wgpu::TextureFormat) {
        let show = self.options.show.clone();
        if show.as_deref() == Some("none") {
            return;
        }
        if let Some(list) = show {
            match parse_shown(&list) {
                Ok(rooms) => {
                    let gold = self.options.gold.as_ref().and_then(|g| {
                        let (coins, ago) = g.split_once('@').map_or((g.as_str(), None), |(c, a)| (c, a.parse().ok()));
                        Some((coins.parse().ok()?, ago))
                    });
                    let (at, board, hold_ms) = (self.options.at.clone(), self.options.board, self.options.hold_ms.unwrap_or(5000.0));
                    self.viewer = Some(Viewer { rooms, at, gold, board, hold_ms, step: 0, since: f64::NAN, shot: false });
                }
                Err(e) => self.failed = Some(e),
            }
        }
        let t = now_ms();
        let mut renderer = RoomRenderer::new(device, queue, format);
        renderer.warm_up(device, queue);
        log(&format!("LOADING room pipelines built and warmed in {:.1} ms", now_ms() - t));
        self.renderer = Some(renderer);
        let pack = self.options.pack.clone().unwrap_or_else(platform::default_rooms);
        self.loading = Loading::Pack(platform::load_bytes(&pack));
    }

    /// True once every room is on the GPU, or none is wanted. A run waits for it: nothing loads in play.
    pub fn ready(&self) -> bool {
        self.renderer.is_none() || matches!(self.loading, Loading::Ready)
    }

    /// How much of the art is in, 0 to 1.
    pub fn progress(&self) -> f32 {
        match &self.loading {
            Loading::Rooms(_, left) => 1.0 - left.len() as f32 / RoomId::ALL.len() as f32,
            Loading::Ready => 1.0,
            _ => 0.0,
        }
    }

    /// Loads for about `budget` ms: behind the menu a picture or two a frame, on the loading screen as much as it can.
    pub fn load_for(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, screen: (u32, u32), budget: f64) -> Result<(), String> {
        let from = now_ms();
        while !self.ready() {
            let waiting = matches!(self.loading, Loading::Pack(_));
            self.load(device, queue, screen)?;
            if now_ms() - from >= budget || (waiting && matches!(self.loading, Loading::Pack(_))) {
                break;
            }
        }
        Ok(())
    }

    /// One step of loading the art: a picture decoded, or a room laid out and uploaded. True once all of it is on the GPU.
    pub fn load(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, screen: (u32, u32)) -> Result<bool, String> {
        if let Some(e) = self.failed.take() {
            return Err(e);
        }
        let Some(renderer) = self.renderer.as_mut() else { return Ok(true) };
        self.loading = match std::mem::take(&mut self.loading) {
            Loading::Pack(slot) => {
                let ready = slot.borrow_mut().take();
                match ready {
                    None => Loading::Pack(slot),
                    Some(bytes) => {
                        let pack = Pack::read(bytes.map_err(|e| format!("rooms: {e} (bake them: rust/md-app/web/build.sh)"))?)?;
                        renderer.set_shared(device, queue, &pack.shared()?);
                        let mut rooms = RoomId::ALL.to_vec();
                        if let Some(viewer) = &self.viewer {
                            rooms.retain(|r| viewer.rooms.iter().any(|s| s.room == *r));
                        }
                        Loading::Rooms(pack, rooms)
                    }
                }
            }
            Loading::Rooms(pack, mut rooms) => match rooms.last().copied() {
                Some(room) if pack.decode_one(room)? => Loading::Rooms(pack, rooms),
                Some(room) => {
                    rooms.pop();
                    let t = now_ms();
                    let art = pack.room(room, device.limits().max_texture_dimension_2d)?;
                    let bytes: usize = art.base.iter().chain([&art.sheet]).map(|i| i.rgba.len()).sum();
                    let decoded = now_ms();
                    renderer.set_room(device, queue, art);
                    log(&format!("LOADING room {}: laid out in {:.0} ms, uploaded in {:.0} ms, {:.1} MB on the GPU", room.name(), decoded - t, now_ms() - decoded, bytes as f64 / 1e6));
                    Loading::Rooms(pack, rooms)
                }
                None => {
                    renderer.prepare(device, screen);
                    log(&format!("LOADING rooms ready at {:.0} ms", now_ms()));
                    Loading::Ready
                }
            },
            other => other,
        };
        Ok(matches!(self.loading, Loading::Ready))
    }

    /// True when it shows rooms for pictures (`--room=...`) instead of the run's own.
    pub fn is_viewer(&self) -> bool {
        self.viewer.is_some()
    }

    /// How much the room moves: Reduce Motion holds it still, a phone moves half.
    fn tier(&self, points_wide: f32, reduce_motion: bool) -> Tier {
        self.options.tier.unwrap_or(if reduce_motion { Tier::Still } else if points_wide < LEAN_BELOW { Tier::Lean } else { Tier::Full })
    }

    /// Works out this frame's room. In the screenshot viewer it also clears the cards and the HUD away.
    #[allow(clippy::too_many_arguments)]
    pub fn update(&mut self, now: f64, dt: f64, (w, h): (f32, f32), pixels_per_point: f32, cursor: (f32, f32), game: Option<&Game>, cards: &mut Vec<CardInstance>, ui: &mut Vec<UiInstance>) {
        let (Loading::Ready, Some(game)) = (&self.loading, game) else {
            // No run, no room: the menu has its own picture.
            self.view = None;
            return;
        };
        let tier = self.tier(w / pixels_per_point, game.reduce_motion);
        let size = (w as u32, h as u32);
        if self.viewer.is_some() {
            self.show(now, size, tier);
            if !self.viewer.as_ref().unwrap().board {
                cards.clear();
                ui.clear();
            }
            return;
        }
        if tier == Tier::Full {
            // The room turns with the hand rather than snapping to it (`useSceneLook`). No pointer yet: straight on.
            let to = |at: f32, of: f32| ((at / of) as f64 * 2.0 - 1.0).clamp(-1.0, 1.0);
            let target = if cursor == (0.0, 0.0) { (0.0, 0.0) } else { (to(cursor.0, w), to(cursor.1, h)) };
            let k = 1.0 - 0.92f64.powf(dt / (1000.0 / 60.0));
            self.look = (self.look.0 + (target.0 - self.look.0) * k, self.look.1 + (target.1 - self.look.1) * k);
            self.alive_ms += dt;
        } else {
            self.look = (0.0, 0.0);
        }
        // A phone's room holds its frame; only its contents move.
        self.view = Some(PlateView::new(size, self.look, (tier == Tier::Full).then_some(self.alive_ms)));
        let fps = if tier == Tier::Full { FPS_FULL } else { FPS_LEAN };
        self.repaint = now - self.painted_at >= 1000.0 / fps - 2.0;
        if self.repaint {
            self.painted_at = now;
            let input = self.read(game, tier);
            self.draws = self.frame.compose(&input, self.clock.frame(now, tier == Tier::Still));
        }
    }

    /// What the run says about its room (`deriveSceneMood`).
    fn read(&mut self, game: &Game, tier: Tier) -> RoomInput {
        let run = &game.run;
        let realm = md_core::realm_rules::run_realm_id(run).and_then(|id| match RoomId::from_name(&id) {
            Some(RoomId::Realm(r)) => Some(r),
            _ => None,
        });
        let boss = match run.board.as_ref().and_then(|b| b.str("floorArchetypeId")) {
            Some("keeper_hall") => Some((RoomId::Keeper, "keeperSwapsThisFloor")),
            Some("cartographer_hall") => Some((RoomId::Cartographer, "cartographerTurnsThisFloor")),
            Some("warden_hall") => Some((RoomId::Warden, "wardenRedealsThisFloor")),
            _ => None,
        };
        let combo = md_core::state::nni_value(run.stats.get("currentStreak"));
        let surge = combo_surge(combo);
        let floor = game.hud.floor;
        self.pile.enter(&format!("{}:{}", run.run_seed, realm.map_or("dungeon", |r| RoomId::Realm(r).name())));
        let pocketed = if run.has_relic("deep_pockets") { 1.6 } else { 1.0 };
        let earned = run.last_level_result.as_ref().and_then(|r| r.get("goldEarned")).and_then(|g| g.as_f64()).unwrap_or(0.0);
        if run.status == "levelComplete" && earned > 0.0 {
            self.pile.pay(&format!("clear:{floor}"), js_round(earned * 3.0 * pocketed));
        } else if combo > self.combo && surge > combo_surge(self.combo) {
            // Every ascension past the first rains gold of its own.
            self.pile.pay(&format!("ascend:{floor}:{combo}"), js_round((18.0 + surge * 12.0) * pocketed));
        }
        let stage = |combo| HEAT_ORDER.iter().position(|s| *s == combo_heat_stage(combo)).unwrap_or(0);
        if realm == Some(Realm::Frost) && stage(combo) > stage(self.combo) && stage(combo) >= 2 {
            self.freeze = Some(format!("freeze:{floor}:{combo}"));
        }
        self.combo = combo;
        RoomInput {
            room: boss.map(|(room, _)| room).or(realm.map(RoomId::Realm)),
            weather: realm,
            depth: combo_depth(combo),
            surge,
            tier,
            run_seed: run.run_seed,
            drift: realm.and_then(|r| drift_of(r, combo)),
            miss: (game.misses_total > 0).then(|| format!("miss:{}", game.misses_total)),
            freeze: self.freeze.clone(),
            boss_event: boss.map(|(room, count)| (room, run.nni(count))).filter(|(_, n)| *n > 0.0).map(|(room, n)| format!("{}:{floor}:{n}", room.name())),
            peril: game.hud.misses == Some(0) && matches!(run.status.as_str(), "playing" | "resolving"),
            gold: self.pile.showers.clone(),
            ..Default::default()
        }
    }

    /// The screenshot viewer's frame: the room that is up, held at its moment or playing from its start.
    fn show(&mut self, now: f64, size: (u32, u32), tier: Tier) {
        let viewer = self.viewer.as_mut().unwrap();
        let moments = viewer.at.len().max(1);
        let total = viewer.rooms.len() * moments;
        if viewer.since.is_nan() {
            viewer.since = now;
        } else if now - viewer.since > viewer.hold_ms && viewer.shot {
            viewer.step += 1;
            (viewer.since, viewer.shot) = (now, false);
            self.clock = SceneClock::default();
            if viewer.step == total {
                log(&format!("TOUR DONE rooms={total}"));
            }
        }
        if viewer.step >= total {
            // Long enough for the capture script to read the line above.
            if now - viewer.since > 1500.0 {
                platform::exit(0);
            }
            return;
        }
        let shown = &viewer.rooms[viewer.step / moments];
        let at = viewer.at.get(viewer.step % moments).copied();
        // The combo a depth stands for.
        let combo = (6.0 * (shown.depth.exp2() - 1.0)).round();
        let input = RoomInput {
            room: Some(shown.room),
            weather: Some(shown.weather),
            depth: shown.depth,
            surge: combo_surge(combo),
            tier,
            drift: drift_of(shown.weather, combo),
            gold: viewer.gold.iter().map(|(coins, _)| Shower { key: "shown".into(), coins: *coins, slot: 0 }).collect(),
            ..Default::default()
        };
        self.draws = match at {
            Some(t) => {
                let mut clock = FixedClock { t, still: tier == Tier::Still, ..Default::default() };
                clock.since.extend(viewer.gold.and_then(|(_, ago)| ago).map(|ago| ("gold-pile:0".to_string(), ago)));
                self.frame.compose(&input, &mut clock)
            }
            None => self.frame.compose(&input, self.clock.frame(now, tier == Tier::Still)),
        };
        self.view = Some(PlateView::new(size, (0.0, 0.0), None));
        self.repaint = true;
        // A held room is asked for as soon as it is up, a playing one near the end of its turn.
        let due = if at.is_some() { 250.0 } else { (viewer.hold_ms - 1200.0).max(250.0) };
        if !viewer.shot && now - viewer.since > due {
            viewer.shot = true;
            let boss = if shown.room.is_boss() { format!("+{}", shown.room.name()) } else { String::new() };
            let moment = at.map_or(String::new(), |t| format!("-t{t}"));
            log(&format!("SHOT room-{}{boss}-d{}{moment}", RoomId::Realm(shown.weather).name(), shown.depth));
        }
    }

    /// Draws the room over the whole screen, before the board. False when there is none, and the board must clear.
    pub fn draw(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, target: &wgpu::TextureView) -> bool {
        let (Some(renderer), Some(view), Loading::Ready) = (self.renderer.as_mut(), self.view, &self.loading) else { return false };
        if std::mem::take(&mut self.repaint) {
            renderer.paint(device, queue, encoder, &self.draws, &view);
        }
        renderer.present(encoder, target);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_room_list_reads_realms_bosses_and_depths() {
        let rooms = parse_shown("ember:0,storm+warden:4.5").unwrap();
        assert_eq!((rooms[0].room, rooms[0].depth), (RoomId::Realm(Realm::Ember), 0.0));
        assert_eq!((rooms[1].room, rooms[1].weather, rooms[1].depth), (RoomId::Warden, Realm::Storm, 4.5));
        for wrong in ["ember", "nowhere:1", "warden:1", "ember+frost:1", "ember:deep"] {
            assert!(parse_shown(wrong).is_err(), "{wrong}");
        }
    }

    #[test]
    fn a_phone_is_lean_however_dense_its_screen() {
        let host = RoomHost::new(RoomOptions::default());
        assert_eq!([390.0, 1170.0 / 3.0, 1280.0].map(|w| host.tier(w, false)), [Tier::Lean, Tier::Lean, Tier::Full]);
        assert_eq!(host.tier(1280.0, true), Tier::Still);
    }

    #[test]
    fn a_run_opens_in_its_realms_room() {
        let game = Game::new(crate::game::new_run(1.0).unwrap());
        let mut host = RoomHost::new(RoomOptions::default());
        let input = host.read(&game, Tier::Full);
        let realm = md_core::realm_rules::run_realm_id(&game.run);
        assert_eq!(input.room.map(|r| r.name().to_string()), realm);
        assert_eq!((input.depth, input.miss, input.gold.len()), (0.0, None, 0));
    }
}
