//! `goldRain.ts` and the pile in `GameplayScene.tsx`: gold that falls, lands and stays. A payout's coins fall under
//! gravity, tumble, bounce lower each time, spin down and lie flat in the floor's perspective for as long as the run
//! stays in that room; the next payout piles on the last. On water they splash and sink to a glint.

use super::ambient::{sprite, Cell};
use super::clock::{hash, occurrence};
use super::draw::*;
use md_core::rng::{hash_string_to_seed, mulberry};
use std::f64::consts::PI;

/// The most coins one payout throws, payouts a room keeps, and coins it shows.
pub const MAX_COINS: usize = 90;
pub const PILE_SLOTS: usize = 24;
pub const PILE_MAX_COINS: usize = 240;
/// Frames in the baked coin's turn (`gold-coin-v1-sprites.json`): face-on through its edge to its back.
pub const COIN_FRAMES: u32 = 24;
/// The baked coin fills this much of its frame.
const COIN_FILL: f64 = 0.86;
/// A coin's radius at the near edge of the floor, in plate heights.
const COIN_RADIUS: f64 = 0.03;
/// Near-floor plate heights a second squared.
const GRAVITY: f64 = 4.2;
/// How much of its speed a coin keeps off the stone.
const RESTITUTION: f64 = 0.3;
const SIM_HZ: usize = 240;
const SAMPLE_HZ: usize = 60;

/// A painted floor: its far and near edges, the horizon (the camera's eye level) and the focal length, in plate
/// heights. A thing on the floor is smaller the nearer its foot is to the horizon.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FloorBand {
    pub far: f64,
    pub near: f64,
    pub horizon: f64,
    pub focal: f64,
}

