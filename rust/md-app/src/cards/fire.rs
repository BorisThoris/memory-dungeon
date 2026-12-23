//! The combo's fire. It answers the combo without end (AGENTS.md rule 2): what has a budget goes through
//! `combo_soft_cap`, its pace takes `combo_depth` as it is, and Reduce Motion puts it out.

use super::rgba;
use md_render::cards::{CardInstance, KIND_FIRE};
use md_render::rooms::clock::{combo_depth, combo_soft_cap};

/// At most this many cards burn at once.
const MOST: usize = 160;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Fire {
    /// How far the flames reach, 0..1.
    pub reach: f64,
    /// The share of face-down cards that burn too.
    pub share: f64,
    /// How fast they climb; it has no ceiling.
    pub pace: f64,
    pub fever: bool,
}

pub fn fire(combo: f64, fever: bool, still: bool) -> Option<Fire> {
    if still || combo < 1.0 {
        return None;
    }
    let depth = combo_depth(combo) + if fever { 0.5 } else { 0.0 };
    Some(Fire { reach: combo_soft_cap(depth, 1.0), share: combo_soft_cap(depth * 0.3, if fever { 0.7 } else { 0.5 }), pace: 1.0 + depth, fever })
}

impl Fire {
    /// Whether this card burns: a turned or matched one always, a face-down one by its own seed.
    pub fn takes(&self, seed: u32, face_up: bool, burning: usize) -> bool {
        burning < MOST && (face_up || ((seed >> 5) % 1000) as f64 / 1000.0 < self.share)
    }

    /// The flames round a card, `clock` having run at `pace`.
    pub fn quad(&self, seed: u32, clock: f64, face_up: bool) -> CardInstance {
        let reach = self.reach * if face_up { 1.0 } else { 0.7 };
        let (outer, inner) = if self.fever { (0xff7a1a, 0xfff0b0) } else { (0xd8401c, 0xffc45a) };
        let area = [-0.22, -0.3, 1.44, 1.45];
        // The clock wraps far apart, so a long run keeps the noise's precision.
        let params = [reach as f32, (clock % 4096.0) as f32 + (seed % 97) as f32];
        CardInstance { kind: KIND_FIRE, color: rgba(outer, 1.0), glow: rgba(inner, 1.0), params, area, ..Default::default() }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn present_from_the_first_link_and_never_standing_still() {
        for fever in [false, true] {
            let mut last = fire(1.0, fever, false).expect("a link burns");
            assert!(last.reach > 0.0 && last.share > 0.0);
            for links in 2..5000 {
                let now = fire(links as f64, fever, false).unwrap();
                assert!(now.reach > last.reach && now.share > last.share && now.pace > last.pace, "{links} links");
                assert!(now.reach < 1.0 && now.share < 1.0);
                last = now;
            }
        }
    }

    #[test]
    fn none_without_a_combo_or_under_reduce_motion() {
        assert_eq!(fire(0.0, false, false), None);
        assert_eq!(fire(5000.0, true, true), None);
    }

    #[test]
    fn fever_burns_higher() {
        let (cold, hot) = (fire(8.0, false, false).unwrap(), fire(8.0, true, false).unwrap());
        assert!(hot.reach > cold.reach && hot.share > cold.share && hot.pace > cold.pace);
    }
}
