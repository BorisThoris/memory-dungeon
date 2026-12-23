//! What each sound effect decides to play, against the TypeScript's own record (`recordCues` and `recordBed` in
//! `rust/parity/audio-cues-page.ts`): the same voices in the same order, every ramp's value and time the same double,
//! the same voices cut short. Record first: `rust/parity/audio.sh`.

mod support;

use std::collections::BTreeMap;

use md_audio::cues::realm_bed::{BedEvent, RealmBed};
use md_audio::cues::{manifest, CueEvent, Sfx, Source, Voice};
use md_audio::decode::{decode_ogg, resample};
use md_audio::webaudio::Param;
use serde_json::{json, Value};
use support::calls::{durations, play};
use support::read;

/// A gain read off a ramp while it moves is a power, which V8 and Rust may round differently in the last digits. It
/// is the one number here not held to the same bits.
const FADE_FROM: f64 = 1e-12;

fn ramps(param: &Param) -> Value {
    param.events().map(|(name, value, time)| json!([name, value, time])).collect()
}

/// The voice as the TS side writes it down, but for its id.
fn described(voice: &Voice) -> Value {
    let mut out = json!({ "start": voice.start, "stop": voice.stop, "gain": ramps(&voice.gain) });
    let more = match &voice.source {
        Source::Tone { wave, hz } => json!({ "tone": wave.as_str(), "hz": ramps(hz) }),
        Source::Noise { filter, hz, q } => json!({ "noise": filter.as_str(), "q": q, "hz": ramps(hz) }),
        Source::Sample { key, rate, detune_cents } => json!({ "sample": manifest::sample(key).unwrap().cue, "rate": rate, "detune": detune_cents }),
    };
    out.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    out
}

/// Equal, with every number compared as the double it is (JSON writes 1.0 as 1).
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => a.as_f64().unwrap().to_bits() == b.as_f64().unwrap().to_bits(),
        (Value::Array(a), Value::Array(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| same(a, b)),
        (Value::Object(a), Value::Object(b)) => a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).is_some_and(|w| same(v, w))),
        _ => a == b,
    }
}

fn lines(name: &str) -> Vec<Value> {
    let text = String::from_utf8(read(name)).unwrap();
    text.lines().map(|line| serde_json::from_str(line).unwrap()).collect()
}

/// The first way this call's events differ, or None. `ids` maps the TS's voices to ours.
fn difference(theirs: &[Value], ours: &[CueEvent], ids: &mut BTreeMap<u64, u64>) -> Option<String> {
    for (i, event) in theirs.iter().enumerate() {
        let Some(our) = ours.get(i) else { return Some(format!("event {i} is missing: {event}")) };
        match our {
            CueEvent::Start(voice) => {
                let mut event = event.clone();
                let Some(id) = event.as_object_mut().unwrap().shift_remove("id") else { return Some(format!("event {i}: a start for {event}")) };
                ids.insert(id.as_u64().unwrap(), voice.id);
                if !same(&event, &described(voice)) {
                    return Some(format!("event {i}:\n  TS   {event}\n  Rust {}", described(voice)));
                }
            }
            CueEvent::Stop { id, at, fade_from } => {
                let stopped = event["stop"].as_u64().filter(|_| event.get("id").is_none()).and_then(|stop| ids.get(&stop));
                let faded = match (event["fade"].as_f64(), fade_from) {
                    (Some(a), Some(b)) => (a - b).abs() <= FADE_FROM * a,
                    (None, None) => true,
                    _ => false,
                };
                if stopped != Some(id) || event["at"].as_f64() != Some(*at) || !faded {
                    return Some(format!("event {i}: TS {event}, Rust stop {id} at {at} from {fade_from:?}"));
                }
            }
        }
    }
    (ours.len() > theirs.len()).then(|| format!("{} events too many, the first {:?}", ours.len() - theirs.len(), ours[theirs.len()]))
}

