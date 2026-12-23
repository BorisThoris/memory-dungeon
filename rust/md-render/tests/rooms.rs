//! The painted rooms' rules (AGENTS.md 2 to 4), ported from the TypeScript tests beside `realmRoomLife.ts`,
//! `goldRain.ts`, `sceneAmbient.ts` and `gameplaySceneFrame.ts`. No GPU.

use md_render::rooms::ambient::{drift, Cell, Drift, CELL_SIZE};
use md_render::rooms::clock::*;
use md_render::rooms::draw::*;
use md_render::rooms::gold::*;
use md_render::rooms::life::*;
use md_render::rooms::weather::*;
use md_render::rooms::*;
use std::collections::HashSet;

fn input(room: RoomId, depth: f64, tier: Tier) -> RoomInput {
    let weather = if let RoomId::Realm(r) = room { r } else { Realm::Ember };
    RoomInput { room: Some(room), weather: Some(weather), depth, tier, ..Default::default() }
}

fn frame_at(input: &RoomInput, t: f64) -> Vec<Draw> {
    let mut clock = FixedClock { t, still: input.tier == Tier::Still, ..Default::default() };
    RoomFrame::default().compose(input, &mut clock)
}

fn alpha_of(draws: &[Draw], id: &str) -> f64 {
    draws.iter().find(|d| d.id() == id).map_or(0.0, Draw::alpha)
}

fn frames(from: usize, to: usize, step: usize, draw: impl Fn(&mut Vec<Draw>, f64)) -> Vec<Vec<Draw>> {
    (from..to)
        .step_by(step)
        .map(|t| {
            let mut out = Vec::new();
            draw(&mut out, t as f64);
            out
        })
        .collect()
}

fn storm_floor() -> FloorBand {
    RoomId::Realm(Realm::Storm).floor().0
}

/// The draws that carry each room's own life, by the start of their ids.
fn signature(room: RoomId) -> &'static str {
    match room {
        RoomId::Realm(Realm::Frost) => "frost-snow-",
        RoomId::Realm(Realm::Ember) => "ember-spark-",
        RoomId::Realm(Realm::Tide) => "tide-bubble-",
        RoomId::Realm(Realm::Storm) => "storm-rain-",
        RoomId::Realm(Realm::Grove) => "grove-spore-",
        RoomId::Keeper => "keeper-dust-",
        RoomId::Cartographer => "carto-motes-",
        RoomId::Warden => "warden-embers-",
    }
}

/// How much of a room's own life a frame holds; a stroke of rain counts each drop in it.
fn life(draws: &[Draw], room: RoomId) -> usize {
    draws
        .iter()
        .filter(|d| d.id().starts_with(signature(room)))
        .map(|d| if let Draw::Line(LineDraw { strokes: Strokes::Segments(s), .. }) = d { s.len() } else { 1 })
        .sum()
}

#[test]
fn every_room_is_alive_more_of_it_deeper_halved_on_a_phone_and_still_under_reduced_motion() {
    for room in RoomId::ALL {
        let at = |depth, tier| life(&frame_at(&input(room, depth, tier), 1000.0), room);
        let (cold, deep) = (at(0.0, Tier::Full), at(6.0, Tier::Full));
        assert!(cold > 0, "{room:?} has no life");
        assert!(deep > cold, "{room:?} has no more life deeper: {cold} to {deep}");
        // Half the specks. The rain counts only what is in the air at that instant, so it is within a few.
        let slack = if room == RoomId::Realm(Realm::Storm) { cold.div_ceil(10) } else { 0 };
        assert!(at(0.0, Tier::Lean).abs_diff(cold.div_ceil(2)) <= slack, "{room:?} on a phone");
        assert_eq!(at(6.0, Tier::Still), 0, "{room:?} under reduced motion");
    }
}

