//! `realmRoomLife.ts`: what lives in each realm's room and each act boss's room, how bright each of a room's lights
//! is, and the parts of the painting that move. The combo drives all of it on `combo_depth`: how much there is rises
//! toward a budget and never stops rising (`combo_soft_cap`); how fast it moves rises with the depth, without end.

use super::ambient::{drift, drips, fog, glints, moth, sprite, Cell, Drift, Glints};
use super::clock::*;
use super::draw::*;
use super::gold::FloorBand;
use super::weather::*;
use std::f64::consts::PI;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Realm {
    Frost,
    Ember,
    Tide,
    Storm,
    Grove,
}

impl Realm {
    pub const ALL: [Realm; 5] = [Realm::Frost, Realm::Ember, Realm::Tide, Realm::Storm, Realm::Grove];
}

/// A painted room: a realm's own, or the room an act's boss floor opens in (Keeper: the Living Dungeon, Cartographer:
/// the Deep, Warden: the Abyss).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum RoomId {
    Realm(Realm),
    Keeper,
    Cartographer,
    Warden,
}

/// One moving part of a room: a flipbook over its light (`bg-gameplay-realm-*-sprites.json`; a test holds the table to
/// those files). Every one is added as part of its light's family.
pub struct Part {
    pub id: &'static str,
    pub rect: [f64; 4],
    pub frames: u32,
    pub fps: f64,
    pub family: &'static str,
}

const fn part(id: &'static str, rect: [f64; 4], frames: u32, fps: f64, family: &'static str) -> Part {
    Part { id, rect, frames, fps, family }
}

impl RoomId {
    pub const ALL: [RoomId; 8] = [
        RoomId::Realm(Realm::Frost),
        RoomId::Realm(Realm::Ember),
        RoomId::Realm(Realm::Tide),
        RoomId::Realm(Realm::Storm),
        RoomId::Realm(Realm::Grove),
        RoomId::Keeper,
        RoomId::Cartographer,
        RoomId::Warden,
    ];

    /// The room's name in the TS state and in its art's file names.
    pub const fn name(self) -> &'static str {
        match self {
            RoomId::Realm(Realm::Frost) => "frost",
            RoomId::Realm(Realm::Ember) => "ember",
            RoomId::Realm(Realm::Tide) => "tide",
            RoomId::Realm(Realm::Storm) => "storm",
            RoomId::Realm(Realm::Grove) => "grove",
            RoomId::Keeper => "keeper",
            RoomId::Cartographer => "cartographer",
            RoomId::Warden => "warden",
        }
    }

    pub fn from_name(name: &str) -> Option<RoomId> {
        RoomId::ALL.into_iter().find(|r| r.name() == name)
    }

    pub fn is_boss(self) -> bool {
        !matches!(self, RoomId::Realm(_))
    }

    /// The families of light painted in the room, each its own layer (`bg-gameplay-realm-<room>-v1-glow-<family>`).
    pub fn glows(self) -> &'static [&'static str] {
        match self {
            RoomId::Realm(Realm::Frost) => &["ice", "ring", "snow"],
            RoomId::Realm(Realm::Ember) => &["braziers", "lava", "ring"],
            RoomId::Realm(Realm::Tide) => &["pillars", "ring", "shaft", "water"],
            RoomId::Realm(Realm::Storm) => &["bolts", "puddles", "ring", "sky"],
            RoomId::Realm(Realm::Grove) => &["canopy", "fungi", "ring"],
            RoomId::Keeper => &["lanterns", "runes"],
            RoomId::Cartographer => &["candles", "moon", "orrery"],
            RoomId::Warden => &["cracks", "runes"],
        }
    }

    pub fn parts(self) -> &'static [Part] {
        const FROST: [Part; 3] = [
            part("ice-l", [0.0, 0.06, 0.27, 0.68], 20, 8.0, "ice"),
            part("ice-r", [0.73, 0.06, 0.27, 0.68], 20, 8.0, "ice"),
            part("ring", [0.17, 0.68, 0.66, 0.22], 20, 6.0, "ring"),
        ];
        const EMBER: [Part; 7] = [
            part("seam-l", [0.03, 0.0, 0.21, 0.66], 24, 10.0, "lava"),
            part("seam-r", [0.76, 0.0, 0.22, 0.66], 24, 10.0, "lava"),
            part("brazier-ll", [0.13, 0.46, 0.12, 0.22], 16, 14.0, "braziers"),
            part("brazier-l", [0.28, 0.44, 0.09, 0.14], 16, 14.0, "braziers"),
            part("brazier-r", [0.63, 0.44, 0.09, 0.14], 16, 14.0, "braziers"),
            part("brazier-rr", [0.75, 0.46, 0.13, 0.22], 16, 14.0, "braziers"),
            part("ring", [0.34, 0.54, 0.32, 0.12], 24, 8.0, "ring"),
        ];
        const TIDE: [Part; 2] = [part("water-light", [0.0, 0.64, 1.0, 0.36], 16, 8.0, "water"), part("shaft", [0.34, 0.0, 0.32, 0.62], 24, 10.0, "shaft")];
        const STORM: [Part; 2] = [part("sky-light", [0.0, 0.0, 1.0, 0.44], 16, 5.0, "sky"), part("puddles", [0.0, 0.5, 1.0, 0.5], 16, 8.0, "puddles")];
        const GROVE: [Part; 1] = [part("canopy", [0.3, 0.0, 0.4, 0.3], 16, 5.0, "canopy")];
        match self {
            RoomId::Realm(Realm::Frost) => &FROST,
            RoomId::Realm(Realm::Ember) => &EMBER,
            RoomId::Realm(Realm::Tide) => &TIDE,
            RoomId::Realm(Realm::Storm) => &STORM,
            RoomId::Realm(Realm::Grove) => &GROVE,
            _ => &[],
        }
    }

    /// `REALM_FLOORS`: the room's floor as it is painted, and whether it is water. Measured on the paintings.
    pub const fn floor(self) -> (FloorBand, bool) {
        const fn band(far: f64, horizon: f64, focal: f64) -> FloorBand {
            FloorBand { far, near: 0.97, horizon, focal }
        }
        match self {
            RoomId::Keeper => (band(0.68, 0.62, 1.14), false),
            RoomId::Cartographer => (band(0.75, 0.6, 1.7), false),
            RoomId::Warden => (band(0.66, 0.6, 1.24), false),
            RoomId::Realm(Realm::Frost) => (band(0.66, 0.45, 2.75), false),
            RoomId::Realm(Realm::Ember) => (band(0.6, 0.43, 2.0), false),
            RoomId::Realm(Realm::Tide) => (band(0.7, 0.47, 1.7), true),
            RoomId::Realm(Realm::Storm) => (band(0.58, 0.45, 1.75), false),
            RoomId::Realm(Realm::Grove) => (band(0.74, 0.58, 2.26), false),
        }
    }
}

