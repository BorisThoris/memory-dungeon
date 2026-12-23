//! The day's pieces, rendered here and by the TypeScript code in headless Chrome (`rust/parity/render-audio.mts`).
//!
//! Two different claims:
//! - `finish` (`dailyMusicFinish.ts`) is plain arithmetic, so on Chrome's own takes it must write the same bytes;
//! - the synthesis is compared by measuring both renders with the same code, within the tolerances of `support`.

mod support;

use md_audio::composer::{compose_daily_piece, Piece};
use md_audio::daily_render::render_take;
use md_audio::finish::{encode_wav, finish_daily_loop, finished_channels, fold_loop, level_loop, loop_reverb, Take, DAILY_MUSIC_SAMPLE_RATE};
use support::*;

const RATE: f64 = DAILY_MUSIC_SAMPLE_RATE as f64;

struct Job {
    name: String,
    whole: bool,
    piece: Piece,
}

/// The renders Chrome made: whole pieces, and single voices of a piece.
fn jobs() -> Vec<Job> {
    let index: serde_json::Value = serde_json::from_slice(&read("daily.json")).expect("daily.json");
    let jobs: Vec<Job> = index["jobs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|job| {
            let mut piece = compose_daily_piece(job["salt"].as_str().unwrap(), job["realm"].as_str().unwrap());
            let voices: Option<Vec<&str>> = job["voices"].as_array().map(|v| v.iter().map(|x| x.as_str().unwrap()).collect());
            if let Some(voices) = &voices {
                piece.notes.retain(|n| voices.contains(&n.voice.as_str()));
            }
            assert!(!piece.notes.is_empty(), "{} has no notes", job["name"]);
            Job { name: job["name"].as_str().unwrap().into(), whole: voices.is_none(), piece }
        })
        .collect();
    let whole = jobs.iter().filter(|j| j.whole).count();
    assert!(whole > 0 && whole % 6 == 0, "a day has six pieces, not {whole}");
    jobs
}

fn chrome_take(job: &Job, ours: &Take) -> Take {
    let [left, right] = read_stereo(&format!("{}.take.f32", job.name));
    Take { left, right, ..ours.clone() }
}

/// Everything the synthesis is held to, for one render; the measurements are printed, the failures returned.
fn compare(name: &str, ours: &Take, theirs: &Take) -> Vec<String> {
    let mut failed = Vec::new();
    let mut hold = |what: String, holds: bool| {
        if !holds {
            failed.push(format!("{name}: {what}"));
        }
    };
    if ours.left.len() != theirs.left.len() {
        return vec![format!("{name}: length {} vs {}", ours.left.len(), theirs.left.len())];
    }
    let residual = residual_db(&ours.left, &theirs.left).max(residual_db(&ours.right, &theirs.right));
    hold(format!("residual {residual:.1} dB"), residual <= RENDER_RESIDUAL_DB);
    let loud = loudness(&[&ours.left, &ours.right], RATE) - loudness(&[&theirs.left, &theirs.right], RATE);
    hold(format!("loudness {loud:+.3} LU"), loud.abs() <= LOUDNESS_LU);
    let mut worst = [(0f64, 0f64); 2];
    for (a, b) in [(&ours.left, &theirs.left), (&ours.right, &theirs.right)] {
        for (slot, found) in worst.iter_mut().zip(band_differences(a, b, RATE)) {
            if found.0 > slot.0 {
                *slot = found;
            }
        }
    }
    hold(format!("band {:.0} Hz off by {:.2} dB", worst[0].1, worst[0].0), worst[0].0 <= BAND_DB);
    hold(format!("quiet band {:.0} Hz off by {:.2} dB", worst[1].1, worst[1].0), worst[1].0 <= QUIET_BAND_DB);
    let (share, onsets) = onset_share(&ours.left, &theirs.left, RATE);
    hold(format!("onsets {:.1}% of {}", share * 100.0, onsets), share >= ONSET_SHARE);
    // The loop as it is heard, before 16-bit rounding: the gain that levels it, and its seam.
    let finished = |take: &Take| {
        let mut channels = [(&take.left, 0.0), (&take.right, 23.0)].map(|(data, spread)| loop_reverb(&fold_loop(data, take.loop_samples), RATE, take.wet, spread));
        let gain = level_loop(&mut channels);
        (channels, gain)
    };
    let ((our_loop, our_gain), (their_loop, their_gain)) = (finished(ours), finished(theirs));
    let gain = 20.0 * (our_gain / their_gain).log10();
    hold(format!("levelling gain {gain:+.3} dB"), gain.abs() <= LOUDNESS_LU);
    let seam = |channels: &[Vec<f32>; 2]| seam_step(&channels[0]).max(seam_step(&channels[1]));
    let (our_seam, their_seam) = (seam(&our_loop), seam(&their_loop));
    hold(format!("seam step {our_seam:.2}, Chrome's {their_seam:.2}"), our_seam <= SEAM_STEP);
    eprintln!(
        "render {name}: residual {residual:.1} dB, loudness {loud:+.4} LU, worst band {:.3} dB (quiet {:.3}), onsets {:.1}% of {}, gain {gain:+.4} dB, seam {our_seam:.2} (Chrome {their_seam:.2})",
        worst[0].0,
        worst[1].0,
        share * 100.0,
        onsets
    );
    failed
}