#[test]
fn a_still_room_is_the_lit_painting_and_the_same_at_every_moment() {
    for room in RoomId::ALL {
        let now = frame_at(&input(room, 3.0, Tier::Still), 1000.0);
        assert!(now.iter().all(|d| d.id().starts_with("realm") || d.id() == "peril"), "{room:?}");
        assert!(!now.iter().any(|d| d.id().starts_with("realm-warp")));
        assert_eq!(format!("{now:?}"), format!("{:?}", frame_at(&input(room, 3.0, Tier::Still), 77_000.0)));
    }
}

#[test]
fn a_realm_room_has_its_own_weather_and_none_while_it_does_not_show() {
    for realm in Realm::ALL {
        let mut out = Vec::new();
        realm_life(&mut out, realm, 5000.0, 1.0, false, 1.0);
        assert!(out.len() > 20, "{realm:?}: {}", out.len());
        // A mist where its floor or sky is.
        assert!(out.iter().any(|d| matches!(d, Draw::Fog(_))), "{realm:?}");
        out.clear();
        realm_life(&mut out, realm, 5000.0, 1.0, false, 0.0);
        assert!(out.is_empty());
    }
}

#[test]
fn everything_the_combo_drives_climbs_with_every_link_without_end() {
    // Out to thousands of links: the budgets never stand still or reach their ceiling, the pace has none.
    let mut last = (-1.0, -1.0, 0.0);
    for links in (0..4000).step_by(7) {
        let depth = combo_depth(links as f64);
        let now = (combo_soft_cap(depth, 1.5), combo_soft_cap(depth, 1.0), life_pace(depth));
        assert!(now.0 > last.0 && now.1 > last.1 && now.2 > last.2, "{links} links");
        assert!(now.0 < 1.5 && now.1 < 1.0);
        last = now;
    }
    for room in RoomId::ALL {
        let mut last = [0.0; 2];
        for depth in [0.0, 0.5, 1.0, 2.0, 3.0, 5.0, 8.0, 12.0] {
            let draws = frame_at(&input(room, depth, Tier::Still), 0.0);
            let family = room.glows()[0];
            let glow = alpha_of(&draws, &format!("realmGlow-{family}"));
            assert!(glow > last[0] && glow <= 1.0, "{room:?} at {depth}");
            last[0] = glow;
            // Past full, every light drives a brighter copy of itself.
            let over = draws.iter().find(|d| d.id() == format!("realmGlowOver-{family}")).and_then(Draw::as_image);
            if depth > 2.0 {
                let over = over.unwrap_or_else(|| panic!("{room:?} at {depth} has no overdrive"));
                assert!(over.brightness > last[1]);
                last[1] = over.brightness;
            }
        }
    }
}

#[test]
fn lightning_comes_down_onto_the_rods_and_the_horizon_and_lights_the_sky_and_the_ground() {
    let struck: Vec<_> = frames(0, 60_000, 40, |out, t| strikes(out, t, 0.0, 1.0)).into_iter().filter(|d| d.iter().any(|d| d.id() == "storm-bolt-0")).collect();
    assert!(struck.len() > 20);
    let mut ends = HashSet::new();
    for draws in &struck {
        let Some(Draw::Line(LineDraw { strokes: Strokes::Path(bolt), .. })) = draws.iter().find(|d| d.id() == "storm-bolt-0") else { panic!() };
        // From above the plate down to the platform's horizon at most.
        let end = bolt[bolt.len() - 1];
        assert!(bolt[0][1] < 0.0 && end[1] > 0.1 && end[1] < 0.5 && bolt.len() > 30);
        for id in ["storm-bolt-0-branch-0", "storm-bolt-0-sky", "storm-bolt-0-ground"] {
            assert!(draws.iter().any(|d| d.id() == id), "{id}");
        }
        ends.insert((end[0] * 1000.0).round() as i64);
    }
    // Different strikes are different bolts.
    assert!(ends.len() > 3);
}

