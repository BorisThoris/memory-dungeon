//! What comes down in a room (`realmRoomLife.ts`): things that fall and land on its floor, the rain and its splashes,
//! the storm's lightning. Nothing falls through a floor (AGENTS.md rule 3).

use super::ambient::{sprite, Cell};
use super::clock::*;
use super::draw::*;
use super::gold::FloorBand;
use super::life::{life_pace, storm_channels};
use std::f64::consts::PI;
use std::rc::Rc;

pub struct Landing {
    pub prefix: &'static str,
    pub cell: Cell,
    pub count: usize,
    pub floor: FloorBand,
    /// Where across the plate they come down.
    pub x: (f64, f64),
    pub from_y: f64,
    /// Seconds a near one falls, lies where it landed, and waits before it comes again.
    pub fall_s: f64,
    pub lie_s: f64,
    pub gap_s: f64,
    /// Plate widths a second it is carried sideways, and how far it sways.
    pub slide: f64,
    pub sway: f64,
    pub size: f64,
    pub alpha: f64,
    pub seed: f64,
    pub blend: Blend,
    /// Radians a second it turns as it falls (a leaf).
    pub tumble: f64,
    /// How flat it lies (1: as it fell).
    pub lie_scale_y: f64,
}

/// `landingDraws`: snow, leaves, cinders. Each falls to its own spot on the floor (a far one is smaller and has less
/// far to fall), lands, lies there going out, and comes again somewhere else. One draw per thing always, transparent
/// while it waits, so counts are counts.
pub fn landing(out: &mut Vec<Draw>, l: Landing, t: f64) {
    let s = t / 1000.0;
    let cycle = l.fall_s + l.lie_s + l.gap_s;
    for i in 0..l.count {
        let index = i as f64;
        let at = s + hash(index, l.seed) * cycle;
        let round = (at / cycle).floor();
        let local = at - round * cycle;
        let depth = hash(index * 31.0 + round, l.seed + 1.0);
        let x0 = l.x.0 + (l.x.1 - l.x.0) * hash(index * 17.0 + round, l.seed + 2.0);
        let land = l.floor.at(depth);
        let scale = 1.0 - 0.45 * depth;
        let fall = l.fall_s * (0.7 + 0.3 * ((land - l.from_y) / (l.floor.near - l.from_y).max(0.01)));
        let size = l.size * scale;
        let near = 0.75 + 0.25 * (1.0 - depth);
        let across = |local: f64| x0 + l.slide * local + l.sway * (local * 2.1 + index).sin() * (1.0 - 0.5 * depth);
        let turned = |local: f64| if l.tumble != 0.0 { l.tumble * local + index } else { 0.0 };
        let mut d = if local < fall {
            let p = local / fall;
            let mut d = sprite(format!("{}-{i}", l.prefix), l.cell, across(local), l.from_y + (land - l.from_y) * p - size / 2.0, size, l.alpha * smoothstep(0.0, 0.08, p) * near);
            d.rotate = turned(local);
            d
        } else {
            let since = local - fall;
            let lying = if l.lie_s > 0.0 && since < l.lie_s { 1.0 - since / l.lie_s } else { 0.0 };
            let mut d = sprite(format!("{}-{i}", l.prefix), l.cell, across(fall), land - size * l.lie_scale_y / 2.0, size, l.alpha * lying * near);
            d.scale_y = l.lie_scale_y;
            d.rotate = turned(fall);
            d
        };
        d.blend = l.blend;
        out.push(d.into());
    }
}

/// The wind: plate heights sideways per plate height of fall. Rain leans a little, it does not fly.
pub const RAIN_WIND: f64 = 0.08;
/// The most splash rings drawn at once.
const SPLASH_BUDGET: usize = 60;

pub struct Rain {
    pub prefix: &'static str,
    pub count: usize,
    pub floor: FloorBand,
    pub alpha: f64,
    pub seed: f64,
    /// Multiplies the fall speed.
    pub pace: f64,
    /// The droplets each splash throws up (off on a phone, which also draws fewer rings).
    pub crowns: bool,
}

