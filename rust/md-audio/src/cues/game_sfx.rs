//! `gameSfx.ts` (with the playing half of `sampledSfx.ts`): what each moment of a run sounds like.
//!
//! One method per TS function, in its order, with its numbers. A cue plays its recording when that is in memory; the
//! tones and noises here stand in for a missing one, or play under it. The ids are the TS literals (`"wildfire"`,
//! `"meteor"`, `"legendary"`); one this file does not know plays nothing.

use md_core::chain_tier_rules::run_chain_tier;
use md_core::combo_heat_rules::{combo_heat_stage, HEAT_ORDER};
use md_core::dread_rules::dread_at;
use md_core::jsmath;
use md_core::state::{nni, nni_value, RunState};
use serde_json::Value;

use super::combo_voicing::Voicing;
use super::manifest::{match_tier_root_depth, match_tier_sample_key, sample, Category};
use super::musical_scale::{cascade_note_hz, chunk_break_note_hz, MILESTONE_CHAIN, MILESTONE_COMBO, MILESTONE_SURGE};
use super::{Pool, Sfx, Source, INAUDIBLE, SILENCE};
use crate::webaudio::{FilterKind, Param, Wave};
use Category::{Flip, Match, Mismatch, Power, Realm, Shuffle};
use FilterKind::{Bandpass, Highpass, Lowpass};
use Wave::{Sawtooth, Sine, Square, Triangle};

/// `METEOR_IMPACT_DELAY_SECONDS` (`itemEffects.ts`).
pub const METEOR_IMPACT_DELAY_SECONDS: f64 = 0.26;
/// `RELIC_FIRE_SFX_GAP_MS`.
pub const RELIC_FIRE_SFX_GAP_MS: f64 = 260.0;
/// `CHUNK_BREAK_MAX_NOTES`.
pub const CHUNK_BREAK_MAX_NOTES: f64 = 9.0;
/// `HOLD_RELEASE_LIFT`.
const HOLD_RELEASE_LIFT: f64 = 2.4;

/// `ToneOptions`.
struct Tone {
    hz: f64,
    to: Option<f64>,
    seconds: f64,
    gain: f64,
    wave: Wave,
    category: Category,
}

fn tone(wave: Wave, category: Category, hz: f64, to: impl Into<Option<f64>>, seconds: f64, gain: f64) -> Tone {
    Tone { hz, to: to.into(), seconds, gain, wave, category }
}

/// `NoiseOptions`: the filter sweeps from `sweep.0`, through `sweep.1` if there is one, to `sweep.2`.
struct Noise {
    seconds: f64,
    gain: f64,
    filter: FilterKind,
    sweep: (f64, Option<f64>, f64),
    q: f64,
    attack: f64,
    delay: f64,
}

fn noise(filter: FilterKind, sweep: (f64, Option<f64>, f64), seconds: f64, gain: f64, attack: f64) -> Noise {
    Noise { seconds, gain, filter, sweep, q: 1.0, attack, delay: 0.0 }
}

impl Noise {
    fn q(self, q: f64) -> Self {
        Self { q, ..self }
    }

    fn delay(self, delay: f64) -> Self {
        Self { delay, ..self }
    }
}

/// `MatchPayoffSfxPayload`, as far as its sound reads it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct MatchPayoff {
    /// `cascadeCue.tier`.
    pub cascade_tier: Option<String>,
    /// `impactCue.label`.
    pub impact_label: Option<String>,
    /// Each lane's `count`.
    pub lanes: Vec<f64>,
    /// `payoffSummary`'s label, tier and value.
    pub summary: Option<(String, String, String)>,
    /// `rewardBurst`'s label and tier.
    pub burst: Option<(String, String)>,
}

/// `REALM_EVENT_SOUND`.
fn realm_event_sound(kind: &str) -> Option<&'static str> {
    Some(match kind {
        "lightning" | "thunderclap" | "reaction" => "thunder",
        "static" => "crackle",
        "wildfire" | "firestorm" | "burnout" | "scald" | "scorch" | "blaze" => "fire",
        "blizzard" | "whiteout" => "wind",
        "frostbite" | "freeze" | "freezeover" => "ice",
        "current" | "springtide" | "undertow" | "wash" | "flood" => "wave",
        "overgrowth" | "bloom" | "snare" | "entangle" => "creak",
        "harvest" | "thaw" | "empowered" | "released" | "melt" | "frostbloom" => "chime",
        "doused" | "neutralized" | "steam" => "hiss",
        _ => return None,
    })
}

/// `REALM_SOUND_LEVEL`.
fn realm_sound_level(sound: &str) -> f64 {
    match sound {
        "thunder" | "ice" => 0.6,
        "crackle" => 1.2,
        "fire" => 1.8,
        "wind" => 1.3,
        "wave" => 0.8,
        "creak" => 0.95,
        "hiss" => 0.55,
        _ => 1.0,
    }
}

/// `REALM_EVENT_SAMPLES`, then `REALM_SOUND_SAMPLES`.
fn realm_takes(kind: &str, sound: &str) -> &'static [&'static str] {
    match (kind, sound) {
        ("burnout", _) => &["realm-burnout"],
        (_, "thunder") => &["realm-lightning-1", "realm-lightning-2"],
        (_, "crackle") => &["realm-static"],
        (_, "fire") => &["realm-fire-1", "realm-fire-2", "realm-fire-3"],
        (_, "wind") => &["realm-wind"],
        (_, "ice") => &["realm-ice-1", "realm-ice-2", "realm-ice-3"],
        (_, "wave") => &["realm-water-1", "realm-water-2"],
        (_, "creak") => &["realm-earth"],
        (_, "hiss") => &["realm-douse"],
        _ => &[],
    }
}

/// `ITEM_EFFECT_SAMPLES`.
fn item_takes(kind: &str) -> &'static [&'static str] {
    match kind {
        "bomb" => &["item-bomb-1", "item-bomb-2"],
        "meteor" => &["item-meteor"],
        "swap" => &["item-swap"],
        "pin" => &["item-pin"],
        "flash" => &["item-flash"],
        "undo" => &["item-undo"],
        "wild" => &["item-wild"],
        _ => &[],
    }
}

/// `run[key] ?? 0`.
fn number(run: &RunState, key: &str) -> f64 {
    run.get(key).and_then(Value::as_f64).unwrap_or(0.0)
}