#[test]
fn every_cue_decides_what_the_typescript_decides() {
    let mut sfx = Sfx::new();
    let mut ids = BTreeMap::new();
    let (mut calls, mut voices, mut stops) = (BTreeMap::<String, usize>::new(), 0, 0);
    let mut differed = Vec::new();
    for line in lines("cues.jsonl") {
        if line["mode"].is_string() {
            sfx.set_samples(durations(&line["samples"]));
            ids.clear();
            continue;
        }
        sfx.advance(line["at"].as_f64().unwrap());
        play(&mut sfx, &line["call"]);
        let ours = sfx.take_events();
        *calls.entry(line["call"][0].as_str().unwrap().to_string()).or_default() += 1;
        voices += ours.iter().filter(|e| matches!(e, CueEvent::Start(_))).count();
        stops += ours.iter().filter(|e| matches!(e, CueEvent::Stop { .. })).count();
        if let Some(why) = difference(line["events"].as_array().unwrap(), &ours, &mut ids) {
            let call: String = line["call"].to_string().chars().take(200).collect();
            differed.push(format!("at {} {call}: {why}", line["at"]));
        }
    }
    let total: usize = calls.values().sum();
    eprintln!("cue parity: {total} calls of {} kinds, {voices} voices started and {stops} cut, {} differ", calls.len(), differed.len());
    assert!(calls.len() >= 23, "the corpus leaves a cue out: {calls:?}");
    assert!(differed.is_empty(), "{} of {total} calls differ; first: {:#?}", differed.len(), &differed[..differed.len().min(3)]);
}

#[test]
fn the_realm_bed_changes_as_the_typescript_changes_it() {
    let mut bed = RealmBed::default();
    let (mut changes, mut calls) = (0, 0);
    for line in lines("bed.jsonl") {
        let args = &line["args"];
        let [strength, gain] = [1, 2].map(|i| args[i].as_f64().unwrap());
        let ours = bed.set(args[0].as_str(), strength, gain, args[3] == true, line["at"].as_f64().unwrap() / 1000.0);
        let theirs = line["beds"].as_array().unwrap();
        assert_eq!(ours.len(), theirs.len(), "{line}");
        for (event, theirs) in ours.iter().zip(theirs) {
            let (BedEvent::Started(b) | BedEvent::Levelled(b) | BedEvent::Stopped(b)) = event;
            let (ours, ramps_there) = (ramps(&b.gain), theirs["gain"].as_array().unwrap());
            assert_eq!(ours.as_array().unwrap().len(), ramps_there.len(), "{line}");
            for (a, b) in ours.as_array().unwrap().iter().zip(ramps_there) {
                let (x, y) = (a[1].as_f64().unwrap(), b[1].as_f64().unwrap());
                assert!(a[0] == b[0] && same(&a[2], &b[2]) && (x - y).abs() <= FADE_FROM * y.abs(), "{a} vs {b} in {line}");
            }
            assert_eq!(theirs["stop"].as_f64(), b.stop, "{line}");
            assert_eq!(theirs["layers"].as_u64().unwrap() as usize, md_audio::cues::realm_bed::bed_layers(&b.realm).len());
            changes += 1;
        }
        calls += 1;
    }
    eprintln!("bed parity: {calls} calls, {changes} changes, all the same");
    assert!(changes > 500);
}

/// The game's own loader on Chrome's decoder, and ours. Chrome keeps the padding a Vorbis file ends on (less than one
/// of its blocks); ours stops where the file says it does. So ours may be that much shorter, never longer:
/// `cue_render.rs` measures what it does to the sound.
#[test]
fn the_recordings_last_as_long_as_their_files_say() {
    let index: Value = serde_json::from_slice(&read("cues.json")).unwrap();
    let theirs = durations(&index[1]["samples"]);
    let assets = md_audio::assets::AudioAssets::shipped();
    let (mut longest, mut same) = (0f64, 0);
    for sample in manifest::samples() {
        let decoded = decode_ogg(&assets.cues[&sample.cue]).unwrap();
        let block = 1024.0 * 48_000.0 / f64::from(decoded.sample_rate);
        let padding = theirs[&sample.key] * 48_000.0 - resample(decoded, 48_000).frames.len() as f64;
        assert!((-1.0..block).contains(&padding), "{}: {padding} frames", sample.cue);
        longest = longest.max(padding);
        same += usize::from(padding.abs() <= 1.0);
    }
    eprintln!("recording lengths: {} recordings, {same} as long in Chrome, the others up to {longest:.0} frames (of 48 kHz) of padding shorter here", theirs.len());
}

/// Every recording the manifests name is a file the mixer loads, and the other way round.
#[test]
fn the_manifests_and_the_files_agree() {
    let mut named: Vec<&str> = manifest::samples().iter().map(|s| s.cue.as_str()).collect();
    named.sort_unstable();
    let assets = md_audio::assets::AudioAssets::shipped();
    assert_eq!(named, assets.cues.keys().map(String::as_str).collect::<Vec<_>>());
}