impl FloorBand {
    /// The height on the plate of a spot `depth` into the floor (0 near .. 1 far).
    pub fn at(&self, depth: f64) -> f64 {
        self.near + (self.far - self.near) * depth
    }
    /// `floorForeshortening`: a flat disc's height over its width at plate height `y`.
    pub fn foreshortening(&self, y: f64) -> f64 {
        ((y - self.horizon) / self.focal).clamp(0.05, 0.9)
    }
    /// `floorScale`: how big a thing at plate height `y` is, against one at the near edge.
    pub fn scale(&self, y: f64) -> f64 {
        ((y - self.horizon) / (self.near - self.horizon).max(0.05)).max(0.12)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Coin {
    /// Across the plate, percent.
    pub x: f64,
    /// Seconds after the payout it starts to fall.
    pub delay: f64,
    /// 0 is the near edge of the floor, 1 the far edge.
    pub depth: f64,
    /// Seeds its tumble.
    pub phase: f64,
}

/// `buildGoldRain`: the same payout rains the same coins, the far ones first.
pub fn build_rain(key: &str, coins: f64) -> Vec<Coin> {
    let mut rng = mulberry(hash_string_to_seed(&format!("gold-rain:{key}")));
    let count = super::clock::js_round(coins).clamp(0.0, MAX_COINS as f64) as usize;
    let mut out: Vec<Coin> = (0..count)
        .map(|_| {
            let depth = rng();
            let x = 4.0 + rng() * 92.0;
            let delay = rng() * 0.9;
            // The TS also draws a duration and a spin here; the flight below replaced both, but the draws keep the
            // stream in step.
            for _ in 0..3 {
                rng();
            }
            Coin { x, delay, depth, phase: rng() }
        })
        .collect();
    out.sort_by(|a, b| b.depth.total_cmp(&a.depth));
    out
}

/// Where a coin is at one moment: across (plate widths), depth, height above the floor, the tilt of its face from flat
/// and that tilt's bearing.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pose {
    pub x: f64,
    pub depth: f64,
    pub height: f64,
    pub tilt: f64,
    pub bearing: f64,
    /// It has come to rest.
    pub still: bool,
}

/// `goldCoinPath`: one coin's flight, worked out once.
#[derive(Clone, Debug)]
pub struct CoinPath {
    /// Seconds from the start of the fall to the first strike, and to lying still.
    pub land_s: f64,
    pub rest_s: f64,
    samples: Vec<[f32; 5]>,
}

fn rand(c: &Coin, salt: f64) -> f64 {
    super::clock::fract(((c.x * 12.9898 + c.depth * 78.233 + c.phase * 37.719 + salt * 4.1414) * 43758.5453).sin())
}

impl CoinPath {
    pub fn new(coin: &Coin, band: &FloorBand) -> CoinPath {
        let floor = band.at(coin.depth);
        // From just above the top of the plate, in near-floor units at the coin's own depth.
        let mut h = (floor + 0.08) / band.scale(floor);
        let mut x = coin.x / 100.0;
        let mut depth = coin.depth;
        let mut vh = 0.0f64;
        let mut vx = (rand(coin, 1.0) - 0.5) * 0.05;
        let mut vd = (rand(coin, 2.0) - 0.5) * 0.06;
        let mut tilt = rand(coin, 3.0) * PI * 2.0;
        let mut spin = if rand(coin, 4.0) > 0.5 { 1.0 } else { -1.0 } * (7.0 + 8.0 * rand(coin, 5.0));
        let mut bearing = rand(coin, 6.0) * PI * 2.0;
        let mut bearing_rate = (rand(coin, 7.0) - 0.5) * 1.5;
        let (mut land_s, mut rest_s) = (None, None);
        // When it stopped leaving the floor, and its tilt then.
        let mut settling: Option<(f64, f64)> = None;
        let mut samples: Vec<[f32; 5]> = Vec::new();
        let dt = 1.0 / SIM_HZ as f64;
        let sample = |x: f64, depth: f64, h: f64, tilt: f64, bearing: f64| [x as f32, depth as f32, h as f32, tilt as f32, bearing as f32];
        for step in 0..SIM_HZ * 6 {
            let time = step as f64 * dt;
            if step % (SIM_HZ / SAMPLE_HZ) == 0 {
                samples.push(sample(x, depth, h, tilt, bearing));
            }
            if rest_s.is_some() {
                break;
            }
            if let Some((since, from)) = settling {
                // Spinning down: the tilt sinks and the wobble round it quickens (Euler's disk).
                let since = time - since;
                tilt = from * (-since / 0.22).exp();
                bearing += (5.0 + 3.0 / tilt.max(0.002).sqrt()).min(45.0) * dt;
                h = COIN_RADIUS * tilt.sin();
                x += vx * (-since / 0.2).exp() * dt;
                if tilt < 0.004 {
                    tilt = 0.0;
                    h = 0.0;
                    rest_s = Some(time);
                    samples.push(sample(x, depth, h, tilt, bearing));
                }
                continue;
            }
            vh -= GRAVITY * dt;
            h += vh * dt;
            x += vx * dt;
            depth = (depth + vd * dt).clamp(0.0, 1.0);
            tilt += spin * dt;
            bearing += bearing_rate * dt;
            // Its lowest point is its rim, as far below its centre as its tilt stands it up.
            let reach = COIN_RADIUS * tilt.sin().abs();
            if h - reach <= 0.0 && vh < 0.0 {
                land_s.get_or_insert(time);
                h = reach;
                let impact = -vh;
                vh = impact * RESTITUTION;
                spin = spin * 0.45 + (rand(coin, 10.0 + step as f64) - 0.5) * 18.0 * impact;
                vx *= 0.6;
                vd *= 0.6;
                bearing_rate += (rand(coin, 20.0 + step as f64) - 0.5) * 3.0;
                // Too little to leave the floor: it is down, on whatever side it fell.
                if vh < 0.22 {
                    tilt = tilt.cos().abs().acos();
                    settling = Some((time, tilt));
                }
            }
        }
        let end = samples.len() as f64 / SAMPLE_HZ as f64;
        CoinPath { land_s: land_s.unwrap_or(end), rest_s: rest_s.unwrap_or(end), samples }
    }