/// `run.stats[key]`.
fn stat(run: &RunState, key: &str) -> f64 {
    run.stats.get(key).and_then(Value::as_f64).unwrap_or(f64::NAN)
}

fn finite(value: f64) -> f64 {
    if value.is_finite() { value } else { 0.0 }
}

fn trait_mismatches(run: &RunState) -> f64 {
    let counts = run.stats.get("tileTraitMismatches");
    ["echo", "heavy", "conduit", "stasis"].iter().map(|kind| nni_value(counts.and_then(|c| c.get(*kind)))).sum()
}

/// `getChainMilestoneFeedback`, as its sound reads it: the note, the beats and the tone.
fn chain_milestone(before: &str, after: &str) -> Option<(f64, f64, &'static str)> {
    let place = |tier: &str| ["none", "clean", "sharp", "fever"].iter().position(|t| *t == tier).unwrap_or(0);
    if place(after) <= place(before) {
        return None;
    }
    Some(match after {
        "clean" => (MILESTONE_CHAIN, 3.0, "chain"),
        "sharp" => (MILESTONE_SURGE, 4.0, "surge"),
        _ => (MILESTONE_COMBO, 5.0, "combo"),
    })
}

/// `dreadTier(dreadForRun(run)).index`.
fn dread_tier_index(run: &RunState) -> usize {
    const FROM: [f64; 8] = [0.0, 8.0, 30.0, 75.0, 160.0, 320.0, 1500.0, 7000.0];
    let level = run.board.as_ref().map_or(1.0, |b| b.level);
    let dread = finite(dread_at(level, run.nni("dreadRagingFloors"), run.nni("dreadWildFloors"))).max(0.0);
    FROM.iter().rposition(|from| dread >= *from).unwrap_or(0)
}

fn level_of(run: &RunState) -> Option<f64> {
    run.board.as_ref().map(|b| b.level)
}

/// `deepGameCues`: what the bosses and the board's families did between two states, in the order it sounds.
pub fn deep_game_cues(before: Option<&RunState>, after: &RunState) -> Vec<&'static str> {
    let Some(before) = before else { return Vec::new() };
    if level_of(before) != level_of(after) {
        // A new floor: only the Dread can have moved.
        return if dread_tier_index(after) != dread_tier_index(before) { vec!["dread_tier"] } else { Vec::new() };
    }
    [
        ("holdsReleasedThisFloor", "hold_release"),
        ("wardenRedealsThisFloor", "warden_redeal"),
        ("keeperSwapsThisFloor", "keeper_swap"),
        ("cartographerTurnsThisFloor", "cartographer_turn"),
        ("spiralRingsSealedThisFloor", "spiral_seal"),
        ("sleepersWokenThisFloor", "sleeper_wake"),
        ("masksDroppedThisFloor", "mask_drop"),
        ("wandererStepsThisFloor", "wanderer_step"),
    ]
    .into_iter()
    .filter(|(counter, _)| after.nni(counter) > before.nni(counter))
    .map(|(_, cue)| cue)
    .collect()
}

/// The lanes in a payoff's text: `/^(\d+)\s+(?:payoffs|lanes)\b/i`.
fn lanes_in_text(value: &str) -> f64 {
    let digits = value.chars().take_while(char::is_ascii_digit).count();
    let rest = &value[digits..];
    let word = rest.trim_start().to_ascii_lowercase();
    let names = ["payoffs", "lanes"].iter().any(|name| {
        word.strip_prefix(name).is_some_and(|after| !after.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_'))
    });
    if digits > 0 && rest.starts_with(char::is_whitespace) && names { value[..digits].parse().unwrap_or(0.0) } else { 0.0 }
}

impl MatchPayoff {
    /// `countPayoffLanesFromPayload`.
    fn lane_count(&self) -> f64 {
        let lanes: f64 = self.lanes.iter().map(|&count| nni(count)).sum();
        if lanes > 0.0 {
            return lanes;
        }
        let written = self.summary.as_ref().map_or(0.0, |s| lanes_in_text(&s.2));
        if written != 0.0 {
            return written;
        }
        self.burst.as_ref().map_or(0.0, |(_, tier)| match tier.as_str() {
            "mega" => 4.0,
            "stack" => 3.0,
            _ => 1.0,
        })
    }

    /// `getMatchPayoffPayloadTier`.
    fn tier(&self) -> &'static str {
        let summary = self.summary.as_ref();
        let label = [summary.map(|s| &s.0), self.burst.as_ref().map(|b| &b.0), self.impact_label.as_ref()]
            .map(|l| l.map_or("", String::as_str))
            .join(" ")
            .to_lowercase();
        let lanes = self.lane_count();
        let has = |tier: &str| self.cascade_tier.as_deref() == Some(tier) || summary.is_some_and(|s| s.1 == tier);
        if label.contains("super stack") || lanes >= 4.0 {
            "super"
        } else if label.contains("stack cashout") || self.burst.as_ref().is_some_and(|b| b.1 == "mega") || lanes >= 3.0 {
            "stack"
        } else if label.contains("cashout") || self.burst.is_some() || lanes >= 2.0 {
            "cashout"
        } else if has("combo") {
            "combo"
        } else if has("reward") {
            "reward"
        } else {
            "score"
        }
    }
}

impl Sfx {
    /// `playTone`. Asked for a tone at no volume, it silences every effect instead.
    fn tone(&mut self, t: Tone) {
        if t.gain <= INAUDIBLE {
            self.silence_all();
            return;
        }
        let at = self.time;
        self.make_room(Pool::Synth, t.category);
        let mut hz = Param::new(440.0).set(t.hz, at);
        if let Some(to) = t.to.filter(|to| *to != t.hz) {
            hz = hz.exponential(to.max(20.0), at + t.seconds);
        }
        let gain = Param::new(1.0).set(SILENCE, at).exponential(t.gain * 0.35, at + 0.012).exponential(SILENCE, at + t.seconds);
        self.start(Pool::Synth, t.category, Source::Tone { wave: t.wave, hz }, gain, at, at + t.seconds + 0.02);
    }