/// `rainDraws`: each drop is a streak along its own velocity, long and bright near the camera, short and faint far off.
/// It strikes the floor at its depth, throws a crown of droplets on short arcs and leaves a ring on the wet stone.
/// The drops are three strokes (near, middle, far), however many there are.
pub fn rain(out: &mut Vec<Draw>, r: Rain, t: f64) {
    const FROM_Y: f64 = -0.12;
    const SPLASH_S: f64 = 0.34;
    const GRAVITY: f64 = 3.2;
    let s = t / 1000.0;
    let mut streaks: [Vec<[Point; 2]>; 3] = Default::default();
    let mut crowns: Vec<[Point; 2]> = Vec::new();
    let mut splashes: Vec<Draw> = Vec::new();
    let budget = if r.crowns { SPLASH_BUDGET } else { (SPLASH_BUDGET as f64 / 2.5).ceil() as usize };
    for i in 0..r.count {
        let index = i as f64;
        let depth = hash(index, r.seed);
        let band = if depth < 0.34 { 0 } else if depth < 0.67 { 1 } else { 2 };
        // A far drop covers less of the plate in the same time: it looks slower and shorter.
        let fall_s = (0.42 + 0.38 * depth) / r.pace;
        let cycle = fall_s + SPLASH_S + 0.1 + 0.2 * hash(index, r.seed + 3.0);
        let at = s + hash(index, r.seed + 1.0) * cycle;
        let round = (at / cycle).floor();
        let local = at - round * cycle;
        let land = r.floor.at(depth);
        let vy = (land - FROM_Y) / fall_s;
        let vx = RAIN_WIND * vy / PLATE_ASPECT;
        let x_land = 0.02 + 0.96 * hash(index * 31.0 + round, r.seed + 2.0);
        let near = 1.0 - depth;
        let length = 0.045 + 0.1 * near;
        if local < fall_s {
            let y = FROM_Y + vy * local;
            let x = x_land - vx * (fall_s - local);
            streaks[band].push([[x - vx * (length / vy), y - length], [x, y]]);
            continue;
        }
        let since = local - fall_s;
        if since >= SPLASH_S {
            continue;
        }
        let q = since / SPLASH_S;
        if splashes.len() < budget {
            let mut d = sprite(format!("splash-{}-{i}", r.prefix), Cell::Ripple, x_land, land, (0.01 + 0.038 * q) * (0.45 + 0.55 * near), (r.alpha * 1.6).min(1.0) * (1.0 - q).powf(1.4));
            d.scale_x = 2.8;
            splashes.push(d.into());
        }
        if !r.crowns || q > 0.6 {
            continue;
        }
        for bead in 0..3 {
            let bead = bead as f64;
            let spread = (bead - 1.0) * 0.9 + (hash(index * 7.0 + bead + round, r.seed + 5.0) - 0.5) * 0.5;
            let up = (0.18 + 0.12 * hash(index * 11.0 + bead + round, r.seed + 6.0)) * (0.4 + 0.6 * near);
            let away = 0.05 * spread * (0.4 + 0.6 * near);
            let x = x_land + away * since / PLATE_ASPECT;
            let y = land - (up * since - 0.5 * GRAVITY * since * since);
            if y > land {
                continue;
            }
            let dt = 0.018;
            let dvy = -up + GRAVITY * since;
            crowns.push([[x - away * dt / PLATE_ASPECT, y - dvy * dt], [x, y]]);
        }
    }
    for ((name, from, to), segments) in [("near", 0.0, 0.34), ("mid", 0.34, 0.67), ("far", 0.67, 1.0)].into_iter().zip(streaks) {
        let near = 1.0 - (from + to) / 2.0;
        out.push(Draw::Line(LineDraw {
            id: format!("{}-{name}", r.prefix),
            alpha: if segments.is_empty() { 0.0 } else { r.alpha * (0.55 + 0.45 * near) },
            blend: Blend::Lighter,
            strokes: Strokes::Segments(segments),
            color: [150, 165, 190],
            width: 0.0012 + 0.0028 * near,
        }));
    }
    out.append(&mut splashes);
    if !crowns.is_empty() {
        out.push(Draw::Line(LineDraw {
            id: format!("crown-{}", r.prefix),
            alpha: r.alpha * 0.9,
            blend: Blend::Screen,
            strokes: Strokes::Segments(crowns),
            color: [226, 236, 250],
            width: 0.0016,
        }));
    }
}