/// `realmLifeCount`: how many specks a budget carries at a depth, up to 2.5 times its rest; half on a phone.
pub fn life_count(base: f64, depth: f64, lean: bool) -> usize {
    let count = js_round(base * (1.0 + combo_soft_cap(depth, 1.5)));
    (if lean { (count / 2.0).ceil() } else { count }) as usize
}

/// `realmLifePace`: how fast the room moves at a depth; no ceiling.
pub fn life_pace(depth: f64) -> f64 {
    1.0 + 0.15 * depth
}

/// `stormStrikeChannels`: how many places the storm strikes from at once, one at rest and three at most.
pub fn storm_channels(depth: f64) -> usize {
    1 + combo_soft_cap(depth, 3.0).min(2.999) as usize
}

// Places on the paintings.
const FROST_GLINTS: [[f64; 2]; 11] =
    [[0.04, 0.3], [0.09, 0.55], [0.14, 0.42], [0.37, 0.28], [0.4, 0.5], [0.6, 0.3], [0.63, 0.52], [0.86, 0.42], [0.92, 0.3], [0.95, 0.56], [0.5, 0.74]];
const FROST_ICICLES: [[f64; 3]; 4] = [[0.21, 0.08, 0.7], [0.33, 0.12, 0.68], [0.67, 0.12, 0.68], [0.79, 0.08, 0.7]];
const EMBER_BRAZIERS: [[f64; 2]; 4] = [[0.17, 0.62], [0.33, 0.53], [0.67, 0.53], [0.83, 0.62]];
const EMBER_SEAMS: [[f64; 2]; 7] = [[0.06, 0.25], [0.1, 0.45], [0.13, 0.15], [0.86, 0.2], [0.9, 0.4], [0.94, 0.1], [0.5, 0.6]];
const TIDE_DRIPS: [[f64; 3]; 6] = [[0.18, 0.02, 0.86], [0.41, 0.05, 0.9], [0.63, 0.04, 0.88], [0.84, 0.02, 0.85], [0.3, 0.03, 0.8], [0.72, 0.03, 0.82]];
const TIDE_WATER_GLINTS: [[f64; 2]; 7] = [[0.12, 0.78], [0.25, 0.9], [0.4, 0.84], [0.58, 0.87], [0.71, 0.79], [0.86, 0.92], [0.5, 0.73]];
const STORM_PUDDLES: [[f64; 2]; 6] = [[0.15, 0.72], [0.3, 0.86], [0.46, 0.66], [0.62, 0.78], [0.8, 0.7], [0.9, 0.9]];
const GROVE_FUNGI: [[f64; 2]; 9] = [[0.11, 0.39], [0.16, 0.71], [0.24, 0.72], [0.39, 0.6], [0.53, 0.14], [0.66, 0.66], [0.74, 0.42], [0.84, 0.65], [0.93, 0.66]];