    /// `goldCoinPose`: where the coin is `seconds` into its flight; infinity is lying where it came to rest.
    pub fn pose(&self, seconds: f64) -> Pose {
        let last = self.samples.len() - 1;
        let at = if seconds.is_finite() { seconds.max(0.0) * SAMPLE_HZ as f64 } else { last as f64 };
        let i = (at.floor() as usize).min(last);
        let j = (i + 1).min(last);
        let f = (at - i as f64).min(1.0);
        let lerp = |k: usize| {
            let (a, b) = (self.samples[i][k] as f64, self.samples[j][k] as f64);
            a + (b - a) * f
        };
        Pose { x: lerp(0), depth: lerp(1), height: lerp(2).max(0.0), tilt: lerp(3), bearing: lerp(4), still: !seconds.is_finite() || seconds >= self.rest_s }
    }
}

/// How the coin looks from the camera (`goldCoinView`): how far through its turn it is (0 face-on, 0.5 edge-on, 1 its
/// back), how far to rotate it, and the floor's foreshortening under it.
pub fn coin_view(pose: &Pose, band: &FloorBand) -> (f64, f64, f64) {
    let sin_a = band.foreshortening(band.at(pose.depth));
    let cos_a = (1.0 - sin_a * sin_a).sqrt();
    let nx = pose.tilt.sin() * pose.bearing.sin();
    let ny = pose.tilt.cos();
    let nz = pose.tilt.sin() * pose.bearing.cos();
    let turn = (ny * sin_a + nz * cos_a).clamp(-1.0, 1.0).acos() / PI;
    let sy = ny * cos_a - nz * sin_a;
    let rotate = if nx.hypot(sy) < 1e-4 { 0.0 } else { -nx.atan2(sy) };
    (turn, rotate, sin_a)
}

/// `goldCoinDraws`: one coin `seconds` after it began to fall, with its shadow, its splash on water, and the glint it
/// catches lying there. `room_t` is the room's clock, or none when nothing moves.
#[allow(clippy::too_many_arguments)]
pub fn coin_draws(out: &mut Vec<Draw>, path: &CoinPath, id: usize, seconds: f64, lean: bool, band: &FloorBand, water: bool, room_t: Option<f64>) {
    if seconds <= 0.0 {
        return;
    }
    let pose = path.pose(if water { seconds.min(path.land_s) } else { seconds });
    let floor = band.at(pose.depth);
    let scale = band.scale(floor);
    let radius = COIN_RADIUS * scale;
    let (turn, rotate, foreshortening) = coin_view(&pose, band);
    let frame = (super::clock::js_round(turn * (COIN_FRAMES - 1) as f64) as u32).min(COIN_FRAMES - 1);
    let (x, y) = (pose.x, floor - pose.height * scale);
    let side = 2.0 * radius / COIN_FILL;
    let body = |alpha: f64, dy: f64| {
        let mut d = ImageDraw::plate(format!("coin-{id}"), Source::Coin, alpha, Blend::Over);
        d.rect = RectF { x: x - side / 2.0 / PLATE_ASPECT, y: y + dy - side / 2.0, w: side / PLATE_ASPECT, h: side };
        d.frame = (frame, COIN_FRAMES);
        d.rotate = rotate;
        d.depth = 1.0;
        Draw::Image(d)
    };
    if water && seconds.is_finite() && seconds >= path.land_s {
        // A ring spreads where it went in, two drops jump, and it sinks to a glint.
        let under = seconds - path.land_s;
        if under < 0.9 {
            let mut s = sprite(format!("coin-{id}-splash"), Cell::Ripple, x, floor, (0.012 + 0.05 * (under / 0.9)) * scale, 0.8 * (1.0 - under / 0.9).powf(1.5));
            s.scale_x = 2.6;
            out.push(s.into());
        }
        if under < 0.4 && !lean {
            let q = under / 0.4;
            for (side, dir) in [("l", -1.0), ("r", 1.0)] {
                let at = (x + dir * radius * 1.2 * q / PLATE_ASPECT, floor - 0.035 * scale * 4.0 * q * (1.0 - q));
                out.push(sprite(format!("coin-{id}-spray-{side}"), Cell::Drop, at.0, at.1, 0.02 * scale, 0.7 * (1.0 - q)).into());
            }
        }
        let sunk = (under / 1.4).min(1.0);
        out.push(body(1.0 - 0.72 * sunk, 0.01 * sunk * scale));
        return;
    }
    if !lean {
        // Its shadow: wide and faint while it is high, tight and dark as it comes down onto it.
        let lift = pose.height * scale;
        out.push(Draw::Glow(GlowDraw {
            id: format!("coinshadow-{id}"),
            alpha: 0.7 / (1.0 + 14.0 * lift),
            blend: Blend::Over,
            cx: x,
            cy: floor + radius * foreshortening * 0.15,
            rx: radius * (1.05 + 2.5 * lift) / PLATE_ASPECT,
            ry: radius * foreshortening * (1.1 + 2.5 * lift),
            color: [10, 6, 2],
            stops: [0.75, 0.35, 0.0],
            mid: 0.6,
        }));
    }
    out.push(body(1.0, 0.0));
    let index = id as f64;
    if let Some(glint) = room_t.filter(|_| pose.still).and_then(|t| occurrence(t + index * 977.0, 6000.0 + 3000.0 * hash(index, 5.0), 700.0, 211.0 + index)) {
        let swell = (glint.progress * PI).sin();
        let at = (x - radius * 0.4 / PLATE_ASPECT, y - radius * foreshortening * 0.3);
        out.push(sprite(format!("coin-{id}-glint"), Cell::Glint, at.0, at.1, radius * 2.4 * (0.6 + 0.4 * swell), 0.85 * swell).into());
    }
}

/// One payout lying in the room, in the slot its clock runs in.
#[derive(Clone, Debug, PartialEq)]
pub struct Shower {
    pub key: String,
    pub coins: f64,
    pub slot: usize,
}

/// The gold on the floor of the room the run is in, oldest payout first.
#[derive(Clone, Debug, Default)]
pub struct GoldPile {
    room: String,
    pub showers: Vec<Shower>,
}

impl GoldPile {
    /// Tells the pile which room the run is in; the gold is swept when that changes.
    pub fn enter(&mut self, room: &str) {
        if self.room != room {
            *self = GoldPile { room: room.into(), showers: Vec::new() };
        }
    }

