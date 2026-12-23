//! Every sound effect as sound: rendered here and by the TypeScript in headless Chrome (`renderCues` in
//! `rust/parity/audio-cues-page.ts`), with the recordings and without, and the realm bed. The tolerances are the ones
//! the day's music is held to (`support`). Record first: `rust/parity/audio.sh`.

mod support;

use std::collections::BTreeMap;

use kira::Frame;
use md_audio::assets::AudioAssets;
use md_audio::cues::realm_bed::{render_bed, BedEvent, RealmBed};
use md_audio::cues::render::{cut_voice, render_voice, xorshift_noise, Recording};
use md_audio::cues::{manifest, CueEvent, Sfx, Source, Voice};
use md_audio::decode::{decode_ogg, resample};
use serde_json::Value;
use support::calls::{durations, play};
use support::*;

const RATE: u32 = 48_000;

/// The recordings a corpus has in memory, by key.
type Recordings = BTreeMap<String, kira::sound::static_sound::StaticSoundData>;

fn recordings() -> Recordings {
    let assets = AudioAssets::shipped();
    manifest::samples().iter().map(|s| (s.key.clone(), resample(decode_ogg(&assets.cues[&s.cue]).unwrap(), RATE))).collect()
}

/// Mixes the voices; `slowest` keeps the longest time one took to make, in milliseconds.
fn mix(events: Vec<CueEvent>, recordings: &Recordings, length: usize, slowest: &mut f64) -> [Vec<f32>; 2] {
    let mut voices: Vec<(Voice, Vec<Frame>)> = Vec::new();
    for event in events {
        match event {
            CueEvent::Start(voice) => {
                let recording = match &voice.source {
                    Source::Sample { key, .. } => recordings.get(*key).map(|r| Recording { frames: r.frames.clone(), sample_rate: r.sample_rate }),
                    _ => None,
                };
                let started = std::time::Instant::now();
                let frames = render_voice(&voice, recording, RATE);
                *slowest = slowest.max(started.elapsed().as_secs_f64() * 1000.0);
                voices.push((voice, frames));
            }
            CueEvent::Stop { id, at, fade_from } => {
                let (voice, frames) = voices.iter_mut().find(|(v, _)| v.id == id).unwrap();
                cut_voice(frames, voice, at, fade_from, RATE);
            }
        }
    }
    let mut out = [vec![0f32; length], vec![0f32; length]];
    for (voice, frames) in voices {
        let first = voice.frame(voice.start, f64::from(RATE));
        for (i, frame) in frames.iter().enumerate().take(length.saturating_sub(first)) {
            out[0][first + i] += frame.left;
            out[1][first + i] += frame.right;
        }
    }
    out
}

/// Measures one cue against Chrome's: the residual, the level, the bands and the onsets. Returns what is outside.
fn compare(name: &str, ours: &[Vec<f32>; 2], theirs: &[Vec<f32>; 2]) -> Vec<String> {
    let both = |of: &dyn Fn(&[f32], &[f32]) -> f64| of(&ours[0], &theirs[0]).max(of(&ours[1], &theirs[1]));
    let residual = both(&residual_db);
    let level = both(&|a, b| (db(power(a)) - db(power(b))).abs());
    let bands = band_differences(&ours[0], &theirs[0], f64::from(RATE));
    let (share, onsets) = onset_share(&ours[0], &theirs[0], f64::from(RATE));
    eprintln!(
        "cue {name}: residual {residual:.1} dB, level {level:.4} dB, worst band {:.3} dB (quiet {:.3}), onsets {:.0}% of {onsets}",
        bands[0].0,
        bands[1].0,
        share * 100.0
    );
    let checks = [
        (residual <= RENDER_RESIDUAL_DB, format!("residual {residual:.1} dB")),
        (level <= LOUDNESS_LU, format!("level {level:.3} dB")),
        (bands[0].0 <= BAND_DB, format!("band {:.0} Hz off by {:.2} dB", bands[0].1, bands[0].0)),
        (bands[1].0 <= QUIET_BAND_DB, format!("quiet band {:.0} Hz off by {:.2} dB", bands[1].1, bands[1].0)),
        (share >= ONSET_SHARE, format!("onsets {:.1}% of {onsets}", share * 100.0)),
    ];
    checks.into_iter().filter(|(holds, _)| !holds).map(|(_, what)| format!("{name}: {what}")).collect()
}