/// `realmRoomLifeDraws`: the realm's weather, light and creatures at this moment; nothing while its room does not show.
pub fn realm_life(out: &mut Vec<Draw>, realm: Realm, t: f64, depth: f64, lean: bool, alpha: f64) {
    if alpha <= ALPHA_FLOOR {
        return;
    }
    let pace = life_pace(depth);
    let floor = RoomId::Realm(realm).floor().0;
    let n = |base: f64| life_count(base, depth, lean);
    match realm {
        Realm::Frost => frost(out, t, pace, alpha, floor, n),
        Realm::Ember => ember(out, t, pace, alpha, floor, n),
        Realm::Tide => tide(out, t, pace, alpha, n),
        Realm::Storm => storm(out, t, depth, pace, alpha, floor, lean, n),
        Realm::Grove => grove(out, t, pace, alpha, floor, n),
    }
}

/// Snow that settles, gusts that drive it, glints up the ice, drips off the arches, the cold off the ring, low mist.
fn frost(out: &mut Vec<Draw>, t: f64, pace: f64, alpha: f64, floor: FloorBand, n: impl Fn(f64) -> usize) {
    let blow = occurrence(t, 11_000.0 / pace, 2600.0, 51.0).map_or(0.0, |g| (g.progress * PI).sin());
    landing(
        out,
        Landing {
            prefix: "frost-snow",
            cell: Cell::DotWhite,
            count: n(26.0),
            floor,
            x: (-0.05, 1.05),
            from_y: -0.04,
            fall_s: 9.0 / pace,
            lie_s: 3.5,
            gap_s: 0.5,
            slide: 0.006 + 0.05 * blow,
            sway: 0.012,
            size: 0.012,
            alpha: 0.8 * alpha,
            seed: 61.0,
            blend: Blend::Lighter,
            tumble: 0.0,
            lie_scale_y: 0.7,
        },
        t,
    );
    drift(out, Drift { prefix: "frost-flake-near", cell: Cell::DotWhite, count: n(6.0), area: [0.0, -0.05, 1.0, 1.0], fall: 0.06 * pace, slide: 0.01 + 0.12 * blow, size: 0.022, alpha: 0.45 * alpha, seed: 67.0 }, t);
    let driven = if blow > 0.05 { n(10.0) } else { 0 };
    drift(out, Drift { prefix: "frost-gust", cell: Cell::DotWhite, count: driven, area: [0.0, 0.35, 1.0, 0.5], fall: 0.01, slide: 0.35 * pace, size: 0.008, alpha: 0.6 * blow * alpha, seed: 69.0 }, t);
    out.push(fog("frost-mist", t, (0.32 + 0.2 * blow) * alpha, [0.62, 0.8, 0.96, 1.0], (0.005 + 0.03 * blow) * pace, 0.9, 7.0));
    glints(out, Glints { prefix: "frost-glint", points: &FROST_GLINTS, every: 7000.0 / pace, lasts: 1100.0, size: 0.05, alpha: 0.8 * alpha, seed: 71.0, cell: Cell::Glint }, t);
    drips(out, "frost-drip", t, 12_000.0 / pace, 75.0, &FROST_ICICLES, 0.65 * alpha);
    drift(out, Drift { prefix: "frost-breath", cell: Cell::DotCyan, count: n(8.0), area: [0.3, 0.55, 0.4, 0.3], fall: -0.012 * pace, slide: 0.003, size: 0.012, alpha: 0.5 * alpha, seed: 73.0 }, t);
}

