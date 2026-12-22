//! `sceneClock.ts`: time for a painted room. A frame is a pure function of its input and this clock; the clock is the
//! only thing that remembers: how far an eased value has got (`smooth`), when a keyed beat began (`since`) and how
//! long a loop whose rate changes has run (`phase`).

use std::collections::{HashMap, HashSet};

/// A frame longer than this was a sleeping window, not a slow frame: time does not jump over it.
pub const MAX_STEP_MS: f64 = 250.0;

pub trait Clock {
    /// Milliseconds since the room mounted.
    fn t(&self) -> f64;
    /// `target`, approached over about `ms` milliseconds. The first reading of a key is the target itself.
    fn smooth(&mut self, key: &str, target: f64, ms: f64) -> f64;
    /// Milliseconds since `value` last changed. Infinity when it has not changed since the room first saw it (a restore
    /// replays nothing), when it is `None`, and under reduced motion.
    fn since(&mut self, key: &str, value: Option<&str>) -> f64;
    /// Milliseconds a loop has run, advancing `rate` per millisecond.
    fn phase(&mut self, key: &str, rate: f64) -> f64;
}

/// The clock of a room in play (`createSceneClock`): `frame` moves it on, then the frame reads it.
#[derive(Default)]
pub struct SceneClock {
    last: Option<f64>,
    elapsed: f64,
    dt: f64,
    still: bool,
    smoothed: HashMap<String, f64>,
    beats: HashMap<String, (Option<String>, f64)>,
    phases: HashMap<String, f64>,
    /// Each key moves once a frame, however often it is read.
    moved: HashSet<String>,
}

impl SceneClock {
    pub fn frame(&mut self, now: f64, still: bool) -> &mut Self {
        let last = self.last.unwrap_or(now);
        self.dt = if still { 0.0 } else { (now - last).clamp(0.0, MAX_STEP_MS) };
        self.last = Some(now);
        self.elapsed += self.dt;
        self.still = still;
        self.moved.clear();
        self
    }
}

impl Clock for SceneClock {
    fn t(&self) -> f64 {
        if self.still { 0.0 } else { self.elapsed }
    }

    fn smooth(&mut self, key: &str, target: f64, ms: f64) -> f64 {
        let safe = if target.is_finite() { target } else { 0.0 };
        let current = match self.smoothed.get(key) {
            Some(v) if !self.still && ms > 0.0 => *v,
            _ => {
                self.smoothed.insert(key.into(), safe);
                return safe;
            }
        };
        if !self.moved.insert(key.into()) {
            return current;
        }
        // An exponential approach, within two percent of the target after `ms`.
        let next = current + (safe - current) * (1.0 - (-4.0 * self.dt / ms).exp());
        let settled = if (safe - next).abs() < 0.0005 { safe } else { next };
        self.smoothed.insert(key.into(), settled);
        settled
    }

    fn since(&mut self, key: &str, value: Option<&str>) -> f64 {
        let Some(beat) = self.beats.get_mut(key) else {
            self.beats.insert(key.into(), (value.map(str::to_string), f64::NEG_INFINITY));
            return f64::INFINITY;
        };
        if beat.0.as_deref() != value {
            *beat = (value.map(str::to_string), self.elapsed);
        }
        if self.still || value.is_none() {
            return f64::INFINITY;
        }
        self.elapsed - beat.1
    }

    fn phase(&mut self, key: &str, rate: f64) -> f64 {
        let moved = self.moved.insert(format!("phase:{key}"));
        let phase = self.phases.entry(key.into()).or_insert(0.0);
        if moved {
            *phase += self.dt * if rate.is_finite() { rate } else { 1.0 };
        }
        *phase
    }
}

/// A clock held at one moment with nothing remembered (`fixedSceneClock`), for tests and fixed-moment screenshots.
#[derive(Clone, Debug, Default)]
pub struct FixedClock {
    pub t: f64,
    pub still: bool,
    /// How long ago a keyed beat began; a key not here never began.
    pub since: HashMap<String, f64>,
}

impl FixedClock {
    pub fn at(t: f64) -> Self {
        FixedClock { t, ..Default::default() }
    }
}