/// `lightningPath`: a jagged bolt. Each segment's midpoint is pushed aside by a seeded amount that shrinks with every
/// split, so a strike is the same bolt from its first frame to its last.
pub fn lightning_path(seed: f64, from: Point, to: Point, splits: usize, roughness: f64) -> Vec<Point> {
    let mut points = vec![from, to];
    let mut reach = roughness;
    for split in 0..splits {
        let mut next = vec![points[0]];
        for i in 1..points.len() {
            let ([ax, ay], [bx, by]) = (points[i - 1], points[i]);
            let (dx, dy) = (bx - ax, by - ay);
            let length = dx.hypot(dy);
            let length = if length == 0.0 { 1.0 } else { length };
            let push = (hash(seed * 7.0 + split as f64 * 131.0 + i as f64, 41.0) - 0.5) * 2.0 * reach;
            // Pushed across the segment, so the bolt zigzags rather than stretches.
            next.push([(ax + bx) / 2.0 - dy / length * push, (ay + by) / 2.0 + dx / length * push * 0.35]);
            next.push([bx, by]);
        }
        points = next;
        reach *= 0.52;
    }
    points
}

/// The storm room's rods, as painted.
pub const STORM_RODS: [[f64; 2]; 6] = [[0.035, 0.12], [0.27, 0.2], [0.405, 0.24], [0.595, 0.24], [0.73, 0.2], [0.965, 0.12]];

/// One strike's flicker: a stroke, a dip, a restrike and the long fade.
fn strike_flicker(p: f64) -> f64 {
    keyframes(p, &[(0.0, 0.0), (0.03, 1.0), (0.12, 0.2), (0.18, 0.95), (0.3, 0.45), (0.42, 0.75), (1.0, 0.0)])
}

/// Each channel strikes on its own clock.
fn strike_on(t: f64, depth: f64, channel: usize) -> Option<Occurrence> {
    let c = channel as f64;
    occurrence(t + c * 1733.0, (5600.0 + c * 900.0) / life_pace(depth), 700.0, 301.0 + c * 17.0)
}

fn sheet_on(t: f64, depth: f64) -> Option<Occurrence> {
    occurrence(t, 2300.0 / life_pace(depth), 380.0, 331.0)
}

/// `stormStrikeLevel`: how bright the lightning is now, 0..1 (the brightest channel).
pub fn strike_level(t: f64, depth: f64) -> f64 {
    (0..storm_channels(depth)).filter_map(|c| strike_on(t, depth, c)).map(|o| strike_flicker(o.progress)).fold(0.0, f64::max)
}

/// `stormSheetLevel`: the lightning inside the clouds, 0..1.
pub fn sheet_level(t: f64, depth: f64) -> f64 {
    sheet_on(t, depth).map_or(0.0, |o| (o.progress * PI).sin())
}

fn bolt(out: &mut Vec<Draw>, id: &str, points: Vec<Point>, level: f64, alpha: f64, width: f64) {
    let points: Rc<[Point]> = points.into();
    for (part, strength, color, wide) in
        [("-halo", 0.16, [0xb4, 0x8c, 0xff], 10.0), ("-glow", 0.38, [0xb4, 0x8c, 0xff], 5.0), ("-edge", 0.6, [0xcd, 0xb4, 0xff], 2.3), ("", 1.0, [0xf6, 0xf1, 0xff], 1.0)]
    {
        out.push(Draw::Line(LineDraw {
            id: format!("{id}{part}"),
            alpha: level * strength * alpha,
            blend: Blend::Screen,
            strokes: Strokes::Path(points.clone()),
            color,
            width: width * wide,
        }));
    }
}