#[test]
fn the_storm_strikes_more_often_and_on_more_channels_the_deeper_the_chain() {
    let strikes_at = |depth| frames(0, 60_000, 40, |out, t| strikes(out, t, depth, 1.0)).iter().filter(|d| d.iter().any(|d| d.id().starts_with("storm-bolt-"))).count();
    assert!(strikes_at(4.0) > strikes_at(0.0));
    assert_eq!(storm_channels(0.0), 1);
    assert!(storm_channels(8.0) > storm_channels(2.0));
    assert_eq!(storm_channels(1000.0), 3);
}

#[test]
fn a_bolt_is_jagged_from_its_start_to_its_end_and_the_same_for_the_same_seed() {
    let path = |seed| lightning_path(seed, [0.5, -0.02], [0.4, 0.24], 5, 0.09);
    let bolt = path(7.0);
    assert_eq!((bolt[0], bolt[32], bolt.len()), ([0.5, -0.02], [0.4, 0.24], 33));
    assert_eq!(bolt, path(7.0));
    assert_ne!(bolt, path(8.0));
}

#[test]
fn rain_falls_with_the_wind_onto_the_floor_and_splashes_there() {
    let floor = storm_floor();
    let all = frames(0, 8000, 50, |out, t| rain(out, Rain { prefix: "rain", count: 40, floor, alpha: 1.0, seed: 1.0, pace: 1.0, crowns: true }, t));
    let (mut drops, mut splashes, mut crowns) = (0, 0, 0);
    for draws in &all {
        let mut in_air = 0;
        for draw in draws {
            match draw {
                Draw::Line(LineDraw { id, strokes: Strokes::Segments(s), .. }) if id == "crown-rain" => {
                    crowns += s.len();
                    assert!(s.iter().all(|[_, head]| head[1] <= floor.near + 1e-6));
                }
                Draw::Line(LineDraw { strokes: Strokes::Segments(s), .. }) => {
                    in_air += s.len();
                    for [tail, head] in s {
                        // Falling, leaning no more than the wind, and never through the floor.
                        assert!(head[1] > tail[1]);
                        let lean = ((head[0] - tail[0]) * PLATE_ASPECT).atan2(head[1] - tail[1]).to_degrees();
                        assert!(lean.abs() < 6.0);
                        assert!(head[1] <= floor.near + 1e-6);
                    }
                }
                Draw::Image(d) => {
                    splashes += 1;
                    let y = d.rect.center().1;
                    assert!(y >= floor.far - 1e-6 && y <= floor.near + 1e-6);
                }
                _ => panic!("{}", draw.id()),
            }
        }
        // Three strokes, near to far, whatever the count, and never more drops than were asked for.
        assert_eq!(draws.iter().filter(|d| ["rain-near", "rain-mid", "rain-far"].contains(&d.id())).count(), 3);
        assert!(in_air <= 40);
        drops += in_air;
    }
    assert!(drops > 500 && splashes > 100 && crowns > 100, "{drops} {splashes} {crowns}");
}

#[test]
fn what_falls_lands_on_its_rooms_floor_and_lies_there() {
    for (realm, id, lying_scale) in [(Realm::Frost, "frost-snow-", 0.7), (Realm::Ember, "ember-cinder-", 0.6), (Realm::Grove, "grove-leaf-", 0.55)] {
        let floor = RoomId::Realm(realm).floor().0;
        let mut lying = 0;
        for draws in frames(0, 20_000, 100, |out, t| realm_life(out, realm, t, 0.0, false, 1.0)) {
            for d in draws.iter().filter_map(Draw::as_image).filter(|d| d.id.starts_with(id)) {
                let foot = d.rect.center().1 + d.rect.h * d.scale_y / 2.0;
                assert!(foot <= floor.near + 1e-6, "{} fell through the floor: {foot}", d.id);
                if d.scale_y == lying_scale && d.alpha > 0.05 {
                    lying += 1;
                    assert!(foot >= floor.far - 1e-6, "{} lies above the floor: {foot}", d.id);
                }
            }
        }
        assert!(lying > 10, "{realm:?}: {lying}");
    }
}