impl Clock for FixedClock {
    fn t(&self) -> f64 {
        if self.still { 0.0 } else { self.t }
    }
    fn smooth(&mut self, _: &str, target: f64, _: f64) -> f64 {
        if target.is_finite() { target } else { 0.0 }
    }
    fn since(&mut self, key: &str, value: Option<&str>) -> f64 {
        if self.still || value.is_none() { f64::INFINITY } else { self.since.get(key).copied().unwrap_or(f64::INFINITY) }
    }
    fn phase(&mut self, _: &str, rate: f64) -> f64 {
        if self.still { 0.0 } else { self.t * rate }
    }
}

pub fn fract(v: f64) -> f64 {
    v - v.floor()
}

/// `sceneHash`: a repeatable number in 0..1 from two integers.
pub fn hash(a: f64, b: f64) -> f64 {
    fract((a * 127.1 + b * 311.7 + 74.7).sin() * 43758.5453123)
}

/// `sceneBreath`: 0..1..0 over a loop of `period` ms.
pub fn breath(t: f64, period: f64) -> f64 {
    0.5 - 0.5 * (2.0 * std::f64::consts::PI * (t / period)).cos()
}

/// `sceneSmoothstep`; `edge0` may be above `edge1` (it then falls).
pub fn smoothstep(edge0: f64, edge1: f64, value: f64) -> f64 {
    let span = if edge1 == edge0 { 1.0 } else { edge1 - edge0 };
    let x = ((value - edge0) / span).clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

pub struct Occurrence {
    /// Which time round this is.
    pub index: f64,
    /// 0..1 through the event.
    pub progress: f64,
}

/// `sceneOccurrence`: something that happens now and then. Time is cut into slots of `every` ms; in each the event
/// starts where the slot's number puts it and runs `lasts` ms. A function of `t` alone.
pub fn occurrence(t: f64, every: f64, lasts: f64, seed: f64) -> Option<Occurrence> {
    if !(every > lasts) || t < 0.0 {
        return None;
    }
    let index = (t / every).floor();
    let elapsed = t - (index * every + hash(index, seed) * (every - lasts));
    (0.0..lasts).contains(&elapsed).then(|| Occurrence { index, progress: elapsed / lasts })
}

/// `sceneKeyframes`: piecewise-linear through `(at, value)` points, held at both ends.
pub fn keyframes(progress: f64, points: &[(f64, f64)]) -> f64 {
    let (Some(first), Some(last)) = (points.first(), points.last()) else { return 0.0 };
    if progress <= first.0 {
        return first.1;
    }
    for pair in points.windows(2) {
        let ((a, va), (b, vb)) = (pair[0], pair[1]);
        if progress <= b {
            let span = if b == a { 1.0 } else { b - a };
            return va + (vb - va) * ((progress - a) / span);
        }
    }
    last.1
}

/// JavaScript's `Math.round`: halves go up.
pub fn js_round(v: f64) -> f64 {
    (v + 0.5).floor()
}

/// `comboDepth`: how deep a combo is, unbounded, rising with every link.
pub fn combo_depth(combo: f64) -> f64 {
    (1.0 + if combo.is_finite() { combo.floor().max(0.0) } else { 0.0 } / 6.0).log2()
}

/// `comboSoftCap`: a budgeted share of the depth. It nears `ceiling`, never reaches it and never stops rising.
pub fn combo_soft_cap(depth: f64, ceiling: f64) -> f64 {
    ceiling * (1.0 - (-depth.max(0.0) / ceiling).exp())
}

/// `comboHeat`: 0..1, level by about forty links.
pub fn combo_heat(combo: f64) -> f64 {
    1.0 - (-combo.max(0.0).floor() / 12.0).exp()
}

/// `comboSurge`: the climb past Legendary (25 links), unbounded.
pub fn combo_surge(combo: f64) -> f64 {
    let ascension = if combo < 25.0 { 0.0 } else { ((combo.floor() - 25.0) / 25.0).floor() + 1.0 };
    if ascension <= 1.0 { 0.0 } else { ascension.log2() }
}