/// Sparks off the lava, cinders that cool on the stone, seams that swell, eruptions, heat and smoke off the braziers.
fn ember(out: &mut Vec<Draw>, t: f64, pace: f64, alpha: f64, floor: FloorBand, n: impl Fn(f64) -> usize) {
    let spark = |prefix, base: f64, area, fall: f64, slide, size, strength: f64, seed| Drift { prefix, cell: Cell::DotEmber, count: n(base), area, fall: fall * pace, slide, size, alpha: strength * alpha, seed };
    drift(out, spark("ember-spark-l", 10.0, [0.02, 0.05, 0.22, 0.65], -0.05, 0.006, 0.012, 0.9, 81.0), t);
    drift(out, spark("ember-spark-r", 10.0, [0.76, 0.05, 0.22, 0.65], -0.05, -0.006, 0.012, 0.9, 83.0), t);
    drift(out, spark("ember-spark-floor", 8.0, [0.25, 0.45, 0.5, 0.4], -0.035, 0.004, 0.01, 0.7, 85.0), t);
    landing(
        out,
        Landing {
            prefix: "ember-cinder",
            cell: Cell::DotCinder,
            count: n(10.0),
            floor,
            x: (0.05, 0.95),
            from_y: 0.0,
            fall_s: 6.0 / pace,
            lie_s: 2.5,
            gap_s: 1.0,
            slide: 0.004,
            sway: 0.01,
            size: 0.013,
            alpha: 0.75 * alpha,
            seed: 87.0,
            blend: Blend::Over,
            tumble: 0.0,
            lie_scale_y: 0.6,
        },
        t,
    );
    out.push(fog("ember-haze", t, 0.18 * alpha, [0.55, 0.75, 0.95, 1.0], 0.006 * pace, 0.8, 9.0));
    for (i, [x, y]) in EMBER_SEAMS.iter().enumerate() {
        let index = i as f64;
        let swell = 0.5 + 0.5 * (t * pace / (1900.0 + index * 310.0) + index * 1.7).sin();
        let mut s = sprite(format!("ember-seam-{i}"), Cell::HaloWarm, *x, *y, 0.14, (0.15 + 0.3 * swell) * alpha);
        s.depth = 0.5;
        out.push(s.into());
    }
    // An eruption: a seam throws a fountain of embers that arc out and come down on the floor.
    if let Some(burst) = occurrence(t, 7000.0 / pace, 1800.0, 89.0) {
        let [sx, sy] = EMBER_SEAMS[(hash(burst.index, 90.0) * EMBER_SEAMS.len() as f64) as usize];
        let seconds = burst.progress * 1800.0 / 1000.0;
        let ground = floor.near - 0.12;
        for i in 0..n(10.0) {
            let key = burst.index * 40.0 + i as f64;
            let vx = (hash(key, 91.0) - 0.5) * 0.35;
            let vy = 0.35 + 0.35 * hash(key, 92.0);
            let y = ground.min(sy - vy * seconds + 0.6 * seconds * seconds);
            let down = y >= ground;
            let (cell, size, strength) = if down { (Cell::DotCinder, 0.01, 0.6) } else { (Cell::DotEmber, 0.014, 1.0) };
            let mut s = sprite(format!("ember-burst-{i}"), cell, sx + vx * seconds, y, size, strength * (1.0 - burst.progress) * alpha);
            s.blend = if down { Blend::Over } else { Blend::Lighter };
            out.push(s.into());
        }
        out.push(sprite("ember-burst-flash".into(), Cell::HaloWarm, sx, sy, 0.22, (1.0 - burst.progress * 3.0).max(0.0) * 0.8 * alpha).into());
    }
    for (i, [x, y]) in EMBER_BRAZIERS.iter().enumerate() {
        let index = i as f64;
        let flicker = 0.75 + 0.25 * (t / (170.0 + index * 23.0) + index).sin() * (t / (410.0 + index * 31.0)).sin();
        let mut s = sprite(format!("ember-heat-{i}"), Cell::HaloWarm, *x, *y, 0.16, 0.35 * flicker * alpha);
        s.depth = 0.6;
        out.push(s.into());
        for puff in 0..2 {
            let period = 4800.0 / pace;
            let p = (t + puff as f64 * period / 2.0 + index * 700.0).rem_euclid(period) / period;
            let mut s = sprite(format!("ember-smoke-{i}-{puff}"), Cell::Smoke, x + 0.01 * (p * 4.0 + index).sin(), y - 0.04 - 0.12 * p, 0.04 + 0.07 * p, 0.18 * (p * PI).sin() * alpha);
            s.blend = Blend::Over;
            out.push(s.into());
        }
    }
}