#[test]
fn specks_stay_in_their_box_and_none_appears_at_full_strength() {
    let at = |t: f64| {
        let mut out = Vec::new();
        drift(&mut out, Drift { prefix: "dust", cell: Cell::DotGold, count: 12, area: [0.1, 0.2, 0.3, 0.4], fall: 0.02, slide: 0.01, size: 0.014, alpha: 0.6, seed: 5.0 }, t);
        out.iter().map(|d| (d.as_image().unwrap().rect.center(), d.alpha())).collect::<Vec<_>>()
    };
    let mut before = at(0.0);
    for t in (33..60_000).step_by(33) {
        let now = at(t as f64);
        for (((x, y), alpha), ((_, last_y), last_alpha)) in now.iter().zip(&before) {
            assert!((0.07..0.43).contains(x) && (0.2..=0.6).contains(y) && *alpha <= 0.6);
            // Where a speck wraps round its box it is invisible.
            if (y - last_y).abs() > 0.1 {
                assert!(*alpha < 0.05);
            } else {
                assert!((alpha - last_alpha).abs() < 0.08);
            }
        }
        before = now;
    }
}

// ---- gold

fn bodies(draws: &[Draw]) -> Vec<&ImageDraw> {
    draws.iter().filter_map(Draw::as_image).filter(|d| d.src == Source::Coin && d.alpha > ALPHA_FLOOR).collect()
}

fn shower(key: &str, coins: f64, slot: usize) -> Shower {
    Shower { key: key.into(), coins, slot }
}

fn paid(room: RoomId, tier: Tier, gold: Vec<Shower>, since: Option<f64>) -> Vec<Draw> {
    let mut clock = FixedClock { t: 1000.0, still: tier == Tier::Still, ..Default::default() };
    clock.since.extend(since.map(|ms| ("gold-pile:0".into(), ms)));
    RoomFrame::default().compose(&RoomInput { gold, ..input(room, 0.0, tier) }, &mut clock)
}

#[test]
fn a_payout_rains_the_same_coins_every_time_and_never_past_the_cap() {
    assert_eq!(build_rain("floor:3", 12.0), build_rain("floor:3", 12.0));
    assert_ne!(build_rain("floor:3", 12.0), build_rain("floor:4", 12.0));
    assert_eq!([12.0, 500.0, 0.0].map(|n| build_rain("x", n).len()), [12, MAX_COINS, 0]);
    let coins = build_rain("z", 40.0);
    assert!(coins.iter().all(|c| (4.0..=96.0).contains(&c.x) && (0.0..=1.0).contains(&c.depth)));
    // The far ones first, so a near one passes in front.
    assert!(coins.windows(2).all(|w| w[1].depth <= w[0].depth));
}

#[test]
fn gold_falls_lands_and_stays_in_every_room() {
    for room in RoomId::ALL {
        let (floor, water) = room.floor();
        let gold = || vec![shower("floor:3", 24.0, 0)];
        let falling = paid(room, Tier::Full, gold(), Some(900.0));
        let coins = bodies(&falling);
        assert!(coins.len() > 8 && coins.len() <= 24, "{room:?}: {}", coins.len());
        for c in &coins {
            assert_eq!((c.blend, c.frame.1), (Blend::Over, COIN_FRAMES));
            // Its foot is never below the floor's near edge by more than the coin's own thickness on screen.
            assert!(c.rect.x > 0.0 && c.rect.x < 1.0 && c.rect.center().1 <= floor.near + 0.011);
        }
        // Different heights: a shower, not a curtain.
        assert!(coins.iter().map(|c| (c.rect.y * 20.0).round() as i64).collect::<HashSet<_>>().len() > 4, "{room:?}");
        // Long after, every coin is still there, flat on the floor (or a glint under the water).
        let after = paid(room, Tier::Full, gold(), Some(60_000.0));
        assert_eq!(bodies(&after).len(), 24, "{room:?}");
        for c in bodies(&after) {
            let y = c.rect.center().1;
            // On water a coin goes under at the tilt it struck with, its centre up to a radius above the surface.
            let above = if water { 0.031 } else { 0.01 };
            assert!(y > floor.far - above && y < floor.near + 0.011, "{room:?}: {y}");
            assert!(if water { c.alpha < 0.4 } else { c.alpha == 1.0 });
        }
        // Found already lying there, and under reduced motion: at rest, not falling again.
        assert_eq!(bodies(&paid(room, Tier::Full, gold(), None)).len(), 24);
        assert_eq!(bodies(&paid(room, Tier::Still, gold(), Some(900.0))).len(), 24);
        // A phone carries half as many.
        assert_eq!(bodies(&paid(room, Tier::Lean, gold(), None)).len(), 12);
    }
}