#[test]
fn finishing_chromes_take_writes_the_same_bytes() {
    let jobs = jobs();
    let (mut bytes, mut samples) = (0, 0);
    for job in &jobs {
        let take = chrome_take(job, &render_shape(&job.piece));
        let wav = encode_wav(&finish_daily_loop(&take), 2, DAILY_MUSIC_SAMPLE_RATE);
        let theirs = read(&format!("{}.wav", job.name));
        assert_eq!(wav.len(), theirs.len(), "{}: WAV length", job.name);
        let differing = wav.iter().zip(&theirs).filter(|(a, b)| a != b).count();
        assert_eq!(differing, 0, "{}: bytes differ", job.name);
        bytes += wav.len();
        if job.whole {
            // The WAV's 16 bits hide a difference in the last bit of a float; the loop before it does not.
            let theirs = read_stereo(&format!("{}.loop.f32", job.name));
            for (ours, theirs) in finished_channels(&take).iter().zip(&theirs) {
                assert_eq!(ours.len(), theirs.len(), "{}: loop length", job.name);
                let differing = ours.iter().zip(theirs).filter(|(a, b)| a.to_bits() != b.to_bits()).count();
                assert_eq!(differing, 0, "{}: float samples differ", job.name);
                samples += ours.len();
            }
        }
    }
    eprintln!("finish parity: {} WAVs, {bytes} bytes, and {samples} float samples before the WAV, all identical", jobs.len());
}

/// A take's loop length and wetness, without rendering it.
fn render_shape(piece: &Piece) -> Take {
    let silent = Piece { notes: Vec::new(), ..piece.clone() };
    render_take(&silent)
}

#[test]
fn every_render_sounds_as_chromes_does() {
    let mut failed = Vec::new();
    let mut slowest = 0f64;
    for job in jobs() {
        let started = std::time::Instant::now();
        let ours = render_take(&job.piece);
        finish_daily_loop(&ours);
        slowest = slowest.max(started.elapsed().as_secs_f64());
        failed.extend(compare(&job.name, &ours, &chrome_take(&job, &ours)));
    }
    eprintln!("render time: the slowest piece took {slowest:.2} s on one core");
    assert!(failed.is_empty(), "outside the tolerances: {failed:#?}");
}

/// The comparison itself: it must notice a render that is late by the compressor's delay, or a little too loud.
#[test]
fn the_comparison_notices_a_late_or_louder_render() {
    let job = jobs().into_iter().find(|j| j.name == "daily1-ember").expect("ember");
    let ours = render_take(&job.piece);
    let theirs = chrome_take(&job, &ours);
    let late = |data: &[f32]| [vec![0f32; 192], data[..data.len() - 192].to_vec()].concat();
    let failed = compare("late by 6 ms", &Take { left: late(&ours.left), right: late(&ours.right), ..ours.clone() }, &theirs);
    assert!(failed.iter().any(|f| f.contains("onsets")) && failed.iter().any(|f| f.contains("residual")), "{failed:?}");
    let louder = |data: &[f32]| data.iter().map(|v| v * 1.03).collect::<Vec<f32>>();
    let failed = compare("3% louder", &Take { left: louder(&ours.left), right: louder(&ours.right), ..ours.clone() }, &theirs);
    assert!(failed.iter().any(|f| f.contains("loudness")), "{failed:?}");
}
