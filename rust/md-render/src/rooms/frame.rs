//! One frame of a painted room: the realm-room part of `composeGameplayScene` (`gameplaySceneFrame.ts`). Input: what
//! the run says about the room. Output: the draws, in paint order. No GPU here; `gpu.rs` paints the list.
//!
//! Not ported yet: the dungeon ring, the shop and the void plates, the chemistry's tints, what breaking cards spill.

use super::ambient::{build_ember_drift, ember_count, ember_drift, DriftTone, EmberMote};
use super::clock::*;
use super::draw::*;
use super::gold::{GoldCache, Shower};
use super::life::*;

/// What the device and the settings allow (`getSceneEffectTier`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Tier {
    #[default]
    Full,
    /// A phone or low quality: half the specks, the plate held still.
    Lean,
    /// Reduced motion: the lit painting with nothing moving.
    Still,
}

#[derive(Clone, Debug)]
pub struct RoomInput {
    /// The room to show; none fades it out.
    pub room: Option<RoomId>,
    /// The realm whose weather and creatures are in it (over a boss's room too).
    pub weather: Option<Realm>,
    /// `combo_depth` of the run's combo.
    pub depth: f64,
    /// `combo_surge` of it.
    pub surge: f64,
    pub tier: Tier,
    /// How far the painting is sunk into the page; the lights over it are not.
    pub base: f64,
    pub run_seed: f64,
    /// What drifts up through the room, and how thickly (0..1).
    pub drift: Option<(DriftTone, f64)>,
    /// Keys of the last miss (the room darkens for a breath), the last frost stage (it stops) and the boss's last
    /// event. A key that changes plays its beat once.
    pub miss: Option<String>,
    pub freeze: Option<String>,
    pub boss_event: Option<String>,
    /// The miss bank is empty: a red edge breathes.
    pub peril: bool,
    /// The gold lying in this room, oldest first (`GoldPile::showers`).
    pub gold: Vec<Shower>,
}

impl Default for RoomInput {
    fn default() -> Self {
        RoomInput {
            room: None,
            weather: None,
            depth: 0.0,
            surge: 0.0,
            tier: Tier::Full,
            base: BASE_OPACITY,
            run_seed: 1.0,
            drift: None,
            miss: None,
            freeze: None,
            boss_event: None,
            peril: false,
            gold: Vec::new(),
        }
    }
}

/// `--scene-base-opacity` on the game screen.
pub const BASE_OPACITY: f64 = 0.42;

const SMOOTH_KEYS: [&str; 8] =
    ["plate:realm:frost", "plate:realm:ember", "plate:realm:tide", "plate:realm:storm", "plate:realm:grove", "plate:realm:keeper", "plate:realm:cartographer", "plate:realm:warden"];

/// The things a room remembers between frames that are not time: layouts worked out once.
#[derive(Default)]
pub struct RoomFrame {
    gold: GoldCache,
    motes: Option<(f64, usize, Vec<EmberMote>)>,
}