/// Motes in the shaft, bubbles that rise and break, drops off the dome ringing the water, light on it, mist.
fn tide(out: &mut Vec<Draw>, t: f64, pace: f64, alpha: f64, n: impl Fn(f64) -> usize) {
    const SURFACE: f64 = 0.66;
    drift(out, Drift { prefix: "tide-mote", cell: Cell::DotTeal, count: n(10.0), area: [0.4, 0.05, 0.2, 0.55], fall: 0.006 * pace, slide: 0.002, size: 0.01, alpha: 0.6 * alpha, seed: 91.0 }, t);
    drift(out, Drift { prefix: "tide-bubble", cell: Cell::Bubble, count: n(14.0), area: [0.04, SURFACE, 0.92, 0.32], fall: -0.03 * pace, slide: 0.002, size: 0.016, alpha: 0.55 * alpha, seed: 93.0 }, t);
    drips(out, "tide-drip", t, 7000.0 / pace, 97.0, &TIDE_DRIPS, 0.75 * alpha);
    glints(out, Glints { prefix: "tide-water", points: &TIDE_WATER_GLINTS, every: 3500.0 / pace, lasts: 900.0, size: 0.04, alpha: 0.6 * alpha, seed: 98.0, cell: Cell::DotCyan }, t);
    out.push(fog("tide-mist", t, 0.2 * alpha, [0.62, 0.78, 0.95, 1.0], 0.004 * pace, 1.0, 11.0));
    // A bubble breaking the surface: a ring where it came up.
    for i in 0..n(4.0) {
        let index = i as f64;
        let Some(pop) = occurrence(t + index * 1300.0, 3800.0 / pace, 900.0, 99.0 + index) else { continue };
        let x = 0.08 + 0.84 * hash(pop.index * 5.0 + index, 100.0);
        let y = SURFACE + 0.3 * hash(pop.index * 5.0 + index, 101.0);
        let mut s = sprite(format!("tide-pop-{i}"), Cell::Ripple, x, y, 0.01 + 0.04 * pop.progress, 0.6 * (1.0 - pop.progress).powf(1.5) * alpha);
        s.scale_x = 2.6;
        out.push(s.into());
    }
}

/// Lightning behind driven rain that splashes, cloud and spray on the wind, puddles and rods catching the light.
#[allow(clippy::too_many_arguments)]
fn storm(out: &mut Vec<Draw>, t: f64, depth: f64, pace: f64, alpha: f64, floor: FloorBand, lean: bool, n: impl Fn(f64) -> usize) {
    out.push(fog("storm-cloud", t, 0.26 * alpha, [0.0, 0.05, 0.3, 0.48], 0.012 * pace, 0.9, 13.0));
    strikes(out, t, depth, alpha);
    rain(out, Rain { prefix: "storm-rain", count: n(190.0), floor, alpha: 0.9 * alpha, seed: 101.0, pace: pace.sqrt(), crowns: !lean }, t);
    out.push(fog("storm-spray", t, 0.3 * alpha, [0.6, 0.78, 0.97, 1.0], 0.025 * pace, 0.7, 17.0));
    glints(out, Glints { prefix: "storm-puddle", points: &STORM_PUDDLES, every: 4000.0 / pace, lasts: 700.0, size: 0.045, alpha: 0.55 * alpha, seed: 104.0, cell: Cell::Glint }, t);
    glints(out, Glints { prefix: "storm-rod", points: &STORM_RODS, every: 5200.0 / pace, lasts: 500.0, size: 0.06, alpha: 0.9 * alpha, seed: 103.0, cell: Cell::DotViolet }, t);
}

/// Spores and fireflies, leaves that come down and lie, a moth, fungus that pulses, mist.
fn grove(out: &mut Vec<Draw>, t: f64, pace: f64, alpha: f64, floor: FloorBand, n: impl Fn(f64) -> usize) {
    drift(out, Drift { prefix: "grove-spore", cell: Cell::DotSpore, count: n(16.0), area: [0.03, 0.1, 0.94, 0.75], fall: -0.008 * pace, slide: 0.004, size: 0.011, alpha: 0.7 * alpha, seed: 111.0 }, t);
    drift(out, Drift { prefix: "grove-firefly", cell: Cell::DotFirefly, count: n(8.0), area: [0.08, 0.45, 0.84, 0.45], fall: -0.004 * pace, slide: 0.008 * pace, size: 0.016, alpha: 0.85 * alpha, seed: 113.0 }, t);
    landing(
        out,
        Landing {
            prefix: "grove-leaf",
            cell: Cell::Leaf,
            count: n(6.0),
            floor,
            x: (0.08, 0.92),
            from_y: -0.04,
            fall_s: 7.0 / pace,
            lie_s: 5.0,
            gap_s: 1.5,
            slide: 0.006,
            sway: 0.04,
            size: 0.026,
            alpha: 0.8 * alpha,
            seed: 117.0,
            blend: Blend::Over,
            tumble: 1.3,
            lie_scale_y: 0.55,
        },
        t,
    );
    moth(out, "grove-moth", t, 21_000.0 / pace, 0.75 * alpha);
    out.push(fog("grove-mist", t, 0.26 * alpha, [0.66, 0.82, 0.96, 1.0], 0.003 * pace, 1.0, 15.0));
    for (i, [x, y]) in GROVE_FUNGI.iter().enumerate() {
        let index = i as f64;
        let pulse = 0.5 + 0.5 * (t * pace / (1500.0 + index * 270.0) + index * 2.3).sin();
        out.push(sprite(format!("grove-fungus-{i}"), Cell::DotSpore, *x, *y, 0.035 + 0.02 * pulse, (0.25 + 0.5 * pulse) * alpha).into());
    }
}

