//! How cards move: dealt in, gliding to a new cell, flinching at a miss, leaving in waves, thrown by a meteor; and the
//! sparks and lights that go with it. Only pictures: the rules have already moved on, and presses use the card's place.

use super::rgba;
use md_render::cards::{CardInstance, CARD_H, CARD_W, KIND_BOX, KIND_DIAMOND, KIND_LIGHT};
use md_render::layout::CardPlace;

const GLIDE_MS: f32 = 380.0;
const DEAL_MS: f32 = 320.0;
/// The whole deal starts within this, however many cards.
const DEAL_SPREAD_MS: f32 = 520.0;
const FLINCH_MS: f32 = 360.0;
const POP_MS: f32 = 300.0;
const LEAVE_MS: f32 = 380.0;
/// Between one wave of a chain and the next.
const WAVE_MS: f32 = 95.0;
/// `meteorImpactMotion.ts`: the fall, the ripple's step and end, how far a card is thrown (card units).
pub const METEOR_FALL_MS: f32 = 260.0;
const RIPPLE_STEP_MS: f32 = 50.0;
const RIPPLE_MOST_MS: f32 = 450.0;
const THROW: f32 = 0.34;
const MOST_SPARKS: usize = 600;

fn ease(t: f32) -> f32 {
    1.0 - (1.0 - t.clamp(0.0, 1.0)).powi(3)
}

#[derive(Clone, Copy, Debug)]
struct Leave {
    wait: f32,
    age: f32,
    away: (f32, f32),
}

/// One card's movement; every clock counts down in ms.
#[derive(Clone, Debug, Default)]
pub struct Motion {
    from: (f32, f32),
    glide: f32,
    deal_wait: f32,
    deal: f32,
    deal_from: (f32, f32),
    flinch: f32,
    pop: f32,
    leave: Option<Leave>,
}

/// How a card is drawn right now.
#[derive(Clone, Copy, Debug, Default)]
pub struct Pose {
    pub center: [f32; 2],
    pub size: [f32; 2],
    pub tilt: f32,
    pub lift: f32,
    pub pitch: f32,
    pub alpha: f32,
    /// 0..1 of a miss's red.
    pub hurt: f32,
}

impl Motion {
    /// Glides from where it is shown now to its new place.
    pub fn glide(&mut self, from: (f32, f32), to: &CardPlace) {
        let by = (from.0 - to.cx, from.1 - to.cy);
        if by.0.hypot(by.1) > 1.0 {
            self.from = by;
            self.glide = GLIDE_MS;
        }
    }

    /// Dealt from `deck` as the `index`th of `count` cards.
    pub fn deal(&mut self, deck: (f32, f32), place: &CardPlace, index: usize, count: usize) {
        self.deal_from = (deck.0 - place.cx, deck.1 - place.cy);
        self.deal_wait = index as f32 * (DEAL_SPREAD_MS / count.max(1) as f32).min(26.0);
        self.deal = DEAL_MS;
    }

    pub fn flinch(&mut self) {
        self.flinch = FLINCH_MS;
    }

    pub fn pop(&mut self) {
        self.pop = POP_MS;
    }

    /// Taken off the board; returns how long it waits first. `strike` is its way from a meteor's crater, in cells.
    pub fn leave(&mut self, wave: f32, strike: Option<(f32, f32)>) -> f32 {
        let (wait, away) = match strike {
            Some((x, y)) => {
                let far = x.hypot(y);
                let unit = if far < 1e-6 { (0.0, 0.0) } else { (x / far, y / far) };
                (METEOR_FALL_MS + (far * RIPPLE_STEP_MS).min(RIPPLE_MOST_MS), unit)
            }
            None => (wave.min(24.0) * WAVE_MS, (0.0, 0.0)),
        };
        self.leave = Some(Leave { wait, age: 0.0, away });
        wait
    }

    /// Everything where it belongs, at once.
    pub fn settle(&mut self) {
        *self = Motion::default();
    }

    pub fn step(&mut self, dt: f32) {
        let down = |clock: &mut f32| *clock = (*clock - dt).max(0.0);
        down(&mut self.glide);
        down(&mut self.flinch);
        down(&mut self.pop);
        if self.deal_wait > 0.0 {
            down(&mut self.deal_wait);
        } else {
            down(&mut self.deal);
        }
        if let Some(leave) = self.leave.as_mut() {
            if leave.wait > 0.0 {
                leave.wait -= dt;
            } else {
                leave.age += dt;
                if leave.age >= LEAVE_MS {
                    self.leave = None;
                }
            }
        }
    }