    /// `playNoise`.
    fn noise(&mut self, n: Noise) {
        if n.gain <= INAUDIBLE {
            return;
        }
        self.make_room(Pool::Synth, Realm);
        let start = self.time + n.delay;
        let end = start + n.seconds;
        let (from, peak, to) = n.sweep;
        let mut hz = Param::new(350.0).set(from, start);
        if let Some(peak) = peak {
            hz = hz.exponential(peak, start + n.seconds * 0.4);
        }
        hz = hz.exponential(to.max(20.0), end);
        let gain = Param::new(1.0).set(SILENCE, start).exponential(n.gain * 0.5, start + n.attack.max(0.004)).exponential(SILENCE, end);
        self.start(Pool::Synth, Realm, Source::Noise { filter: n.filter, hz, q: n.q }, gain, start, end + 0.02);
    }

    /// `tryPlaySampled`: plays the recording if it is in memory. `voicing` is semitones and cents.
    fn sampled(&mut self, key: &str, gain: f64, voicing: Option<(f64, f64)>) -> bool {
        if gain <= INAUDIBLE {
            return false;
        }
        let (Some(&length), Some(meta)) = (self.durations.get(key), sample(key)) else { return false };
        self.make_room(Pool::Sampled, meta.category);
        let (semitones, cents) = voicing.unwrap_or((0.0, 0.0));
        let rate = if semitones == 0.0 && cents == 0.0 { 1.0 } else { jsmath::pow(2.0, semitones * 100.0 / 1200.0) };
        // The envelope follows the recording's new length: a lifted cue is over sooner.
        let seconds = length / (rate * jsmath::pow(2.0, cents / 1200.0));
        let at = self.time;
        let level = gain * 0.35 * meta.gain;
        let mut envelope = Param::new(1.0).set(SILENCE, at).exponential(level, at + 0.012);
        if meta.natural {
            envelope = envelope.set(level, (at + seconds - 0.12).max(at + 0.012));
        }
        envelope = envelope.exponential(SILENCE, at + seconds);
        let source = Source::Sample { key: &meta.key, rate, detune_cents: cents };
        self.start(Pool::Sampled, meta.category, source, envelope, at, at + seconds + 0.02);
        true
    }

    /// `playRealmEventSfx`.
    pub fn play_realm_event(&mut self, gain: f64, kind: &str, peak: bool) {
        if gain <= INAUDIBLE {
            return;
        }
        let Some(sound) = realm_event_sound(kind) else { return };
        let loudness = if peak { 1.25 } else { 1.0 };
        let takes = realm_takes(kind, sound);
        if !takes.is_empty() {
            self.realm_turn += 1;
            if self.sampled(takes[self.realm_turn % takes.len()], gain * loudness, None) {
                return;
            }
        }
        let g = gain * loudness * realm_sound_level(sound);
        match sound {
            "thunder" => {
                self.noise(noise(Highpass, (2400.0, None, 1600.0), 0.09, g * 0.9, 0.002));
                self.noise(noise(Lowpass, (420.0, None, 45.0), 1.4, g * 0.85, 0.03).delay(0.04));
                self.tone(tone(Sine, Realm, 70.0, 34.0, 0.9, g * 0.55));
            }
            "crackle" => {
                for n in 0..6 {
                    let n = f64::from(n);
                    self.noise(noise(Bandpass, (3200.0 + n * 400.0, None, 2600.0), 0.035, g * 0.6, 0.002).q(4.0).delay(n * 0.055));
                }
                self.tone(tone(Triangle, Realm, 1200.0, 300.0, 0.3, g * 0.12));
            }
            "fire" => {
                self.noise(noise(Bandpass, (300.0, Some(2600.0), 700.0), 0.75, g * 0.8, 0.12).q(0.8));
                for n in 0..4 {
                    self.noise(noise(Bandpass, (2600.0, None, 2200.0), 0.03, g * 0.18, 0.004).q(0.8).delay(0.15 + f64::from(n) * 0.12));
                }
            }
            "wind" => {
                self.noise(noise(Bandpass, (350.0, Some(1100.0), 300.0), 1.3, g * 0.75, 0.35));
                self.tone(tone(Sine, Realm, 520.0, 780.0, 0.9, g * 0.08));
            }
            "ice" => {
                self.noise(noise(Highpass, (4000.0, None, 3000.0), 0.05, g * 0.7, 0.002));
                self.tone(tone(Sine, Realm, 2600.0, 3300.0, 0.25, g * 0.2));
                self.tone(tone(Sine, Realm, 3900.0, 3500.0, 0.35, g * 0.12));
            }
            "wave" => {
                self.noise(noise(Lowpass, (250.0, Some(1600.0), 200.0), 1.2, g * 0.8, 0.3).q(0.7));
                self.tone(tone(Sine, Realm, 110.0, 68.0, 0.8, g * 0.25));
            }
            "creak" => {
                self.tone(tone(Triangle, Realm, 96.0, 70.0, 0.45, g * 0.3));
                self.noise(noise(Bandpass, (900.0, Some(1800.0), 700.0), 0.5, g * 0.4, 0.05).q(0.9).delay(0.08));
            }
            "chime" => self.tone(tone(Triangle, Realm, 880.0, 1320.0, 0.18, g * 0.3)),
            _ => self.noise(noise(Highpass, (1800.0, None, 5000.0), 0.6, g * 0.6, 0.02)),
        }
    }

    /// `playVoidSpewSfx`.
    pub fn play_void_spew(&mut self, raw_gain: f64) {
        if raw_gain <= INAUDIBLE {
            return;
        }
        let gain = raw_gain * 0.7;
        self.tone(tone(Sine, Realm, 260.0, 32.0, 0.55, gain * 0.5));
        self.noise(noise(Lowpass, (3000.0, None, 120.0), 0.55, gain * 0.5, 0.05));
        self.noise(noise(Lowpass, (120.0, Some(2400.0), 300.0), 0.9, gain * 0.9, 0.01).delay(0.55));
        self.later(550.0, move |s| s.tone(tone(Triangle, Realm, 55.0, 220.0, 0.4, gain * 0.45)));
    }