#[test]
fn payouts_pile_up_and_the_newest_are_kept_when_the_pile_is_full() {
    let ember = RoomId::Realm(Realm::Ember);
    assert_eq!(bodies(&paid(ember, Tier::Full, vec![shower("a", 30.0, 0), shower("b", 40.0, 1)], None)).len(), 70);
    let huge = (0..6).map(|i| shower(&format!("s{i}"), 90.0, i)).collect();
    let full = paid(ember, Tier::Full, huge, None);
    assert_eq!(bodies(&full).len(), PILE_MAX_COINS);
    let last = format!("coin-{}", 5 * MAX_COINS + 89);
    assert!(full.iter().any(|d| d.id() == last));
}

#[test]
fn the_pile_stays_while_the_run_is_in_the_room_and_is_swept_when_it_leaves() {
    let mut pile = GoldPile::default();
    pile.enter("1:ember");
    pile.pay("clear:1", 12.0);
    pile.pay("clear:1", 12.0);
    pile.pay("clear:2", 9.0);
    pile.pay("nothing", 0.0);
    pile.enter("1:ember");
    assert_eq!(pile.showers, [shower("clear:1", 12.0, 0), shower("clear:2", 9.0, 1)]);
    // A full pile gives the oldest payout's slot to the new one; the rest keep theirs, and so keep lying still.
    for i in 3..=PILE_SLOTS + 1 {
        pile.pay(&format!("clear:{i}"), 5.0);
    }
    assert_eq!(pile.showers.len(), PILE_SLOTS);
    assert_eq!((pile.showers[0].slot, pile.showers.last().unwrap().slot), (1, 0));
    pile.enter("1:frost");
    assert!(pile.showers.is_empty());
}

#[test]
fn the_first_payout_a_room_sees_falls_too() {
    let mut rooms = RoomFrame::default();
    let mut clock = SceneClock::default();
    let mut input = input(RoomId::Realm(Realm::Ember), 0.0, Tier::Full);
    rooms.compose(&input, clock.frame(0.0, false));
    input.gold = vec![shower("bought:miss:1", 18.0, 0)];
    let mut heights = HashSet::new();
    for now in (100..1300).step_by(50) {
        let draws = rooms.compose(&input, clock.frame(now as f64, false));
        heights.extend(bodies(&draws).iter().map(|c| (c.rect.y * 20.0).round() as i64));
    }
    // Seen all the way down from the top of the room, not found lying.
    assert!(heights.len() > 10, "{heights:?}");
}

