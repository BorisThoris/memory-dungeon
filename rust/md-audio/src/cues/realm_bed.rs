//! `realmAmbientBed.ts`: a realm's weather under everything, as filtered noise that swells and falls.
//!
//! **It is off in the game** ([`REALM_BED_ENABLED`]), waiting for the owner to hear it, and it holds no music: a
//! realm's recorded loop is the run's music and plays on the music bus only (AGENTS.md rule 1). [`RealmBed`] decides
//! (start, change of level, stop) on a clock it is told; [`render_bed`] makes the noise.

use super::render::xorshift_noise;
use super::SILENCE;
use crate::webaudio::{biquad, oscillator, FilterKind, Param, Pitch, Wave};

/// `REALM_BED_ENABLED`.
pub const REALM_BED_ENABLED: bool = false;
/// `REALM_BED_LEVEL`.
pub const REALM_BED_LEVEL: f64 = 0.028;
const FADE_IN_SECONDS: f64 = 1.6;
const FADE_OUT_SECONDS: f64 = 1.2;
/// A level this low, or a change this small, is not worth sounding.
const LEVEL_STEP: f64 = 0.0005;

/// `BedLayer`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BedLayer {
    pub filter: FilterKind,
    pub hz: f64,
    pub q: f64,
    /// Share of the bed's level.
    pub level: f64,
    /// The swell: how fast, and how deep (0..1).
    pub lfo_hz: f64,
    pub lfo_depth: f64,
}

/// `REALM_BED_LAYERS`.
pub fn bed_layers(realm: &str) -> &'static [BedLayer] {
    use FilterKind::{Bandpass, Highpass, Lowpass};
    const fn layer(filter: FilterKind, hz: f64, q: f64, level: f64, lfo_hz: f64, lfo_depth: f64) -> BedLayer {
        BedLayer { filter, hz, q, level, lfo_hz, lfo_depth }
    }
    const TIDE: [BedLayer; 2] = [layer(Highpass, 2400.0, 0.5, 0.8, 0.13, 0.35), layer(Lowpass, 260.0, 0.7, 0.5, 0.09, 0.6)];
    const FROST: [BedLayer; 1] = [layer(Bandpass, 600.0, 0.8, 1.0, 0.08, 0.6)];
    const EMBER: [BedLayer; 2] = [layer(Lowpass, 260.0, 0.8, 1.6, 0.2, 0.3), layer(Bandpass, 1900.0, 0.7, 0.6, 3.2, 0.5)];
    const STORM: [BedLayer; 2] = [layer(Lowpass, 140.0, 0.7, 3.0, 0.07, 0.8), layer(Highpass, 5200.0, 0.7, 0.2, 0.31, 0.9)];
    const GROVE: [BedLayer; 1] = [layer(Bandpass, 3200.0, 0.8, 0.6, 0.23, 0.75)];
    match realm {
        "tide" => &TIDE,
        "frost" => &FROST,
        "ember" => &EMBER,
        "storm" => &STORM,
        "grove" => &GROVE,
        _ => &[],
    }
}

/// One bed, playing or fading out: its gain with every ramp set on it so far.
#[derive(Clone, Debug, PartialEq)]
pub struct Bed {
    pub realm: String,
    pub gain: Param,
    pub start: f64,
    /// When its sources end, once it has been told to stop.
    pub stop: Option<f64>,
}

/// What a call did to the beds: a new one, a new gain for the one playing, or the end of it.
#[derive(Clone, Debug, PartialEq)]
pub enum BedEvent {
    Started(Bed),
    Levelled(Bed),
    Stopped(Bed),
}

/// `setRealmAmbientBed`'s state.
#[derive(Clone, Debug, Default)]
pub struct RealmBed {
    current: Option<Bed>,
    level: f64,
}