    /// `playLookingGlassSfx`.
    pub fn play_looking_glass(&mut self, raw_gain: f64) {
        if raw_gain <= INAUDIBLE {
            return;
        }
        let gain = raw_gain * 0.6;
        self.later(160.0, move |s| {
            s.tone(tone(Sine, Realm, 1320.0, 2640.0, 0.42, gain * 0.32));
            s.tone(tone(Sine, Realm, 2640.0, 1320.0, 0.42, gain * 0.26));
            s.noise(noise(Bandpass, (2400.0, Some(6200.0), 3800.0), 0.5, gain * 0.22, 0.02));
        });
        self.later(380.0, move |s| s.tone(tone(Triangle, Realm, 660.0, 990.0, 0.3, gain * 0.2)));
    }

    /// `playRealmTurnSfx`.
    fn realm_turn_sfx(&mut self, before: &RunState, after: &RunState, gain: f64) {
        let event = |run: &RunState, field: &str| run.get("lastRealmEvent").and_then(|e| e.get(field)).and_then(Value::as_str).map(str::to_string);
        if let Some(kind) = event(after, "kind") {
            if event(after, "key") != event(before, "key") {
                self.play_realm_event(gain, &kind, number(after, "realmPeaksThisFloor") > number(before, "realmPeaksThisFloor"));
            }
        }
        if number(after, "voidSpewsThisFloor") > number(before, "voidSpewsThisFloor") && level_of(after) == level_of(before) {
            self.play_void_spew(gain);
        }
    }

    /// `playFlipSfx`. `tier` is the live chain meter's, if there is one.
    pub fn play_flip(&mut self, gain: f64, tier: Option<&'static str>) {
        let v = self.round_robin.flip_voicing(tier);
        if self.sampled("flip", gain * v.gain_scale, Some((v.semitones, v.detune_cents))) {
            return;
        }
        self.tone(tone(Sine, Flip, 520.0 * v.pitch_ratio, None, 0.05, gain * v.gain_scale));
    }

    /// `playStudyClosingTickSfx`.
    pub fn play_study_closing_tick(&mut self, gain: f64, seconds_left: f64) {
        if gain <= INAUDIBLE {
            return;
        }
        let step = (3.0 - jsmath::round(seconds_left).min(3.0).max(0.0)).max(0.0);
        let sampled = self.sampled("study-tick", gain * (0.5 + step * 0.1), Some((step * 2.0, 0.0)));
        self.tone(tone(Triangle, Flip, 660.0 + step * 120.0, None, 0.045, gain * (0.14 + step * 0.03) * if sampled { 0.45 } else { 1.0 }));
    }

    /// `playGambitCommitSfx`.
    pub fn play_gambit_commit(&mut self, gain: f64) {
        if gain <= INAUDIBLE || self.sampled("gambitCommit", gain, None) {
            return;
        }
        self.tone(tone(Sine, Flip, 880.0, 1120.0, 0.068, gain * 0.52));
    }

    /// `playComboMatchLayers`.
    fn combo_match_layers(&mut self, gain: f64, v: &Voicing) {
        if v.shimmer {
            self.tone(tone(Sine, Match, 1240.0 * v.pitch_ratio, 1780.0 * v.pitch_ratio, 0.07, gain * if v.body { 0.28 } else { 0.2 }));
        }
        if v.body {
            self.tone(tone(Triangle, Match, 214.0 * v.pitch_ratio, 160.0 * v.pitch_ratio, 0.11, gain * 0.26));
        }
        if v.tail {
            self.tone(tone(Sine, Match, cascade_note_hz(MILESTONE_SURGE, v.step), None, 0.34, gain * 0.15));
        }
    }

    /// `playMatchSfx`. `tier` is the live chain meter's, if there is one.
    pub fn play_match(&mut self, gain: f64, chain_depth: f64, tier: Option<&'static str>) {
        if gain <= INAUDIBLE {
            return;
        }
        let depth = chain_depth.max(1.0);
        let key = match_tier_sample_key(depth);
        let v = self.round_robin.match_voicing(depth, tier, match_tier_root_depth(key));
        if !self.sampled(key, gain * v.gain_scale, Some((v.semitones, v.detune_cents))) {
            self.tone(tone(Triangle, Match, 612.0 * v.pitch_ratio, 820.0 * v.pitch_ratio, 0.12 + v.step * 0.008, gain * v.gain_scale));
        }
        self.combo_match_layers(gain, &v);
        self.combo_heat_sparkle(gain, depth);
    }

    /// `playComboHeatSparkleSfx`.
    fn combo_heat_sparkle(&mut self, gain: f64, combo: f64) {
        let stage = HEAT_ORDER.iter().position(|s| *s == combo_heat_stage(combo)).unwrap_or(0) as f64;
        if stage < 2.0 {
            return;
        }
        // `comboHeatLevels(combo).heat`.
        let heat = jsmath::round((1.0 - (-nni(combo) / 12.0).exp()) * 1000.0) / 1000.0;
        let note = cascade_note_hz(MILESTONE_CHAIN, stage + 2.0);
        self.tone(tone(Sine, Match, note, note * 1.01, 0.05 + heat * 0.05, gain * (0.06 + heat * 0.12)));
    }

    /// `playComboStageSfx`.
    pub fn play_combo_stage(&mut self, gain: f64, stage_index: f64) {
        if gain <= INAUDIBLE {
            return;
        }
        let root = MILESTONE_SURGE + stage_index.floor().min(5.0).max(0.0) * 2.0;
        for step in 0..3 {
            let note = cascade_note_hz(root, f64::from(step) * 2.0);
            let last = step == 2;
            self.later(f64::from(step) * 70.0, move |s| {
                let seconds = if last { 0.3 + stage_index * 0.06 } else { 0.09 };
                s.tone(tone(if last { Triangle } else { Sine }, Match, note, None, seconds, gain * if last { 0.42 } else { 0.26 }));
            });
        }
    }

    /// `playMismatchSfx`: `tier` is the meter's before the miss.
    fn mismatch(&mut self, gain: f64, tier: &'static str) {
        let v = self.round_robin.mismatch_voicing(Some(tier), 0.0);
        if !self.sampled("mismatch", gain * v.gain_scale, Some((v.semitones, v.detune_cents))) {
            self.tone(tone(Sawtooth, Mismatch, 180.0 * v.pitch_ratio, 120.0 * v.pitch_ratio, 0.18 / v.pitch_ratio, gain * v.gain_scale));
        }
        if v.body {
            let (seconds, level) = if v.tail { (0.36, 0.3) } else { (0.24, 0.2) };
            self.tone(tone(Triangle, Mismatch, 148.0 * v.pitch_ratio, 62.0, seconds, gain * level));
        }
    }