impl RoomFrame {
    pub fn compose(&mut self, input: &RoomInput, clock: &mut dyn Clock) -> Vec<Draw> {
        let still = input.tier == Tier::Still;
        let lean = input.tier == Tier::Lean;
        let depth = input.depth.max(0.0);
        let mut out = Vec::with_capacity(512);

        // Realm to realm is a crossfade: each room has its own weight, the one being left under the one being entered.
        let shown = clock.smooth("plate:realm", if input.room.is_some() { 1.0 } else { 0.0 }, 900.0);
        let mut weights: Vec<(RoomId, f64)> = RoomId::ALL
            .into_iter()
            .zip(SMOOTH_KEYS)
            .map(|(id, key)| (id, clock.smooth(key, if input.room == Some(id) { 1.0 } else { 0.0 }, 900.0)))
            .filter(|(id, weight)| *weight > ALPHA_FLOOR || input.room == Some(*id))
            .collect();
        weights.sort_by_key(|(id, _)| input.room == Some(*id));

        let since_miss = clock.since("miss", input.miss.as_deref());
        let frozen = clock.since("freeze", input.freeze.as_deref()) < 900.0;
        let since_event = clock.since("boss-event", input.boss_event.as_deref());
        // The things in the room run on their own time: faster with the surge, stopped for a freeze.
        let room_t = if still { 0.0 } else { clock.phase("room", if frozen { 0.0 } else { 1.0 + 0.35 * input.surge }) };
        let miss_dim = if since_miss < 700.0 { keyframes(since_miss / 700.0, &[(0.0, 1.0), (0.2, 0.45), (1.0, 1.0)]) } else { 1.0 };

        for (room, weight) in &weights {
            let start = out.len();
            layers(&mut out, *room, shown * weight, input, depth, room_t, miss_dim, since_event);
            if input.room != Some(*room) {
                for draw in &mut out[start..] {
                    let id = draw.id_mut();
                    id.push('@');
                    id.push_str(room.name());
                }
            }
        }
        let entered = shown * weights.iter().find(|(id, _)| input.room == Some(*id)).map_or(1.0, |(_, w)| *w);

        if !still {
            if let Some((tone, ash)) = input.drift.filter(|(_, ash)| *ash > 0.0) {
                let count = ember_count(input.surge, ash, lean);
                if self.motes.as_ref().is_none_or(|(seed, n, _)| (*seed, *n) != (input.run_seed, count)) {
                    self.motes = Some((input.run_seed, count, build_ember_drift(input.run_seed, count)));
                }
                ember_drift(&mut out, &self.motes.as_ref().unwrap().2, tone, ash, room_t);
            }
            // The new room's weather and creatures come in with it, not ahead of it.
            if let Some(realm) = input.weather {
                realm_life(&mut out, realm, room_t, depth, lean, entered);
            }
            if let Some(room) = input.room.filter(|r| r.is_boss()) {
                boss_life(&mut out, room, room_t, depth, lean, entered, since_event);
            }
        }

        // Every slot is asked every frame, paid or not: a clock that first hears of a payout when it is already falling
        // would take it for a restore and lay it at rest.
        let mut ages = [f64::INFINITY; super::gold::PILE_SLOTS];
        for (slot, age) in ages.iter_mut().enumerate() {
            let key = input.gold.iter().find(|s| s.slot == slot).map(|s| s.key.as_str());
            *age = clock.since(&format!("gold-pile:{slot}"), key);
        }
        if let Some(room) = input.room {
            let (band, water) = room.floor();
            let since: Vec<f64> = input.gold.iter().map(|s| ages[s.slot]).collect();
            self.gold.draws(&mut out, &input.gold, &since, band, water, lean, still, room_t);
        }

        let peril = clock.smooth("peril", if input.peril { 1.0 } else { 0.0 }, 900.0);
        out.push(Draw::Glow(GlowDraw {
            id: "peril".into(),
            alpha: peril * if still { 1.0 } else { 0.55 + 0.45 * breath(clock.t(), 2800.0) },
            blend: Blend::Over,
            cx: 0.5,
            cy: 0.5,
            rx: 0.78,
            ry: 0.78,
            color: [210, 40, 40],
            stops: [0.0, 0.0, 0.6],
            mid: 0.58,
        }));
        out
    }
}

/// A room's own layers: the dark painting, the parts of it that move, each of its lights on its own clock, and past
/// full an overdrive of every light, brighter with every link.
#[allow(clippy::too_many_arguments)]
fn layers(out: &mut Vec<Draw>, room: RoomId, alpha: f64, input: &RoomInput, depth: f64, room_t: f64, miss_dim: f64, since_event: f64) {
    let still = input.tier == Tier::Still;
    let base = input.base * alpha * miss_dim;
    out.push(Draw::Image(ImageDraw::plate("realm", Source::Base(room), base * boss_event_dim(room, since_event), Blend::Over)));
    if !still {
        warp_draws(out, room, room_t, depth, base, input.tier == Tier::Lean);
    }
    let over = combo_soft_cap((depth - 2.0).max(0.0), 0.6);
    for family in room.glows() {
        let level = if still { 0.35 + 0.65 * combo_soft_cap(depth, 1.0) } else { layer_level(room, family, room_t, depth, since_event) }.min(1.0);
        out.push(Draw::Image(ImageDraw::plate(format!("realmGlow-{family}"), Source::Glow(room, family), alpha * level, Blend::Lighter)));
        if over > ALPHA_FLOOR {
            let mut d = ImageDraw::plate(format!("realmGlowOver-{family}"), Source::GlowBlurred(room, family), alpha * over * level, Blend::Lighter);
            d.brightness = 1.0 + 0.25 * depth;
            out.push(Draw::Image(d));
        }
    }
    out.append(&mut part_draws(room, room_t, depth, alpha, still));
}