    pub fn leaving(&self) -> bool {
        self.leave.is_some()
    }

    pub fn busy(&self) -> bool {
        self.glide > 0.0 || self.deal > 0.0 || self.flinch > 0.0 || self.pop > 0.0 || self.leave.is_some()
    }

    pub fn pose(&self, place: &CardPlace) -> Pose {
        let mut p = Pose { center: [place.cx, place.cy], size: [place.w, place.h], tilt: place.tilt, alpha: 1.0, ..Default::default() };
        if !self.busy() {
            return p;
        }
        if self.glide > 0.0 {
            let t = 1.0 - self.glide / GLIDE_MS;
            let left = 1.0 - ease(t);
            p.center[0] += self.from.0 * left;
            p.center[1] += self.from.1 * left;
            p.lift += 0.12 * (t * std::f32::consts::PI).sin();
        }
        if self.deal > 0.0 {
            let t = 1.0 - self.deal / DEAL_MS;
            let left = 1.0 - ease(t);
            p.center[0] += self.deal_from.0 * left;
            p.center[1] += self.deal_from.1 * left;
            p.tilt += 0.5 * left * if self.deal_from.0 < 0.0 { 1.0 } else { -1.0 };
            p.pitch = 0.7 * left;
            p.alpha *= if self.deal_wait > 0.0 { 0.0 } else { (t * 4.0).min(1.0) };
        }
        if self.flinch > 0.0 {
            let left = self.flinch / FLINCH_MS;
            p.center[0] += (left * 22.0).sin() * 0.07 * place.w * left;
            p.hurt = left.min(1.0);
        }
        if self.pop > 0.0 {
            p.lift += 0.14 * ((self.pop / POP_MS) * std::f32::consts::PI).sin();
        }
        if let Some(leave) = self.leave {
            let t = (leave.age / LEAVE_MS).clamp(0.0, 1.0);
            let out = 1.0 - (1.0 - t) * (1.0 - t);
            let unit = place.w / CARD_W;
            p.center[0] += leave.away.0 * THROW * out * unit;
            p.center[1] += leave.away.1 * THROW * out * unit - if leave.away == (0.0, 0.0) { 0.12 * place.h * out } else { 0.0 };
            p.lift += 0.18 * (t * 3.0).min(1.0) - 0.5 * t * t;
            p.tilt += (place.tilt * 40.0 + leave.away.0 * 0.5) * t;
            p.alpha *= 1.0 - t * t;
        }
        p
    }
}

struct Spark {
    wait: f32,
    age: f32,
    life: f32,
    at: (f32, f32),
    speed: (f32, f32),
    size: f32,
    color: u32,
}

struct Light {
    wait: f32,
    age: f32,
    life: f32,
    at: (f32, f32),
    size: f32,
    color: u32,
}

/// What flies over the board and is no card.
#[derive(Default)]
pub struct Effects {
    sparks: Vec<Spark>,
    lights: Vec<Light>,
    /// A meteor on its way: where it lands, a card's width there, its age.
    rock: Option<((f32, f32), f32, f32)>,
    shake: f32,
    dice: u32,
}