/// `stormStrikeDraws`: lightning down out of the clouds onto a rod or the horizon, branching, with the sky and the
/// ground lit by it; more channels the deeper the chain.
pub fn strikes(out: &mut Vec<Draw>, t: f64, depth: f64, alpha: f64) {
    for channel in 0..storm_channels(depth) {
        let Some(strike) = strike_on(t, depth, channel) else { continue };
        let level = strike_flicker(strike.progress);
        if level <= 0.01 {
            continue;
        }
        let seed = strike.index * 13.0 + channel as f64 * 101.0;
        let on_rod = hash(seed, 302.0) < 0.6;
        let rod = STORM_RODS[(hash(seed, 303.0) * STORM_RODS.len() as f64) as usize];
        let to = if on_rod { rod } else { [0.15 + 0.7 * hash(seed, 304.0), 0.4 + 0.04 * hash(seed, 305.0)] };
        let from = [to[0] + (hash(seed, 306.0) - 0.5) * 0.3, -0.02];
        let main = lightning_path(seed, from, to, 6, 0.1);
        let tag = format!("storm-bolt-{channel}");
        bolt(out, &tag, main.clone(), level, alpha, 0.0032);
        // Two thinner branches that die out before they reach anything.
        for branch in 0..2 {
            let b = branch as f64;
            let at = main[(main.len() as f64 * (0.3 + 0.3 * hash(seed, 310.0 + b))).floor() as usize];
            let end = [at[0] + (hash(seed, 312.0 + b) - 0.5) * 0.18, at[1] + 0.06 + 0.1 * hash(seed, 314.0 + b)];
            bolt(out, &format!("{tag}-branch-{branch}"), lightning_path(seed + 50.0 + b, at, end, 4, 0.05), level * 0.7, alpha, 0.0016);
        }
        out.push(Draw::Glow(GlowDraw {
            id: format!("{tag}-sky"),
            alpha: level * 0.75 * alpha,
            blend: Blend::Screen,
            cx: from[0],
            cy: 0.1,
            rx: 0.5,
            ry: 0.35,
            color: [214, 190, 255],
            stops: [0.55, 0.0, 0.0],
            mid: 0.7,
        }));
        out.push(Draw::Glow(GlowDraw {
            id: format!("{tag}-ground"),
            alpha: level * 0.6 * alpha,
            blend: Blend::Screen,
            cx: to[0],
            cy: to[1].max(0.5),
            rx: 0.3,
            ry: 0.18,
            color: [225, 205, 255],
            stops: [0.5, 0.25, 0.0],
            mid: 0.5,
        }));
        if on_rod {
            // The rod it struck holds the charge and lets it go.
            let after = (1.0 - strike.progress * 1.3).max(0.0);
            out.push(sprite(format!("{tag}-rod"), Cell::HaloCool, rod[0], rod[1], 0.12, (0.4 + 0.6 * level) * after * alpha).into());
        }
    }
    // Sheet lightning: no bolt, a cloud lit from within, often.
    if let Some(sheet) = sheet_on(t, depth) {
        out.push(Draw::Glow(GlowDraw {
            id: "storm-sheet".into(),
            alpha: (sheet.progress * PI).sin() * 0.45 * alpha,
            blend: Blend::Screen,
            cx: 0.1 + 0.8 * hash(sheet.index, 332.0),
            cy: 0.08 + 0.12 * hash(sheet.index, 333.0),
            rx: 0.22,
            ry: 0.12,
            color: [190, 160, 255],
            stops: [0.5, 0.25, 0.0],
            mid: 0.5,
        }));
    }
}