#[test]
fn every_cue_sounds_as_chromes_does() {
    compare_every_cue(false);
}

/// The same with each recording as long as its file says, which is how the game here plays it: Chrome's lengths have
/// the codec's padding on the end, up to 20 ms, and its envelopes run that much longer. Level, bands and onsets are
/// held as above. The residual is printed but not held: a fade that starts 15 ms earlier on purpose does not null (the
/// burnout's reaches only -31 dB, with its level within 0.02 dB).
#[test]
fn every_cue_sounds_as_chromes_does_without_its_padding() {
    compare_every_cue(true);
}

fn compare_every_cue(own_lengths: bool) {
    let index: Value = serde_json::from_slice(&read("cues.json")).unwrap();
    let recordings = recordings();
    let mut sfx = Sfx::new();
    let (mut failed, mut compared, mut slowest) = (Vec::new(), 0, 0f64);
    for mode in index.as_array().unwrap() {
        let mut lengths = durations(&mode["samples"]);
        if own_lengths {
            for (key, seconds) in &mut lengths {
                *seconds = recordings[key].frames.len() as f64 / f64::from(RATE);
            }
        }
        sfx.set_samples(lengths);
        for cue in mode["rendered"].as_array().unwrap() {
            let name = format!("{}-{}", mode["mode"].as_str().unwrap(), cue["name"].as_str().unwrap());
            // Let the last cue end, then start the clock again, as each of Chrome's contexts does.
            sfx.advance(1e6);
            sfx.take_events();
            let apart = cue["apart"].as_f64().unwrap();
            let mut calls = cue["calls"].as_array().unwrap().iter().enumerate().peekable();
            let wakes = cue["wakes"].as_array().unwrap().iter().map(|w| w.as_f64().unwrap());
            for time in std::iter::once(0.0).chain(wakes) {
                sfx.run_due(time * 1000.0, time);
                while let Some((_, call)) = calls.next_if(|(i, _)| *i as f64 * apart <= time * 1000.0) {
                    play(&mut sfx, call);
                }
            }
            let theirs = read_stereo(&format!("cue-{name}.f32"));
            let events = sfx.take_events();
            if name == "none-crowd" {
                assert!(events.iter().any(|e| matches!(e, CueEvent::Stop { fade_from: Some(_), .. })), "the crowd steals no voice");
            }
            if theirs[0].is_empty() {
                assert!(events.is_empty(), "{name}: silent in Chrome");
                continue;
            }
            let ours = mix(events, &recordings, theirs[0].len(), &mut slowest);
            let outside = compare(&if own_lengths { format!("own-{name}") } else { name }, &ours, &theirs);
            failed.extend(outside.into_iter().filter(|what| !(own_lengths && what.contains("residual"))));
            compared += 1;
        }
    }
    eprintln!("cue renders{}: {compared} compared, {} outside; the slowest voice took {slowest:.1} ms to make", if own_lengths { " at our lengths" } else { "" }, failed.len());
    assert!(compared > 130, "{compared}");
    assert!(failed.is_empty(), "outside the tolerances: {failed:#?}");
}

#[test]
fn the_realm_bed_sounds_as_chromes_does() {
    let mut failed = Vec::new();
    for realm in ["frost", "ember", "tide", "storm", "grove"] {
        let mut bed = RealmBed::default();
        bed.set(Some(realm), 1.0, 1.0, true, 0.0);
        bed.set(Some(realm), 0.1, 0.5, true, 2.4);
        let Some(BedEvent::Stopped(bed)) = bed.set(None, 0.0, 0.0, true, 4.0).pop() else { panic!("{realm} did not stop") };
        let theirs: Vec<f32> = read(&format!("bed-{realm}.f32")).chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect();
        let ours = render_bed(&bed, 6.0, RATE);
        failed.extend(compare(&format!("bed-{realm}"), &[ours.clone(), ours], &[theirs.clone(), theirs]));
    }
    assert!(failed.is_empty(), "outside the tolerances: {failed:#?}");
}

/// The generator the bed had before 2026-10-01 repeated every few thousand samples and buzzed.
#[test]
fn the_noise_does_not_repeat() {
    let noise = xorshift_noise(0x9e37_79b9, 48_000);
    assert!(!noise[1..].windows(4).any(|w| w == &noise[..4]));
}