/// `realmLayerLevel`: how bright one of a room's lights is. Each climbs with the combo on its own soft cap and has its
/// own life: the storm's sky flashes with the live strikes, braziers flicker, the shaft breathes, the lava swells.
pub fn layer_level(room: RoomId, family: &str, t: f64, depth: f64, since_event: f64) -> f64 {
    let climb = combo_soft_cap(depth, 1.0);
    let rest = 0.35 + 0.65 * climb;
    let breath = |period: f64, offset: f64| 0.5 + 0.5 * (2.0 * PI * t / period + offset).sin();
    match (room, family) {
        (RoomId::Realm(Realm::Storm), _) => {
            let strike = strike_level(t, depth);
            match family {
                "bolts" => 0.06 + 0.94 * strike,
                "sky" => (0.45 + 0.3 * climb + 0.6 * strike.max(sheet_level(t, depth) * 0.6)).min(1.2),
                "puddles" => 0.35 + 0.25 * climb + 0.7 * strike,
                _ => rest * (0.9 + 0.1 * breath(5200.0, 0.0)) + 0.3 * strike,
            }
        }
        (RoomId::Realm(Realm::Ember), "braziers") => (0.7 + 0.3 * climb) * (0.82 + 0.18 * (t / 97.0).sin() * (t / 233.0).sin()),
        (RoomId::Realm(Realm::Ember), "lava") => rest * (0.85 + 0.15 * breath(3600.0, 0.0)),
        (RoomId::Realm(Realm::Ember), _) => rest * (0.9 + 0.1 * breath(4400.0, 1.0)),
        (RoomId::Realm(Realm::Tide), "shaft") => (0.55 + 0.35 * climb) * (0.8 + 0.2 * breath(6200.0, 0.0)),
        (RoomId::Realm(Realm::Tide), "water") => rest * (0.85 + 0.15 * breath(2700.0, 0.0)),
        (RoomId::Realm(Realm::Tide), "pillars") => 0.3 + 0.4 * climb,
        (RoomId::Realm(Realm::Tide), _) => rest,
        (RoomId::Realm(Realm::Grove), "fungi") => (0.4 + 0.4 * climb) * (0.6 + 0.4 * breath(2300.0, 0.0)),
        (RoomId::Realm(Realm::Grove), "canopy") => (0.55 + 0.3 * climb) * (0.8 + 0.2 * breath(7000.0, 0.0)),
        (RoomId::Realm(Realm::Grove), _) => rest,
        (RoomId::Realm(Realm::Frost), "snow") => 0.6 + 0.2 * climb,
        (RoomId::Realm(Realm::Frost), "ice") => (0.4 + 0.5 * climb) * (0.85 + 0.15 * breath(5200.0, 0.0)),
        (RoomId::Realm(Realm::Frost), _) => rest * (0.9 + 0.1 * breath(4800.0, 0.0)),
        (RoomId::Keeper, "lanterns") => {
            let gutter = if since_event < BOSS_EVENT_MS * 0.12 { 0.4 } else { 1.0 };
            (0.7 + 0.3 * rest) * (0.85 + 0.15 * (t / 131.0).sin() * (t / 277.0).sin()) * gutter + 0.6 * boss_event(since_event)
        }
        (RoomId::Keeper, _) => rest * (0.85 + 0.15 * breath(5200.0, 0.0)),
        (RoomId::Cartographer, "orrery") => rest * (0.8 + 0.2 * breath(6400.0, 0.0)) + 0.9 * boss_event(since_event),
        (RoomId::Cartographer, "candles") => (0.65 + 0.3 * rest) * (0.85 + 0.15 * (t / 113.0).sin() * (t / 251.0).sin()),
        (RoomId::Cartographer, _) => (0.5 + 0.4 * rest) * (0.85 + 0.15 * breath(8200.0, 0.0)),
        (RoomId::Warden, "cracks") => rest * (0.75 + 0.25 * breath(3100.0, 0.0)) + 1.1 * boss_event(since_event),
        (RoomId::Warden, _) => rest * (0.85 + 0.15 * breath(4600.0, 1.0)),
    }
}