#[test]
fn a_coin_tumbles_bounces_lower_each_time_and_lies_flat_in_the_floors_perspective() {
    let coin = Coin { x: 50.0, delay: 0.0, depth: 0.4, phase: 0.3 };
    for room in RoomId::ALL {
        let (floor, water) = room.floor();
        let path = CoinPath::new(&coin, &floor);
        assert!(path.land_s > 0.4 && path.rest_s > path.land_s, "{room:?}");
        let heights = |from: f64, to: f64| (0..).map(|i| from + i as f64 / 120.0).take_while(|s| *s < to).map(|s| path.pose(s).height).fold(0.0, f64::max);
        let turns: HashSet<i64> = (0..).map(|i| i as f64 * 0.05).take_while(|s| *s < path.land_s).map(|s| (coin_view(&path.pose(s), &floor).0 * 10.0).round() as i64).collect();
        assert!(turns.len() > 3, "{room:?} does not tumble");
        let middle = (path.land_s + path.rest_s) / 2.0;
        let (early, late) = (heights(path.land_s + 0.02, middle), heights(middle, path.rest_s));
        assert!(early > 0.005 && early < path.pose(0.0).height * 0.3 && late < early, "{room:?}: {early} {late}");
        let rest = path.pose(f64::INFINITY);
        assert!(rest.still && rest.tilt == 0.0 && rest.height == 0.0);
        let (turn, _, foreshortening) = coin_view(&rest, &floor);
        assert!(((turn * std::f64::consts::PI).cos() - foreshortening).abs() < 1e-3);
        let draw = |seconds| {
            let mut out = Vec::new();
            coin_draws(&mut out, &path, 0, seconds, false, &floor, water, None);
            out
        };
        if water {
            // In with a ring, then a dim glint that stays.
            assert!(draw(path.land_s + 0.2).iter().any(|d| d.id() == "coin-0-splash"));
            assert!(alpha_of(&draw(30.0), "coin-0") < 0.4);
        } else {
            assert!(draw(60.0).iter().any(|d| d.id() == "coinshadow-0"));
        }
        // A far coin is smaller and lies flatter than a near one.
        let lying = |depth| {
            let mut out = Vec::new();
            coin_draws(&mut out, &CoinPath::new(&Coin { depth, ..coin }, &floor), 0, f64::INFINITY, false, &floor, false, None);
            bodies(&out)[0].rect.h
        };
        assert!(lying(1.0) < lying(0.0));
        assert!(floor.foreshortening(floor.far) < floor.foreshortening(floor.near));
    }
}

// ---- the room as a whole

#[test]
fn one_realm_crossfades_into_the_next() {
    let mut rooms = RoomFrame::default();
    let mut clock = SceneClock::default();
    let mut now = 0.0;
    let mut play = |realm, until: f64| {
        let input = input(RoomId::Realm(realm), 0.0, Tier::Full);
        let mut draws = Vec::new();
        while now <= until {
            draws = rooms.compose(&input, clock.frame(now, false));
            now += 16.0;
        }
        draws
    };
    play(Realm::Ember, 1000.0);
    // Partway through the fade both rooms are there, the one being left under the one being entered.
    let mid = play(Realm::Storm, 1250.0);
    let at = |id: &str| mid.iter().position(|d| d.id() == id && d.alpha() > ALPHA_FLOOR).unwrap_or_else(|| panic!("no {id}"));
    assert!(at("realm@ember") < at("realm"));
    assert!(alpha_of(&mid, "realm") < 0.42);
    let after = play(Realm::Storm, 4000.0);
    assert!(!after.iter().any(|d| d.id().ends_with("@ember")));
    assert!((alpha_of(&after, "realm") - 0.42).abs() < 0.01);
}

#[test]
fn a_miss_darkens_the_room_for_a_breath_and_a_boss_event_moves_its_light() {
    let mut struck = input(RoomId::Realm(Realm::Frost), 0.0, Tier::Full);
    struck.miss = Some("miss:1".into());
    let at = |input: &RoomInput, key: &str, ms: f64| {
        let mut clock = FixedClock::at(1000.0);
        clock.since.insert(key.into(), ms);
        RoomFrame::default().compose(input, &mut clock)
    };
    assert!(alpha_of(&at(&struck, "miss", 140.0), "realm") < 0.42 * 0.6);
    assert_eq!(alpha_of(&at(&struck, "miss", 800.0), "realm"), 0.42);
    for (room, family) in [(RoomId::Keeper, "lanterns"), (RoomId::Cartographer, "orrery"), (RoomId::Warden, "cracks")] {
        assert!(layer_level(room, family, 1000.0, 0.0, 200.0) > layer_level(room, family, 1000.0, 0.0, f64::INFINITY), "{room:?}");
    }
    assert!(boss_event_dim(RoomId::Warden, 200.0) < 0.6);
}

