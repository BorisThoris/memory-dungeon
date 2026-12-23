//! `sceneAmbient.ts`: the small things that move in a painted room, drawn from the baked ambient atlas: specks, fog,
//! drops, glints and a moth crossing. Each helper turns a moment into draws and remembers nothing.

use super::clock::{hash, keyframes, occurrence, smoothstep};
use super::draw::*;

/// The atlas's cells (`ambient-v1.json`); a test holds this table to that file.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cell {
    DotWhite,
    DotTeal,
    DotViolet,
    DotCyan,
    DotEmber,
    DotCinder,
    DotSpore,
    DotFirefly,
    DotGold,
    Bubble,
    Glint,
    Drop,
    Ripple,
    Smoke,
    Leaf,
    Moth,
    HaloWarm,
    HaloCool,
}

impl Cell {
    pub const ALL: [Cell; 18] = [
        Cell::DotWhite,
        Cell::DotTeal,
        Cell::DotViolet,
        Cell::DotCyan,
        Cell::DotEmber,
        Cell::DotCinder,
        Cell::DotSpore,
        Cell::DotFirefly,
        Cell::DotGold,
        Cell::Bubble,
        Cell::Glint,
        Cell::Drop,
        Cell::Ripple,
        Cell::Smoke,
        Cell::Leaf,
        Cell::Moth,
        Cell::HaloWarm,
        Cell::HaloCool,
    ];

    /// The cell's name in the manifest, its first frame's place in the atlas (pixels) and its frame count. Every cell
    /// the rooms use is 64 x 64.
    pub const fn def(self) -> (&'static str, u32, u32, u32) {
        match self {
            Cell::DotWhite => ("dotWhite", 0, 0, 1),
            Cell::DotTeal => ("dotTeal", 64, 0, 1),
            Cell::DotViolet => ("dotViolet", 128, 0, 1),
            Cell::DotCyan => ("dotCyan", 192, 0, 1),
            Cell::DotEmber => ("dotEmber", 256, 0, 1),
            Cell::DotCinder => ("dotCinder", 320, 0, 1),
            Cell::DotSpore => ("dotSpore", 384, 0, 1),
            Cell::DotFirefly => ("dotFirefly", 448, 0, 1),
            Cell::DotGold => ("dotGold", 192, 64, 1),
            Cell::Bubble => ("bubble", 0, 64, 1),
            Cell::Glint => ("glint", 64, 64, 1),
            Cell::Drop => ("drop", 256, 64, 1),
            Cell::Ripple => ("ripple", 320, 64, 1),
            Cell::Smoke => ("smoke", 384, 64, 1),
            Cell::Leaf => ("leaf", 448, 64, 1),
            Cell::Moth => ("moth", 384, 128, 2),
            Cell::HaloWarm => ("haloWarm", 384, 192, 1),
            Cell::HaloCool => ("haloCool", 448, 192, 1),
        }
    }
}

pub const CELL_SIZE: u32 = 64;

/// One cell centred at a point of the plate, `size` of the plate's height tall. Light unless told otherwise.
pub struct Sprite {
    pub id: String,
    pub cell: Cell,
    pub x: f64,
    pub y: f64,
    pub size: f64,
    pub alpha: f64,
    pub blend: Blend,
    pub rotate: f64,
    pub frame: u32,
    pub scale_x: f64,
    pub scale_y: f64,
    pub depth: f64,
}

pub fn sprite(id: String, cell: Cell, x: f64, y: f64, size: f64, alpha: f64) -> Sprite {
    Sprite { id, cell, x, y, size, alpha, blend: Blend::Lighter, rotate: 0.0, frame: 0, scale_x: 1.0, scale_y: 1.0, depth: 1.0 }
}

impl From<Sprite> for Draw {
    fn from(s: Sprite) -> Draw {
        let w = s.size / PLATE_ASPECT;
        Draw::Image(ImageDraw {
            id: s.id,
            src: Source::Ambient(s.cell),
            alpha: s.alpha,
            blend: s.blend,
            rect: RectF { x: s.x - w / 2.0, y: s.y - s.size / 2.0, w, h: s.size },
            crop: RectF::FULL,
            frame: (s.frame, s.cell.def().3),
            rotate: s.rotate,
            scale_x: s.scale_x,
            scale_y: s.scale_y,
            brightness: 1.0,
            depth: s.depth,
        })
    }
}

fn lerp(a: f64, b: f64, k: f64) -> f64 {
    a + (b - a) * k
}