/// `realmRoomSpriteDraws`: the room's flipbooks, each on its own clock, a little faster the deeper the chain.
pub fn part_draws(room: RoomId, t: f64, depth: f64, alpha: f64, still: bool) -> Vec<Draw> {
    if alpha <= ALPHA_FLOOR {
        return Vec::new();
    }
    let pace = life_pace(depth).sqrt();
    room.parts()
        .iter()
        .enumerate()
        .map(|(i, p)| {
            let frames = p.frames as f64;
            let frame = if still { 0.0 } else { (t / 1000.0 * p.fps * pace + i as f64 * 0.37 * frames).floor() % frames };
            // The flipbook takes its light's level, but not a boss event (the boss rooms have no flipbooks).
            let level = layer_level(room, p.family, t, depth, f64::INFINITY);
            let mut d = ImageDraw::plate(format!("realm-part-{}", p.id), Source::Part(room, p.id), alpha * level.min(1.0), Blend::Lighter);
            let [x, y, w, h] = p.rect;
            d.rect = RectF { x, y, w, h };
            d.frame = (frame as u32, p.frames);
            d.depth = 1.0;
            Draw::Image(d)
        })
        .collect()
}

#[derive(Clone, Copy, PartialEq)]
enum Motion {
    Ripple,
    Billow,
    /// Rooted at the top (a vine) or the bottom (a fern).
    Sway { from_top: bool },
}

/// `REALM_WARPS`: the parts of each painting that move as a whole. Name, box (x0, y0, x1, y1), motion, phase.
fn warps(room: RoomId) -> &'static [(&'static str, [f64; 4], Motion, f64)] {
    match room {
        RoomId::Warden => &[("mist", [0.0, 0.7, 1.0, 1.0], Motion::Billow, 0.0)],
        RoomId::Realm(Realm::Tide) => &[("water", [0.0, 0.64, 1.0, 1.0], Motion::Ripple, 0.0)],
        RoomId::Realm(Realm::Storm) => &[("clouds", [0.0, 0.0, 1.0, 0.44], Motion::Billow, 0.0)],
        RoomId::Realm(Realm::Grove) => &[
            ("vines-l", [0.0, 0.0, 0.32, 0.72], Motion::Sway { from_top: true }, 0.0),
            ("vines-r", [0.68, 0.0, 1.0, 0.72], Motion::Sway { from_top: true }, 0.45),
            ("ferns-l", [0.0, 0.62, 0.3, 1.0], Motion::Sway { from_top: false }, 0.2),
            ("ferns-r", [0.7, 0.62, 1.0, 1.0], Motion::Sway { from_top: false }, 0.7),
        ],
        _ => &[],
    }
}

/// `realmRoomWarpDraws`: the moving parts drawn again from the painting in thin bands, each shifted along a wave, so
/// water ripples, cloud churns and vines sway as sharply as the painting itself. The outer bands fade.
pub fn warp_draws(out: &mut Vec<Draw>, room: RoomId, t: f64, depth: f64, alpha: f64, lean: bool) {
    if alpha <= ALPHA_FLOOR {
        return;
    }
    let s = t / 1000.0 * life_pace(depth).sqrt();
    for (id, [x0, y0, x1, y1], motion, phase) in warps(room) {
        let bands = match (motion, lean) {
            (Motion::Ripple, true) => 24,
            (Motion::Ripple, false) => 44,
            (Motion::Billow, true) => 16,
            (Motion::Billow, false) => 28,
            (_, true) => 10,
            (_, false) => 18,
        };
        let bh = (y1 - y0) / bands as f64;
        let phase = phase * PI * 2.0;
        for band in 0..bands {
            let v = (band as f64 + 0.5) / bands as f64;
            let dx = match motion {
                // Small waves running across, larger nearer the camera.
                Motion::Ripple => (0.0011 + 0.0028 * v) * ((v * 38.0 - s * 2.6 + phase).sin() + 0.45 * (v * 91.0 + s * 4.1).sin()),
                // Slow broad churning, rolling one way and back.
                Motion::Billow => 0.0032 * (v * 7.0 - s * 0.55 + phase).sin() + 0.0016 * (v * 17.0 + s * 0.9).sin(),
                // The free end sways most, with a gust now and then.
                Motion::Sway { from_top } => {
                    let free = if *from_top { v } else { 1.0 - v };
                    let gust = 0.6 + 0.4 * (s * 0.37 + phase * 2.0).sin();
                    0.0042 * free.powf(1.6) * gust * ((s * 1.15 + phase + v * 1.4).sin() + 0.3 * (s * 2.7 + v * 3.0).sin())
                }
            };
            let edge = (band as f64 / 3.0).min((bands - 1 - band) as f64 / 3.0).clamp(0.0, 1.0);
            let mut d = ImageDraw::plate(format!("realm-warp-{id}-{band}"), Source::Base(room), alpha * (0.35 + 0.65 * edge), Blend::Over);
            // A hair taller than the band, so no seam shows between neighbours.
            let y = y0 + band as f64 * bh;
            d.crop = RectF { x: *x0, y, w: x1 - x0, h: bh * 1.04 };
            d.rect = RectF { x: x0 + dx, ..d.crop };
            out.push(Draw::Image(d));
        }
    }
}