impl Effects {
    fn roll(&mut self) -> f32 {
        self.dice = self.dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.dice >> 8) as f32 / (1 << 24) as f32
    }

    /// A card breaking into light: `count` sparks after `wait` ms.
    pub fn burst(&mut self, at: (f32, f32), card: f32, color: u32, count: usize, wait: f32) {
        self.lights.push(Light { wait, age: 0.0, life: 260.0, at, size: card * 2.2, color });
        for _ in 0..count.min(MOST_SPARKS.saturating_sub(self.sparks.len())) {
            let (turn, push) = (self.roll() * std::f32::consts::TAU, 0.6 + self.roll() * 1.8);
            let spark = Spark {
                wait,
                age: 0.0,
                life: 380.0 + self.roll() * 380.0,
                at: (at.0 + turn.cos() * card * 0.3, at.1 + turn.sin() * card * 0.4),
                speed: (turn.cos() * push * card / 420.0, (turn.sin() * push - 0.5) * card / 420.0),
                size: card * (0.035 + self.roll() * 0.05),
                color,
            };
            self.sparks.push(spark);
        }
    }

    pub fn meteor(&mut self, at: (f32, f32), card: f32) {
        self.rock = Some((at, card, 0.0));
        self.lights.push(Light { wait: METEOR_FALL_MS, age: 0.0, life: 520.0, at, size: card * 7.0, color: 0xffb561 });
        self.burst(at, card * 1.6, 0xffb561, 46, METEOR_FALL_MS);
        self.shake = METEOR_FALL_MS + 260.0;
    }

    pub fn clear(&mut self) {
        *self = Effects { dice: self.dice, ..Default::default() };
    }

    pub fn step(&mut self, dt: f32) {
        for s in &mut self.sparks {
            if s.wait > 0.0 {
                s.wait -= dt;
                continue;
            }
            s.age += dt;
            s.at = (s.at.0 + s.speed.0 * dt, s.at.1 + s.speed.1 * dt);
            // They fall.
            s.speed.1 += s.size * 0.000_12 * dt;
        }
        self.sparks.retain(|s| s.age < s.life);
        for l in &mut self.lights {
            if l.wait > 0.0 { l.wait -= dt } else { l.age += dt }
        }
        self.lights.retain(|l| l.age < l.life);
        self.shake = (self.shake - dt).max(0.0);
        if let Some(rock) = self.rock.as_mut() {
            rock.2 += dt;
            if rock.2 > METEOR_FALL_MS {
                self.rock = None;
            }
        }
    }

    /// How far the whole board is knocked, in pixels, once the rock is down.
    pub fn knock(&self, card: f32) -> (f32, f32) {
        if self.shake <= 0.0 || self.shake > 260.0 {
            return (0.0, 0.0);
        }
        let left = self.shake / 260.0;
        ((self.shake * 0.11).sin() * card * 0.08 * left, (self.shake * 0.17).cos() * card * 0.06 * left)
    }

    pub fn draw(&self, out: &mut Vec<CardInstance>) {
        let quad = |kind, at: (f32, f32), size: f32, color| CardInstance { kind, center: [at.0, at.1], size: [size, size], color, ..Default::default() };
        for l in self.lights.iter().filter(|l| l.wait <= 0.0) {
            let t = l.age / l.life;
            out.push(quad(KIND_LIGHT, l.at, l.size * (0.6 + 0.6 * t), rgba(l.color, 0.8 * (1.0 - t))));
        }
        for s in self.sparks.iter().filter(|s| s.wait <= 0.0) {
            let left = 1.0 - s.age / s.life;
            out.push(CardInstance { tilt: s.age * 0.01, ..quad(KIND_DIAMOND, s.at, s.size * 2.0 * left.sqrt(), rgba(s.color, left)) });
        }
        if let Some((at, card, age)) = self.rock {
            let left = 1.0 - (age / METEOR_FALL_MS).clamp(0.0, 1.0);
            let from = |left: f32| (at.0 + left * card * 4.0, at.1 - left * card * 7.0);
            for i in 0..7 {
                let back = left + i as f32 * 0.06;
                out.push(quad(KIND_LIGHT, from(back), card * (1.9 - i as f32 * 0.2), rgba(if i < 2 { 0xffe0a0 } else { 0xff7a2a }, 0.7 - i as f32 * 0.09)));
            }
            let c = from(left);
            let size = card * 0.9;
            out.push(CardInstance { size: [size, size * CARD_H / CARD_W], params: [0.3, 0.0], area: [0.1, 0.24, 0.8, 0.55], tilt: age * 0.02, ..quad(KIND_BOX, c, size, rgba(0x3a2418, 1.0)) });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn place() -> CardPlace {
        CardPlace { cx: 100.0, cy: 100.0, w: 74.0, h: 108.0, tilt: 0.0 }
    }

    #[test]
    fn a_glide_starts_where_the_card_was_and_ends_in_its_cell() {
        let mut m = Motion::default();
        m.glide((20.0, 40.0), &place());
        assert_eq!(m.pose(&place()).center, [20.0, 40.0]);
        m.step(GLIDE_MS);
        assert_eq!(m.pose(&place()).center, [100.0, 100.0]);
        assert!(!m.busy());
    }

    #[test]
    fn a_chain_leaves_in_waves() {
        let (mut first, mut third) = (Motion::default(), Motion::default());
        assert!(first.leave(0.0, None) < third.leave(2.0, None));
        first.step(LEAVE_MS + 1.0);
        first.step(1.0);
        third.step(WAVE_MS);
        assert!(!first.leaving() || first.pose(&place()).alpha < 1.0);
        assert_eq!(third.pose(&place()).alpha, 1.0);
    }

    #[test]
    fn a_meteor_throws_cards_from_its_crater_after_it_lands() {
        let mut m = Motion::default();
        assert!(m.leave(0.0, Some((2.0, 0.0))) >= METEOR_FALL_MS + 2.0 * RIPPLE_STEP_MS);
        for _ in 0..30 {
            m.step(20.0);
        }
        assert!(m.pose(&place()).center[0] > 100.0);
    }
}