/// `fogDraw`: mist that never repeats on a beat.
pub fn fog(id: &str, t: f64, alpha: f64, band: [f64; 4], speed: f64, tile_w: f64, seed: f64) -> Draw {
    let s = t / 1000.0;
    let swell = 0.5 + 0.5 * (s * 0.19 + seed).sin();
    Draw::Fog(FogDraw {
        id: id.into(),
        alpha,
        banks: [
            FogBank { offset_x: s * speed + seed * 0.37, offset_y: 0.12 * (s * 0.07 + seed).sin(), tile_w, tile_h: tile_w * 0.9, alpha: 0.5 + 0.3 * swell },
            FogBank {
                offset_x: -s * speed * 0.62 + 0.41 + seed * 0.11,
                offset_y: 0.5 + 0.1 * (s * 0.05 + 1.7 + seed).sin(),
                tile_w: tile_w * 1.45,
                tile_h: tile_w * 1.2,
                alpha: 0.65 - 0.25 * swell,
            },
        ],
        band,
    })
}

pub struct Drift {
    pub prefix: &'static str,
    pub cell: Cell,
    pub count: usize,
    /// The box the specks live in: x, y, w, h.
    pub area: [f64; 4],
    /// Plate heights a second, down is positive; plate widths a second sideways.
    pub fall: f64,
    pub slide: f64,
    pub size: f64,
    pub alpha: f64,
    pub seed: f64,
}

/// `driftDraws`: specks adrift in a box, each wrapping on its own slow path and unseen where it wraps. The 6.28 is the
/// TypeScript's, not a rounded tau to correct: the two must draw the same.
#[allow(clippy::approx_constant)]
pub fn drift(out: &mut Vec<Draw>, d: Drift, t: f64) {
    let s = t / 1000.0;
    for i in 0..d.count {
        let index = i as f64;
        let (a, b, c) = (hash(index, d.seed), hash(index, d.seed + 1.0), hash(index, d.seed + 2.0));
        let u = (a + s * d.slide * (0.6 + 0.8 * c)).rem_euclid(1.0);
        let v = (b + s * d.fall * (0.6 + 0.8 * a)).rem_euclid(1.0);
        let wander = 0.02 * (s * (0.3 + 0.4 * c) + a * 6.28).sin();
        let edge = smoothstep(0.0, 0.15, u).min(smoothstep(1.0, 0.85, u)).min(smoothstep(0.0, 0.15, v)).min(smoothstep(1.0, 0.85, v));
        let twinkle = 0.55 + 0.45 * (s * (0.7 + 1.1 * b) + c * 6.28).sin();
        let [x, y, w, h] = d.area;
        out.push(sprite(format!("{}-{i}", d.prefix), d.cell, x + w * u + wander, y + h * v, d.size * (0.6 + 0.8 * c), d.alpha * edge * twinkle).into());
    }
}

/// `crossingDraws` for the grove's moth: it picks a side and a height each time and flaps across, fading at both ends.
pub fn moth(out: &mut Vec<Draw>, id: &str, t: f64, every: f64, alpha: f64) {
    const LASTS: f64 = 5200.0;
    const SEED: f64 = 121.0;
    let Some(o) = occurrence(t, every, LASTS, SEED) else { return };
    let (from, to) = if hash(o.index, SEED + 5.0) < 0.5 { (0.8, 0.2) } else { (0.2, 0.8) };
    let y0 = lerp(0.3, 0.55, hash(o.index, SEED + 6.0));
    let y1 = lerp(0.3, 0.55, hash(o.index, SEED + 7.0));
    let p = o.progress;
    let bob = 0.02 * (p * std::f64::consts::PI * 7.0 + o.index).sin();
    let fade = smoothstep(0.0, 0.12, p).min(smoothstep(1.0, 0.88, p));
    let frame = (p * LASTS / 1000.0 * 12.0).floor() as u32 % Cell::Moth.def().3;
    let mut s = sprite(id.into(), Cell::Moth, lerp(from, to, p), lerp(y0, y1, p) + bob, 0.028, alpha * fade);
    s.blend = Blend::Over;
    s.frame = frame;
    s.scale_x = if to < from { -1.0 } else { 1.0 };
    out.push(s.into());
}

pub struct Glints {
    pub prefix: &'static str,
    pub points: &'static [[f64; 2]],
    pub every: f64,
    pub lasts: f64,
    pub size: f64,
    pub alpha: f64,
    pub seed: f64,
    pub cell: Cell,
}

/// `glintDraws`: points that catch the light for a moment and let it go.
pub fn glints(out: &mut Vec<Draw>, g: Glints, t: f64) {
    for (i, [x, y]) in g.points.iter().enumerate() {
        let index = i as f64;
        let every = g.every * (0.7 + 0.6 * hash(index, g.seed + 3.0));
        let Some(o) = occurrence(t + hash(index, g.seed) * g.every, every, g.lasts, g.seed + index) else { continue };
        let swell = (o.progress * std::f64::consts::PI).sin();
        let mut s = sprite(format!("{}-{i}", g.prefix), g.cell, *x, *y, g.size * (0.6 + 0.4 * swell), g.alpha * swell);
        s.rotate = if o.index % 2.0 == 0.0 { 0.4 } else { -0.4 } * o.progress;
        out.push(s.into());
    }
}