    /// `playChunkBreakSfx`.
    fn chunk_break(&mut self, gain: f64, pairs: f64, tier: &str) {
        let count = pairs.min(CHUNK_BREAK_MAX_NOTES).max(1.0);
        let fever = tier == "fever";
        let mut index = 0.0;
        while index < count {
            let note = chunk_break_note_hz(index);
            let taper = 1.0 / (1.0 + index * 0.08);
            self.later(index * 55.0, move |s| s.tone(tone(Triangle, Match, note, None, 0.09, gain * if fever { 0.3 } else { 0.22 } * taper)));
            index += 1.0;
        }
        if fever {
            self.later(count * 55.0 + 40.0, move |s| s.tone(tone(Sine, Match, 660.0, 1320.0, 0.42, gain * 0.34)));
        }
    }

    /// `playResolvedCascadeAccentSfx`.
    fn cascade_accent(&mut self, gain: f64, chain_depth: f64, channels: f64) {
        if chain_depth < 3.0 && channels < 2.0 {
            return;
        }
        let combo = chain_depth >= 10.0 || channels >= 3.0;
        let reward = combo || chain_depth >= 6.0 || channels >= 2.0 || (channels >= 1.0 && chain_depth >= 3.0);
        let (from, to, seconds, level) = if combo {
            (2060.0, 3340.0, 0.15, 0.28)
        } else if reward {
            (1740.0, 2780.0, 0.12, 0.22)
        } else {
            (1460.0, 2220.0, 0.09, 0.16)
        };
        let wave = if combo { Triangle } else { Sine };
        self.tone(tone(wave, Match, from + chain_depth.min(10.0) * 18.0, to + channels.min(4.0) * 120.0, seconds, gain * level));
    }

    /// `playResolveSfx`: a resolved turn, read from the run before and after it.
    pub fn play_resolve(&mut self, before: &RunState, after: &RunState, gain: f64) {
        if gain <= INAUDIBLE {
            self.silence_all();
            return;
        }
        let (tier_before, tier_after) = (run_chain_tier(before), run_chain_tier(after));
        let streak = stat(after, "currentStreak");
        let grew = |key: &str| number(after, key) > number(before, key);
        if stat(after, "matchesFound") > stat(before, "matchesFound") {
            self.play_match(gain, streak.max(1.0), Some(tier_after));
            let milestone = chain_milestone(tier_before, tier_after);
            if let Some((semitones, beats, kind)) = milestone {
                // `playChainMilestoneAccentSfx`.
                let level = if kind == "combo" { 0.38 } else { 0.2 + beats * 0.035 };
                self.tone(tone(Sine, Match, cascade_note_hz(semitones, 0.0), cascade_note_hz(semitones, beats), 0.066 + beats * 0.012, gain * level));
            }
            let chunk = number(after, "chunkPairsBrokenThisFloor") - number(before, "chunkPairsBrokenThisFloor");
            if chunk > 0.0 {
                self.chunk_break(gain, chunk, tier_after);
            }
            if tier_after == "fever" && tier_before != "fever" {
                // `playChainFeverArrivalSfx`.
                self.later(30.0, move |s| s.tone(tone(Sine, Match, 440.0, 880.0, 0.58, gain * 0.4)));
                self.later(150.0, move |s| s.tone(tone(Triangle, Match, 1320.0, 1980.0, 0.3, gain * 0.22)));
            }
            let found = grew("findablesClaimedThisFloor");
            if found {
                self.tone(tone(Sine, Match, 1480.0, 2180.0, 0.09, gain * 0.28));
            }
            // `hasResolvedResourceReward`.
            let resource = finite(number(after, "flashPairCharges")) > finite(number(before, "flashPairCharges"));
            if resource {
                self.tone(tone(Triangle, Match, 1180.0, 1880.0, 0.085, gain * 0.22));
            }
            let channels = f64::from(u8::from(found) + u8::from(resource) + u8::from(milestone.is_some()));
            self.cascade_accent(gain, finite(streak).floor().max(1.0), channels);
            if channels == 2.0 {
                // `playStackedRewardSetupSfx`.
                self.tone(tone(Sine, Match, 1660.0 + channels * 90.0, 2360.0 + channels * 110.0, 0.095, gain * 0.18));
            }
            if channels >= 3.0 {
                // `playStackedRewardBurstSfx`.
                self.tone(tone(Sine, Match, 1840.0 + channels * 120.0, 2860.0 + channels * 160.0, 0.12, gain * 0.24));
            }
            if grew("lookingGlassTurnsThisFloor") {
                self.play_looking_glass(gain);
            }
        } else if stat(after, "tries") > stat(before, "tries") {
            self.mismatch(gain, tier_before);
            let traits = (trait_mismatches(after) - trait_mismatches(before)).max(0.0);
            if traits >= 2.0 {
                // `playTraitMismatchSurgeSfx`.
                self.tone(tone(Square, Mismatch, 640.0 + traits.min(4.0) * 70.0, 180.0, 0.13, gain * 0.2));
            }
            // `brokenChainDepth`.
            let had = finite(stat(before, "currentStreak")).floor();
            if had >= 3.0 && finite(streak).floor() < had {
                self.tone(tone(Triangle, Mismatch, 320.0 + had.min(10.0) * 18.0, 92.0, 0.22, gain * if had >= 6.0 { 0.3 } else { 0.22 }));
            }
        }
        self.realm_turn_sfx(before, after, gain);
    }

    /// `playChainOpportunityBeatSfx`.
    pub fn play_chain_opportunity_beat(&mut self, gain: f64, tier: &str, beat_count: f64) {
        if gain <= INAUDIBLE {
            return;
        }
        let beats = finite(beat_count).floor().min(5.0).max(2.0);
        let (from, to, level, wave) = match tier {
            "cashout" => (1520.0, 2480.0, 0.24, Triangle),
            "follow-up" => (980.0, 1460.0, 0.18, Sine),
            "route" => (1120.0, 1620.0, 0.18, Sine),
            "setup" => (760.0, 1120.0, 0.15, Triangle),
            "surge" => (1320.0, 2120.0, 0.22, Sine),
            _ => return,
        };
        let seconds = match tier {
            "cashout" => 0.13,
            "surge" => 0.115,
            _ => 0.085 + beats * 0.006,
        };
        self.tone(tone(wave, Match, from + beats * 18.0, to + beats * 36.0, seconds, gain * level));
    }