#[test]
fn a_freeze_stops_the_room_and_lets_it_go() {
    let mut rooms = RoomFrame::default();
    let mut clock = SceneClock::default();
    let mut frozen = input(RoomId::Realm(Realm::Frost), 0.0, Tier::Full);
    let mut now = 0.0;
    let mut play = |input: &RoomInput, ms: f64| {
        let mut snow = Vec::new();
        for _ in 0..(ms / 50.0) as usize {
            now += 50.0;
            let draws = rooms.compose(input, clock.frame(now, false));
            snow = draws.iter().filter_map(Draw::as_image).filter(|d| d.id.starts_with("frost-snow-")).map(|d| d.rect).collect();
        }
        snow
    };
    play(&frozen, 200.0);
    frozen.freeze = Some("freeze:1".into());
    let held = play(&frozen, 50.0);
    assert_eq!(play(&frozen, 600.0), held);
    assert_ne!(play(&frozen, 1500.0), held);
}

// ---- the tables against the game's own files

fn repo_json(path: &str) -> serde_json::Value {
    let path = format!("{}/../../{path}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{path}: {e}"))).unwrap()
}

#[test]
fn the_atlas_cells_are_the_manifests() {
    let manifest = repo_json("src/renderer/assets/ui/sprites/ambient-v1.json");
    for cell in Cell::ALL {
        let (name, x, y, frames) = cell.def();
        let want = &manifest["cells"][name];
        assert_eq!(*want, serde_json::json!({ "x": x, "y": y, "w": CELL_SIZE, "h": CELL_SIZE, "frames": frames }), "{name}");
    }
    let coin = repo_json("src/renderer/assets/ui/sprites/gold-coin-v1-sprites.json");
    assert_eq!(coin["sprites"][0]["frames"], COIN_FRAMES);
}

#[test]
fn every_room_has_all_the_lights_and_parts_the_repo_has_for_it() {
    let backgrounds = format!("{}/../../src/renderer/assets/ui/backgrounds", env!("CARGO_MANIFEST_DIR"));
    let names: Vec<String> = std::fs::read_dir(backgrounds).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    for room in RoomId::ALL {
        let prefix = format!("bg-gameplay-realm-{}-v1-glow-", room.name());
        let mut glows: Vec<&str> = names.iter().filter_map(|n| n.strip_prefix(&prefix)?.strip_suffix(".webp")).collect();
        glows.sort_unstable();
        assert_eq!(room.glows(), glows, "{room:?}");
        let manifest = repo_json(&format!("src/renderer/assets/ui/sprites/bg-gameplay-realm-{}-v1-sprites.json", room.name()));
        let want = manifest["sprites"].as_array().unwrap();
        assert_eq!(room.parts().len(), want.len(), "{room:?}");
        for (part, want) in room.parts().iter().zip(want) {
            let [x, y, w, h] = part.rect;
            assert_eq!((part.id, part.frames as u64, "lighter"), (want["id"].as_str().unwrap(), want["frames"].as_u64().unwrap(), want["blend"].as_str().unwrap()));
            assert_eq!([x, y, w, h, part.fps], ["x", "y", "w", "h", "fps"].map(|k| want[k].as_f64().unwrap()), "{}", part.id);
            assert_eq!(want["source"], format!("family:{}", part.family));
        }
    }
    for (_, path) in pack::files() {
        assert!(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").join(&path).is_file(), "{path}");
    }
}