/// How long a boss room's one event plays, ms.
pub const BOSS_EVENT_MS: f64 = 1400.0;

/// `bossEventEnvelope`: up fast, down slow, 0 outside the event.
pub fn boss_event(since: f64) -> f64 {
    if (0.0..BOSS_EVENT_MS).contains(&since) { keyframes(since / BOSS_EVENT_MS, &[(0.0, 0.0), (0.12, 1.0), (0.45, 0.7), (1.0, 0.0)]) } else { 0.0 }
}

/// `bossEventDim`: only the Warden's room darkens for its event, round its flaring cracks.
pub fn boss_event_dim(room: RoomId, since: f64) -> f64 {
    if room == RoomId::Warden { 1.0 - 0.5 * boss_event(since) } else { 1.0 }
}

/// `bossRoomLifeDraws`: a boss room's own life and its one event, over the realm's weather that still strikes in it.
pub fn boss_life(out: &mut Vec<Draw>, room: RoomId, t: f64, depth: f64, lean: bool, alpha: f64, since_event: f64) {
    if alpha <= ALPHA_FLOOR {
        return;
    }
    let pace = life_pace(depth);
    let event = boss_event(since_event);
    let n = |base: f64| life_count(base, depth, lean);
    let on_event = |base: f64| if event > 0.02 { n(base) } else { 0 };
    match room {
        RoomId::Keeper => {
            drift(out, Drift { prefix: "keeper-dust", cell: Cell::DotGold, count: n(12.0), area: [0.1, 0.1, 0.8, 0.6], fall: 0.006 * pace, slide: 0.004, size: 0.008, alpha: 0.45 * alpha, seed: 211.0 }, t);
            out.push(fog("keeper-mist", t, 0.22 * alpha, [0.66, 0.82, 0.96, 1.0], 0.004 * pace, 0.9, 21.0));
            // Dust shaken off the arches when the halls swap.
            drift(out, Drift { prefix: "keeper-shaken", cell: Cell::DotWhite, count: on_event(18.0), area: [0.05, 0.0, 0.9, 0.55], fall: 0.18, slide: 0.01, size: 0.01, alpha: 0.7 * event * alpha, seed: 213.0 }, t);
        }
        RoomId::Cartographer => {
            drift(out, Drift { prefix: "carto-motes", cell: Cell::DotWhite, count: n(10.0), area: [0.38, 0.02, 0.24, 0.7], fall: 0.008 * pace, slide: 0.002, size: 0.008, alpha: 0.5 * alpha, seed: 221.0 }, t);
            out.push(fog("carto-mist", t, 0.16 * alpha, [0.7, 0.85, 0.97, 1.0], 0.003 * pace, 0.9, 22.0));
            // A sweep of light across the room when the deck turns.
            if (0.0..BOSS_EVENT_MS).contains(&since_event) {
                out.push(sprite("carto-sweep".into(), Cell::Glint, 0.08 + 0.84 * since_event / BOSS_EVENT_MS, 0.34, 0.3, 0.85 * event * alpha).into());
            }
        }
        RoomId::Warden => {
            out.push(fog("warden-mist", t, (0.38 + 0.2 * event) * alpha, [0.6, 0.78, 0.96, 1.0], 0.006 * pace, 0.85, 23.0));
            drift(out, Drift { prefix: "warden-embers", cell: Cell::DotEmber, count: n(10.0), area: [0.3, 0.1, 0.4, 0.5], fall: -0.03 * pace, slide: 0.003, size: 0.01, alpha: 0.7 * alpha, seed: 231.0 }, t);
            // Ash falling when it deals again.
            drift(out, Drift { prefix: "warden-ash", cell: Cell::DotCinder, count: on_event(16.0), area: [0.0, 0.0, 1.0, 0.8], fall: 0.12, slide: -0.01, size: 0.01, alpha: 0.75 * event * alpha, seed: 233.0 }, t);
        }
        RoomId::Realm(_) => {}
    }
}