    /// `playMismatchRecoveryCrescendoSfx`.
    pub fn play_mismatch_recovery_crescendo(&mut self, gain: f64, tier: &str, beat_count: f64) {
        if gain <= INAUDIBLE {
            return;
        }
        let beats = finite(beat_count).floor().min(5.0).max(2.0);
        let (from, to, level, wave) = match tier {
            "break" => (420.0, 220.0, 0.18, Sawtooth),
            "recover" => (560.0, 840.0, 0.14, Sine),
            "risk" => (640.0, 260.0, 0.17, Square),
            "trait-surge" => (880.0, 240.0, 0.22, Square),
            _ => return,
        };
        let to: f64 = to + if tier == "recover" { beats * 24.0 } else { -beats * 10.0 };
        let seconds = if tier == "trait-surge" { 0.15 } else { 0.09 + beats * 0.012 };
        self.tone(tone(wave, Mismatch, from + beats * 14.0, to.max(40.0), seconds, gain * level));
    }

    /// `playMatchPayoffSfx`.
    pub fn play_match_payoff(&mut self, gain: f64, payoff: &MatchPayoff) {
        if gain <= INAUDIBLE {
            return;
        }
        let (seconds, from, to, level, wave) = match payoff.tier() {
            "cashout" => (0.11, 1760.0, 2680.0, 0.21, Triangle),
            "combo" => (0.1, 1580.0, 2380.0, 0.18, Sine),
            "reward" => (0.095, 1460.0, 2180.0, 0.17, Sine),
            "stack" => (0.14, 2140.0, 3560.0, 0.26, Triangle),
            "super" => (0.18, 2620.0, 4680.0, 0.31, Triangle),
            _ => return,
        };
        let lanes = payoff.lane_count().min(6.0).max(1.0);
        self.tone(tone(wave, Match, from + lanes * 44.0, to + lanes * 110.0, seconds, gain * level));
    }

    /// `playPowerArmSfx`.
    pub fn play_power_arm(&mut self, gain: f64) {
        if !self.sampled("power-arm", gain, None) {
            self.tone(tone(Sine, Power, 392.0, 556.0, 0.07, gain * 0.82));
        }
    }

    /// `playPeekPowerSfx`.
    pub fn play_peek_power(&mut self, gain: f64) {
        if !self.sampled("peek-power", gain, None) {
            self.tone(tone(Sine, Power, 1040.0, 1380.0, 0.1, gain * 0.72));
        }
    }

    /// `playShuffleSfx`.
    pub fn play_shuffle(&mut self, gain: f64, quick: bool) {
        if gain <= INAUDIBLE {
            self.silence_all();
        } else if quick {
            if !self.sampled("shuffle-quick", gain, None) {
                self.tone(tone(Sine, Shuffle, 440.0, None, 0.042, gain * 0.72));
            }
        } else if !self.sampled("shuffle-full", gain, None) {
            self.tone(tone(Sawtooth, Shuffle, 190.0, 510.0, 0.15, gain));
            self.tone(tone(Triangle, Shuffle, 980.0, 340.0, 0.11, gain * 0.34));
        }
    }

    /// `playFloorClearSfx`: queued behind whatever this moment still plays.
    pub fn play_floor_clear(&mut self, gain: f64) {
        if gain <= INAUDIBLE {
            return;
        }
        self.later(0.0, move |s| {
            if !s.sampled("floor-clear", gain, None) {
                s.tone(tone(Sine, Power, 300.0, 1080.0, 0.2, gain * 0.52));
            }
        });
    }

    /// `playRelicFireSfx` at the clock's time: at most one in [`RELIC_FIRE_SFX_GAP_MS`]. True if it played.
    pub fn play_relic_fire(&mut self, gain: f64, beat: &str) -> bool {
        if gain <= INAUDIBLE || self.last_relic_fire_ms.is_some_and(|last| self.now_ms - last < RELIC_FIRE_SFX_GAP_MS) {
            return false;
        }
        self.last_relic_fire_ms = Some(self.now_ms);
        let level = match beat {
            "big" => 0.9,
            "medium" => 0.7,
            _ => 0.5,
        };
        self.sampled("relic-fire", gain * level, None)
    }

    /// `playStoreOpenSfx`.
    pub fn play_store_open(&mut self, gain: f64) -> bool {
        gain > INAUDIBLE && self.sampled("store-open", gain * 0.8, None)
    }

    /// `playBossIntroSfx`.
    pub fn play_boss_intro(&mut self, gain: f64) -> bool {
        gain > INAUDIBLE && self.sampled("boss-intro", gain * 0.9, None)
    }