impl RealmBed {
    /// `setRealmAmbientBed` at `time` seconds: hold the bed for `realm`, or stop it for none or a muted gain.
    pub fn set(&mut self, realm: Option<&str>, strength: f64, gain: f64, enabled: bool, time: f64) -> Vec<BedEvent> {
        let mut events = Vec::new();
        let level = if realm.is_some() && enabled { gain * REALM_BED_LEVEL * (0.6 + 0.4 * strength.min(1.0).max(0.0)) } else { 0.0 };
        let Some(realm) = realm.filter(|_| level > LEVEL_STEP) else {
            events.extend(self.current.take().map(|bed| stop(bed, time)));
            self.level = 0.0;
            return events;
        };
        if let Some(bed) = self.current.as_mut().filter(|bed| bed.realm == realm) {
            if (level - self.level).abs() > LEVEL_STEP {
                bed.gain = from_here(&bed.gain, time).exponential(level, time + 0.4);
                self.level = level;
                events.push(BedEvent::Levelled(bed.clone()));
            }
            return events;
        }
        events.extend(self.current.take().map(|bed| stop(bed, time)));
        let gain = Param::new(1.0).set(SILENCE, time).exponential(level.max(0.0002), time + FADE_IN_SECONDS);
        let bed = Bed { realm: realm.to_string(), gain, start: time, stop: None };
        events.push(BedEvent::Started(bed.clone()));
        self.current = Some(bed);
        self.level = level;
        events
    }
}

/// The gain as it is now, with whatever was still to come dropped.
fn from_here(gain: &Param, time: f64) -> Param {
    gain.clone().cancel(time).set(gain.at(time).max(SILENCE), time)
}

fn stop(bed: Bed, time: f64) -> BedEvent {
    let end = time + FADE_OUT_SECONDS;
    BedEvent::Stopped(Bed { gain: from_here(&bed.gain, time).exponential(SILENCE, end), stop: Some(end + 0.05), ..bed })
}

/// `seconds` of a bed from its start, mono: each layer is the same two seconds of noise looped from its own point,
/// filtered, and swelling on its own slow sine.
pub fn render_bed(bed: &Bed, seconds: f64, rate: u32) -> Vec<f32> {
    let sample_rate = f64::from(rate);
    let length = (seconds * sample_rate).ceil() as usize;
    let noise = xorshift_noise(0x2545_f491, rate as usize * 2);
    let mut out = vec![0f32; length];
    for (index, layer) in bed_layers(&bed.realm).iter().enumerate() {
        // The TS counts the sources made so far, two a layer.
        let from = ((index * 2) as f64 * 0.7 * sample_rate).round() as usize;
        let mut line: Vec<f32> = (0..length).map(|i| noise[(from + i) % noise.len()]).collect();
        biquad(&mut line, layer.filter, &Param::new(layer.hz), layer.q, 0, rate);
        let lfo = oscillator(Wave::Sine, &Pitch::Fixed(layer.lfo_hz), 0.0, 0.0, seconds, rate);
        let (rest, depth) = (layer.level * (1.0 - layer.lfo_depth / 2.0), layer.level * layer.lfo_depth / 2.0);
        for ((slot, v), swell) in out.iter_mut().zip(&line).zip(&lfo) {
            *slot += (f64::from(*v) * (rest + f64::from(*swell) * depth)) as f32;
        }
    }
    let first = (bed.start * sample_rate).round() as usize;
    let mut gain = vec![0f32; length];
    bed.gain.fill(&mut gain, first, sample_rate);
    let end = bed.stop.map_or(length, |stop| ((stop * sample_rate).ceil() as usize).saturating_sub(first).min(length));
    out.iter_mut().zip(&gain).for_each(|(v, g)| *v *= g);
    out[end..].fill(0.0);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_is_off_in_the_game() {
        let mut bed = RealmBed::default();
        assert!(bed.set(Some("tide"), 1.0, 1.0, REALM_BED_ENABLED, 0.0).is_empty());
    }
}