/// `dripDraws`: a drop falls from each spot (x, top, floor), lands, and a ring spreads and is gone.
pub fn drips(out: &mut Vec<Draw>, prefix: &str, t: f64, every: f64, seed: f64, spots: &[[f64; 3]], alpha: f64) {
    const FALL_SHARE: f64 = 0.36;
    for (i, [x, top, floor]) in spots.iter().enumerate() {
        let index = i as f64;
        let Some(o) = occurrence(t + hash(index, seed) * every, every * (0.8 + 0.5 * hash(index, seed + 2.0)), 1500.0, seed + index * 3.0) else { continue };
        if o.progress < FALL_SHARE {
            // Slow off the stone, fast at the floor.
            let fall = o.progress / FALL_SHARE;
            out.push(sprite(format!("{prefix}-drop-{i}"), Cell::Drop, *x, lerp(*top, floor - 0.02, fall * fall), 0.045, alpha * smoothstep(0.0, 0.2, fall)).into());
        } else {
            let spread = (o.progress - FALL_SHARE) / (1.0 - FALL_SHARE);
            let mut s = sprite(format!("{prefix}-ripple-{i}"), Cell::Ripple, *x, *floor, 0.012 + 0.05 * spread, alpha * 0.8 * (1.0 - spread).powf(1.5));
            // A ring on the floor is seen edge-on: wide and flat.
            s.scale_x = 2.6;
            out.push(s.into());
        }
    }
}

/// What drifts up through a realm room on the heat (`SceneDriftTone`): embers, the grove's spores, the tide's bubbles.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DriftTone {
    Ember,
    Spore,
    Bubble,
}

/// One speck of `emberDrift.ts`, in the 1376 x 768 space it was laid out in.
#[derive(Clone, Debug)]
pub struct EmberMote {
    pub x: f64,
    pub y: f64,
    pub r: f64,
    pub rise: f64,
    pub sway: f64,
    /// Seconds per rise, and where in it the speck starts (0..1).
    pub duration: f64,
    pub phase: f64,
    /// A hot spark or a cinder.
    pub spark: bool,
}

/// `emberMoteCount` plus what the heat adds (`gameplaySceneFrame.ts`), halved on a phone.
pub fn ember_count(surge: f64, ash: f64, lean: bool) -> usize {
    let count = (44.0 + super::clock::js_round(surge.max(0.0) * 8.0)).min(90.0) + super::clock::js_round(ash * 14.0);
    (if lean { (count / 2.0).ceil() } else { count }) as usize
}

/// `buildEmberDrift`: the same specks for the same run.
pub fn build_ember_drift(seed: f64, count: usize) -> Vec<EmberMote> {
    let mut rng = md_core::rng::mulberry(seed.floor() as i64 as u32 ^ 0x5e_eda5);
    let (w, h) = (1376.0, 768.0);
    (0..count)
        .map(|_| {
            let spark = rng() < 0.6;
            let side = rng();
            let x = if side < 0.3 { w * (0.04 + rng() * 0.22) } else if side > 0.7 { w * (0.74 + rng() * 0.22) } else { w * (0.2 + rng() * 0.6) };
            EmberMote {
                x,
                y: h * (0.72 + rng() * 0.3),
                r: if spark { 5.0 + rng() * 6.0 } else { 4.0 + rng() * 5.0 },
                rise: h * (0.35 + rng() * 0.55),
                sway: w * (0.01 + rng() * 0.035) * if rng() < 0.5 { -1.0 } else { 1.0 },
                duration: 7.0 + rng() * 9.0,
                phase: rng(),
                spark,
            }
        })
        .collect()
}

/// The specks of `build_ember_drift` at a moment, stronger with `ash` (0..1).
pub fn ember_drift(out: &mut Vec<Draw>, motes: &[EmberMote], tone: DriftTone, ash: f64, t: f64) {
    let (hot, cold) = match tone {
        DriftTone::Ember => (Cell::DotEmber, Cell::DotCinder),
        DriftTone::Spore => (Cell::DotFirefly, Cell::DotSpore),
        DriftTone::Bubble => (Cell::Bubble, Cell::DotCyan),
    };
    let level = 0.7 + 0.3 * ash;
    for (i, m) in motes.iter().enumerate() {
        let ms = m.duration * 1000.0;
        let p = (t + m.phase * ms).rem_euclid(ms) / ms;
        let x = (m.x + keyframes(p, &[(0.0, 0.0), (0.5, m.sway), (1.0, -0.4 * m.sway)])) / 1376.0;
        let y = (m.y - m.rise * p) / 768.0;
        let size = m.r * if m.spark { 7.0 } else { 5.0 } / 768.0 * keyframes(p, &[(0.0, 1.0), (0.5, 0.9), (1.0, 0.5)]);
        let alpha = level * keyframes(p, &[(0.0, 0.0), (0.12, 0.95), (0.8, 0.6), (1.0, 0.0)]);
        let mut s = sprite(format!("drift-{i}"), if m.spark { hot } else { cold }, x, y, size, alpha);
        if !m.spark {
            s.blend = Blend::Screen;
        }
        out.push(s.into());
    }
}