    /// `playItemEffectSfx`.
    pub fn play_item_effect(&mut self, raw_gain: f64, kind: &str) {
        if raw_gain <= INAUDIBLE {
            return;
        }
        let mut gain = raw_gain;
        let takes = item_takes(kind);
        if !takes.is_empty() {
            self.item_turn += 1;
            let take = takes[self.item_turn % takes.len()];
            if kind == "meteor" {
                self.later(METEOR_IMPACT_DELAY_SECONDS * 1000.0, move |s| {
                    s.sampled(take, raw_gain, None);
                });
                gain = raw_gain * 0.6;
            } else if self.sampled(take, raw_gain, None) {
                gain = raw_gain * 0.45;
            }
        }
        match kind {
            "bomb" => {
                self.noise(noise(Highpass, (3000.0, None, 1800.0), 0.07, gain * 0.9, 0.002));
                self.tone(tone(Sine, Realm, 110.0, 32.0, 0.55, gain * 0.7));
                self.noise(noise(Lowpass, (2200.0, None, 90.0), 0.9, gain * 0.75, 0.004).delay(0.02));
            }
            "still_bell" => {
                self.tone(tone(Sine, Realm, 880.0, None, 1.8, gain * 0.22));
                self.tone(tone(Sine, Realm, 1760.0, None, 1.2, gain * 0.08));
                self.tone(tone(Triangle, Realm, 1318.5, None, 1.4, gain * 0.06));
                self.later(420.0, move |s| s.noise(noise(Lowpass, (700.0, None, 80.0), 0.9, gain * 0.35, 0.2)));
            }
            "misers_purse" => {
                self.noise(noise(Lowpass, (900.0, None, 300.0), 0.12, gain * 0.25, 0.004));
                for (delay, hz) in [(0.0, 1760.0), (70.0, 2637.0), (130.0, 2093.0), (210.0, 3520.0), (260.0, 2637.0)] {
                    self.later(60.0 + delay, move |s| s.tone(tone(Triangle, Realm, hz, None, 0.09, gain * 0.1)));
                }
            }
            "storm_glass" => {
                self.noise(noise(Highpass, (6500.0, None, 4200.0), 0.18, gain * 0.6, 0.001));
                for (index, delay) in [0.0, 40.0, 95.0, 150.0].into_iter().enumerate() {
                    self.later(delay, move |s| s.tone(tone(Sine, Realm, 2637.0 + index as f64 * 330.0, None, 0.12, gain * 0.09)));
                }
                self.later(120.0, move |s| s.noise(noise(Lowpass, (900.0, None, 70.0), 1.3, gain * 0.55, 0.25)));
                self.later(160.0, move |s| s.tone(tone(Sine, Realm, 55.0, 41.0, 1.1, gain * 0.4)));
            }
            "crucible" => {
                self.noise(noise(Bandpass, (5200.0, None, 900.0), 0.5, gain * 0.45, 0.01).q(0.9));
                self.tone(tone(Sine, Realm, 82.0, 55.0, 0.6, gain * 0.5));
                for (index, delay) in [0.08, 0.17, 0.27].into_iter().enumerate() {
                    let n = index as f64;
                    self.later(delay * 1000.0, move |s| s.tone(tone(Sine, Realm, 180.0 + n * 40.0, 320.0 + n * 50.0, 0.07, gain * 0.16)));
                }
                self.later(240.0, move |s| s.tone(tone(Triangle, Realm, 880.0, None, 0.9, gain * 0.2)));
                self.later(320.0, move |s| s.tone(tone(Sine, Realm, 1318.5, None, 0.8, gain * 0.14)));
            }
            "meteor" => {
                self.tone(tone(Sine, Realm, 1800.0, 260.0, METEOR_IMPACT_DELAY_SECONDS, gain * 0.18));
                self.noise(noise(Bandpass, (4000.0, None, 600.0), 0.3, gain * 0.35, 0.08).q(1.2));
                self.later(METEOR_IMPACT_DELAY_SECONDS * 1000.0, move |s| {
                    s.noise(noise(Highpass, (2600.0, None, 1500.0), 0.08, gain * 1.0, 0.002));
                    s.tone(tone(Sine, Realm, 82.0, 26.0, 0.9, gain * 0.85));
                    s.tone(tone(Sine, Realm, 52.0, 18.0, 1.6, gain * 0.7));
                    s.noise(noise(Lowpass, (1800.0, None, 60.0), 1.4, gain * 0.9, 0.004));
                });
            }
            "row_shuffle" => self.play_shuffle(raw_gain, true),
            "reprise" => {
                self.tone(tone(Triangle, Power, 880.0, None, 0.45, gain * 0.2));
                self.later(160.0, move |s| s.tone(tone(Triangle, Power, 880.0, None, 0.6, gain * 0.12)));
                self.later(160.0, move |s| s.tone(tone(Sine, Power, 1318.5, None, 0.7, gain * 0.1)));
                self.noise(noise(Highpass, (7000.0, None, 3500.0), 0.5, gain * 0.12, 0.04));
            }
            "carve" => {
                self.noise(noise(Bandpass, (7000.0, Some(3800.0), 1600.0), 0.16, gain * 0.4, 0.004).q(4.0));
                self.tone(tone(Sine, Power, 2637.0, 1760.0, 0.18, gain * 0.1));
                self.later(90.0, move |s| s.tone(tone(Triangle, Power, 1760.0, None, 0.5, gain * 0.07)));
            }
            "hold" => {
                self.tone(tone(Sine, Power, 110.0, 165.0, 0.7, gain * 0.28));
                self.noise(noise(Lowpass, (300.0, None, 900.0), 0.8, gain * 0.18, 0.25));
            }
            "hold_release" => {
                self.noise(noise(Highpass, (3200.0, None, 1800.0), 0.08, gain * 0.7, 0.002));
                self.tone(tone(Sine, Realm, 110.0, 41.0, 0.8, gain * 0.6));
                self.noise(noise(Lowpass, (2400.0, None, 90.0), 1.0, gain * 0.5, 0.004).delay(0.02));
            }
            "ignite" => {
                self.noise(noise(Bandpass, (1200.0, Some(6000.0), 4000.0), 0.7, gain * 0.35, 0.12).q(1.2));
                self.tone(tone(Sine, Power, 659.3, 880.0, 0.6, gain * 0.14));
                self.tone(tone(Sine, Realm, 82.4, None, 0.8, gain * 0.25));
            }
            "resolve" => {
                self.tone(tone(Sine, Power, 3520.0, 2637.0, 0.12, gain * 0.12));
                self.noise(noise(Highpass, (6500.0, None, 3000.0), 0.3, gain * 0.5, 0.002));
                for (index, delay) in [0.0, 35.0, 80.0].into_iter().enumerate() {
                    self.later(delay + 20.0, move |s| s.tone(tone(Triangle, Power, 2093.0 + index as f64 * 440.0, None, 0.08, gain * 0.07)));
                }
                self.tone(tone(Sine, Realm, 98.0, 49.0, 0.35, gain * 0.45));
            }
            "swap" => {
                self.noise(noise(Bandpass, (600.0, Some(3200.0), 900.0), 0.22, gain * 0.3, 0.02).q(3.0));
                self.tone(tone(Triangle, Power, 520.0, 1040.0, 0.18, gain * 0.12));
            }
            "pin" => self.tone(tone(Triangle, Power, 1240.0, 980.0, 0.09, gain * 0.2)),
            "flash" => {
                self.tone(tone(Sine, Power, 880.0, 1760.0, 0.22, gain * 0.18));
                self.noise(noise(Highpass, (5000.0, None, 2500.0), 0.25, gain * 0.2, 0.01));
            }
            "undo" => self.tone(tone(Triangle, Power, 980.0, 420.0, 0.3, gain * 0.16)),
            "wild" => {
                for (n, hz) in [660.0, 830.0, 990.0, 1320.0].into_iter().enumerate() {
                    self.later(n as f64 * 55.0, move |s| s.tone(tone(Triangle, Power, hz, None, 0.18, gain * 0.14)));
                }
            }
            // A peek, a shuffle and a gambit have cues of their own.
            _ => {}
        }
    }