    /// A payout; the same key pays once. A full pile gives the oldest payout's slot to the new one.
    pub fn pay(&mut self, key: &str, coins: f64) {
        if coins <= 0.0 || self.showers.iter().any(|s| s.key == key) {
            return;
        }
        let slot = if self.showers.len() >= PILE_SLOTS { self.showers.remove(0).slot } else { self.showers.len() };
        self.showers.push(Shower { key: key.into(), coins, slot });
    }
}

/// Every payout's coins and their flights, worked out once per floor they fall on.
#[derive(Default)]
pub struct GoldCache {
    laid: Vec<Laid>,
}

struct Laid {
    key: String,
    coins: f64,
    band: FloorBand,
    flights: Vec<(Coin, CoinPath)>,
}

impl GoldCache {
    fn flights(&mut self, key: &str, coins: f64, band: FloorBand) -> usize {
        if let Some(i) = self.laid.iter().position(|l| l.coins == coins && l.band == band && l.key == key) {
            return i;
        }
        if self.laid.len() > 64 {
            self.laid.clear();
        }
        let flights = build_rain(key, coins).into_iter().map(|c| (c, CoinPath::new(&c, &band))).collect();
        self.laid.push(Laid { key: key.into(), coins, band, flights });
        self.laid.len() - 1
    }

    /// The whole pile at a moment. `since` is each payout's age in ms (infinity: found lying there), in `showers`'
    /// order. The newest gold comes first against the budget; far coins are drawn first.
    #[allow(clippy::too_many_arguments)]
    pub fn draws(&mut self, out: &mut Vec<Draw>, showers: &[Shower], since: &[f64], band: FloorBand, water: bool, lean: bool, still: bool, room_t: f64) {
        let mut budget = if lean { PILE_MAX_COINS.div_ceil(2) } else { PILE_MAX_COINS };
        // Lays out every payout first: a layout can clear the cache.
        let keys: Vec<f64> = showers.iter().map(|s| if lean { (s.coins / 2.0).ceil() } else { s.coins }).collect();
        for (shower, coins) in showers.iter().zip(&keys) {
            self.flights(&shower.key, *coins, band);
        }
        let mut shown: Vec<(usize, usize, f64, usize)> = Vec::new();
        for ((shower, coins), since) in showers.iter().zip(&keys).zip(since).rev() {
            let laid = self.flights(&shower.key, *coins, band);
            for (i, (coin, _)) in self.laid[laid].flights.iter().take(budget).enumerate() {
                let seconds = if still { f64::INFINITY } else { since / 1000.0 - coin.delay };
                shown.push((laid, i, seconds, shower.slot * MAX_COINS + i));
            }
            budget -= budget.min(self.laid[laid].flights.len());
        }
        shown.sort_by(|a, b| self.laid[b.0].flights[b.1].0.depth.total_cmp(&self.laid[a.0].flights[a.1].0.depth));
        for (laid, i, seconds, id) in shown {
            coin_draws(out, &self.laid[laid].flights[i].1, id, seconds, lean, &band, water, (!still).then_some(room_t));
        }
    }
}