    /// `playItemDropSfx`.
    pub fn play_item_drop(&mut self, raw_gain: f64, rarity: &str) {
        let (key, steps): (&str, &[f64]) = match rarity {
            "common" => ("drop-common", &[784.0, 988.0]),
            "uncommon" => ("drop-uncommon", &[659.0, 880.0, 1109.0]),
            "rare" => ("drop-rare", &[587.0, 784.0, 988.0, 1319.0]),
            "epic" => ("drop-epic", &[523.0, 659.0, 880.0, 1047.0, 1397.0]),
            "legendary" => ("drop-legendary", &[523.0, 659.0, 784.0, 1047.0, 1319.0, 1568.0]),
            _ => return,
        };
        if raw_gain <= INAUDIBLE {
            return;
        }
        let gain = if self.sampled(key, raw_gain * 0.9, None) { raw_gain * 0.6 } else { raw_gain };
        for (n, &hz) in steps.iter().enumerate() {
            let n = n as f64;
            self.later(n * 70.0, move |s| s.tone(tone(Triangle, Power, hz, None, 0.16 + n * 0.02, gain * 0.16)));
        }
        if rarity == "epic" || rarity == "legendary" {
            self.later(steps.len() as f64 * 70.0, move |s| s.noise(noise(Highpass, (6000.0, None, 3500.0), 0.7, gain * 0.18, 0.05)));
        }
    }

    /// `playHoldReleaseSfx`.
    fn hold_release(&mut self, raw_gain: f64, held: f64) {
        let gain = raw_gain * HOLD_RELEASE_LIFT;
        let notes = (2.0 + jsmath::log2(held.max(1.0)).floor()).min(CHUNK_BREAK_MAX_NOTES);
        self.noise(noise(Lowpass, (200.0, Some(2600.0), 900.0), 0.5, gain * 0.35, 0.35));
        self.tone(tone(Triangle, Power, 110.0, 220.0, 0.5, gain * 0.3));
        let mut index = 0.0;
        while index < notes {
            let note = chunk_break_note_hz(index);
            self.later(380.0 + index * 70.0, move |s| s.tone(tone(Sine, Match, note, None, 0.32, gain * 0.24)));
            index += 1.0;
        }
    }

    /// `playDeepGameCue`.
    fn deep_game_cue(&mut self, cue: &str, raw_gain: f64) {
        let take = match cue {
            "keeper_swap" => Some("keeper-swap"),
            "cartographer_turn" => Some("cartographer-turn"),
            "spiral_seal" => Some("spiral-seal"),
            "dread_tier" => Some("dread-climb"),
            _ => None,
        };
        let gain = if take.is_some_and(|key| self.sampled(key, raw_gain, None)) { raw_gain * 0.45 } else { raw_gain };
        match cue {
            "warden_redeal" => {
                self.tone(tone(Sine, Realm, 73.4, 69.3, 1.4, gain * 0.42));
                self.tone(tone(Triangle, Realm, 146.8, 138.6, 0.9, gain * 0.16));
                self.noise(noise(Bandpass, (1800.0, Some(4200.0), 2600.0), 0.45, gain * 0.3, 0.01).delay(0.12));
            }
            "keeper_swap" => {
                self.noise(noise(Lowpass, (180.0, Some(700.0), 220.0), 0.7, gain * 0.8, 0.08));
                self.tone(tone(Triangle, Realm, 55.0, 49.0, 0.7, gain * 0.45));
            }
            "cartographer_turn" => {
                self.noise(noise(Bandpass, (900.0, Some(3200.0), 1400.0), 0.35, gain * 1.1, 0.02));
                self.later(200.0, move |s| s.tone(tone(Triangle, Realm, 220.0, 165.0, 0.25, gain * 0.5)));
            }
            "spiral_seal" => {
                self.tone(tone(Sine, Realm, 196.0, 41.0, 0.6, gain * 0.4));
                self.noise(noise(Lowpass, (1600.0, None, 90.0), 0.4, gain * 0.3, 0.01));
            }
            "sleeper_wake" => {
                self.noise(noise(Bandpass, (400.0, Some(1300.0), 700.0), 0.6, gain * 0.42, 0.45));
                self.later(480.0, move |s| s.tone(tone(Sine, Realm, 440.0, None, 0.5, gain * 0.3)));
            }
            "mask_drop" => self.tone(tone(Sine, Realm, 2637.0, 1976.0, 0.12, gain * 0.26)),
            "wanderer_step" => self.noise(noise(Lowpass, (1400.0, None, 220.0), 0.14, gain * 0.6, 0.005)),
            "dread_tier" => {
                self.tone(tone(Sine, Realm, 55.0, None, 1.6, gain * 0.3));
                self.tone(tone(Sine, Realm, 82.4, None, 1.6, gain * 0.22));
                self.noise(noise(Lowpass, (120.0, Some(600.0), 160.0), 1.4, gain * 0.2, 0.9));
            }
            _ => {}
        }
    }

    /// `playDeepGameSfx`.
    pub fn play_deep_game(&mut self, before: Option<&RunState>, after: &RunState, raw_gain: f64) {
        if raw_gain <= INAUDIBLE {
            return;
        }
        let gain = raw_gain * 0.7;
        let held = before.and_then(|run| run.get("heldSeedIds")).and_then(Value::as_array).map_or(0, |ids| ids.len() / 2) as f64;
        for (index, cue) in deep_game_cues(before, after).into_iter().enumerate() {
            let play = move |s: &mut Sfx| {
                if cue == "hold_release" {
                    s.hold_release(gain, held);
                } else {
                    s.deep_game_cue(cue, gain);
                }
            };
            if index == 0 {
                play(self);
            } else {
                self.later(index as f64 * 180.0, play);
            }
        }
    }
}
