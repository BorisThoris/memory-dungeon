//! `src/shared/daily-music-composer.ts`, note for note: the day's music for one player.
//!
//! From a salt (the install's key and the player's date) it writes a sixteen-bar piece for each realm and for
//! the plain run. Every random draw is the TS's draw in the TS's order, through md-core's `rng` (Mulberry32 seeded
//! with the same FNV-1a string hash), so the notes are identical, f64 for f64. `rust/md-audio/tests/composer_parity.rs`
//! holds that against a TS-recorded corpus (`rust/parity/record-daily-music.ts`).
//!
//! It stays on tonic A, in a mode holding the cascade's A, B, D and E (AGENTS.md rule 1).

use md_core::rng::{hash_string_to_seed, mulberry, pick_rng_index};

/// The pieces a day has: the five realms (`REALM_IDS` order) and the plain run.
pub const DAILY_PIECES: [&str; 6] = ["frost", "ember", "tide", "storm", "grove", "run"];

/// `DAILY_MUSIC_MODES`: semitones above A; each holds A, B, D and E (0, 2, 5, 7).
pub const DAILY_MUSIC_MODES: [(&str, [i64; 7]); 5] = [
    ("aeolian", [0, 2, 3, 5, 7, 8, 10]),
    ("dorian", [0, 2, 3, 5, 7, 9, 10]),
    ("mixolydian", [0, 2, 4, 5, 7, 9, 10]),
    ("ionian", [0, 2, 4, 5, 7, 9, 11]),
    ("harmonicMinor", [0, 2, 3, 5, 7, 8, 11]),
];

pub fn mode_steps(name: &str) -> &'static [i64; 7] {
    &DAILY_MUSIC_MODES.iter().find(|(n, _)| *n == name).expect("a known mode").1
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Voice {
    Pad,
    Bass,
    Lead,
    Arp,
    Bell,
    Kick,
    Hat,
    Shaker,
    Rim,
}

impl Voice {
    pub fn as_str(self) -> &'static str {
        match self {
            Voice::Pad => "pad",
            Voice::Bass => "bass",
            Voice::Lead => "lead",
            Voice::Arp => "arp",
            Voice::Bell => "bell",
            Voice::Kick => "kick",
            Voice::Hat => "hat",
            Voice::Shaker => "shaker",
            Voice::Rim => "rim",
        }
    }

    pub fn is_tonal(self) -> bool {
        !matches!(self, Voice::Kick | Voice::Hat | Voice::Shaker | Voice::Rim)
    }
}

/// `DailyMusicNote`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Note {
    /// Start, in beats from the top of the loop.
    pub beat: f64,
    /// Length, in beats.
    pub length: f64,
    /// MIDI note number (A4 = 69); percussion carries a nominal pitch.
    pub pitch: f64,
    /// 0..1.
    pub velocity: f64,
    pub voice: Voice,
}

/// `DailyMusicPiece`.
#[derive(Clone, Debug, PartialEq)]
pub struct Piece {
    pub salt: String,
    pub realm: String,
    pub bpm: f64,
    pub mode: &'static str,
    pub timbre: &'static str,
    pub loop_beats: f64,
    pub progression: Vec<i64>,
    pub notes: Vec<Note>,
}

/// `'none'` is in the TS type but no mood uses it yet; kept for a faithful port.
#[allow(dead_code)]
#[derive(Clone, Copy, PartialEq)]
enum Arp {
    Eighths,
    Sixteenths,
    Bells,
    None,
}

#[derive(Clone, Copy, PartialEq)]
enum Kit {
    Drive,
    Pulse,
    Shaker,
    None,
}

struct RealmMood {
    bpm: (i64, i64),
    modes: &'static [&'static str],
    timbre: &'static str,
    density: (usize, usize),
    arp: Arp,
    kit: Kit,
}

/// `REALM_MOODS`.
fn realm_mood(realm: &str) -> Option<RealmMood> {
    Some(match realm {
        "ember" => RealmMood { bpm: (96, 108), modes: &["harmonicMinor", "dorian"], timbre: "warm", density: (5, 8), arp: Arp::Eighths, kit: Kit::Pulse },
        "tide" => RealmMood { bpm: (72, 84), modes: &["dorian", "aeolian"], timbre: "reed", density: (4, 6), arp: Arp::Sixteenths, kit: Kit::Shaker },
        "frost" => RealmMood { bpm: (64, 74), modes: &["aeolian", "dorian"], timbre: "glass", density: (3, 5), arp: Arp::Bells, kit: Kit::None },
        "grove" => RealmMood { bpm: (84, 94), modes: &["mixolydian", "ionian"], timbre: "wood", density: (5, 7), arp: Arp::Eighths, kit: Kit::Shaker },
        "storm" => RealmMood { bpm: (104, 116), modes: &["harmonicMinor", "aeolian"], timbre: "electric", density: (6, 9), arp: Arp::Sixteenths, kit: Kit::Drive },
        "run" => RealmMood { bpm: (86, 96), modes: &["aeolian", "dorian"], timbre: "warm", density: (4, 7), arp: Arp::Eighths, kit: Kit::Pulse },
        _ => return None,
    })
}

const PROGRESSIONS: [[i64; 4]; 10] = [
    [0, 5, 2, 6],
    [0, 3, 5, 4],
    [0, 6, 5, 6],
    [0, 3, 0, 4],
    [0, 2, 3, 4],
    [5, 3, 0, 4],
    [0, 5, 3, 4],
    [0, 4, 5, 3],
    [0, 6, 3, 4],
    [3, 4, 0, 0],
];

type Rhythm = &'static [(f64, f64)];

const MOTIF_RHYTHMS: [Rhythm; 8] = [
    &[(0.0, 1.0), (1.0, 0.5), (1.5, 0.5), (2.0, 2.0), (4.0, 1.0), (5.0, 1.0), (6.0, 2.0)],
    &[(0.0, 1.5), (1.5, 0.5), (2.0, 1.0), (3.0, 1.0), (4.0, 3.0), (7.0, 1.0)],
    &[(0.0, 0.5), (0.5, 0.5), (1.0, 1.0), (2.0, 2.0), (4.0, 0.5), (4.5, 0.5), (5.0, 1.0), (6.0, 2.0)],
    &[(0.0, 2.0), (2.0, 1.0), (3.0, 1.0), (4.0, 2.0), (6.0, 2.0)],
    &[(0.5, 0.5), (1.0, 1.0), (2.0, 1.5), (3.5, 0.5), (4.0, 1.0), (5.0, 1.0), (6.0, 1.5), (7.5, 0.5)],
    &[(0.0, 1.0), (1.0, 1.0), (2.0, 1.0), (3.0, 1.0), (4.0, 4.0)],
    &[(0.0, 3.0), (3.0, 1.0), (4.0, 1.0), (5.0, 1.0), (6.0, 2.0)],
    &[(0.0, 0.75), (0.75, 0.75), (1.5, 0.5), (2.0, 2.0), (4.0, 0.75), (4.75, 0.75), (5.5, 0.5), (6.0, 2.0)],
];

const BEATS_PER_BAR: i64 = 4;
const BARS_PER_CHORD: i64 = 2;
const LOOP_BARS: i64 = 16;
const BASS_TONIC: i64 = 45;
const PAD_TONIC: i64 = 57;
const LEAD_TONIC: i64 = 69;
/// A strong beat's melody velocity. The `break-parity` feature breaks it on purpose, for the red check.
#[cfg(not(feature = "break-parity"))]
const STRONG_VELOCITY: f64 = 0.78;
#[cfg(feature = "break-parity")]
const STRONG_VELOCITY: f64 = 0.7800000000000001;

type Rng = dyn FnMut() -> f64;

fn pick<T: Copy>(rng: &mut Rng, items: &[T]) -> T {
    let mut call = || rng();
    items[pick_rng_index(&mut call, items.len())]
}

fn between(rng: &mut Rng, low: i64, high: i64) -> i64 {
    let mut call = || rng();
    low + pick_rng_index(&mut call, (high - low + 1) as usize) as i64
}

/// `degreePitch`: the MIDI pitch of a scale degree (which may run past seven, into the next octave).
pub fn degree_pitch(mode: &[i64], degree: i64, tonic: i64) -> i64 {
    let len = mode.len() as i64;
    let octave = degree.div_euclid(len);
    let index = degree.rem_euclid(len);
    tonic + octave * 12 + mode[index as usize]
}

fn triad_degrees(root: i64) -> [i64; 3] {
    [root, root + 2, root + 4]
}

/// `voiceLead`: the pad voicing nearest the last one.
fn voice_lead(mode: &[i64], root: i64, previous: Option<&[i64]>) -> Vec<i64> {
    let tones: Vec<i64> = triad_degrees(root).iter().map(|&d| degree_pitch(mode, d, PAD_TONIC)).collect();
    let options: Vec<Vec<i64>> = (0..3usize)
        .map(|inversion| {
            let mut voiced: Vec<i64> = tones.iter().enumerate().map(|(i, &p)| if i < inversion { p + 12 } else { p }).collect();
            voiced.sort();
            let mut kept: Vec<i64> = voiced.iter().map(|&p| if p > 69 { p - 12 } else { p }).collect();
            kept.sort();
            kept
        })
        .collect();
    let Some(previous) = previous else { return options[0].clone() };
    let distance = |v: &[i64]| -> i64 { v.iter().enumerate().map(|(i, &p)| (p - previous.get(i).copied().unwrap_or(p)).abs()).sum() };
    let mut best = options[0].clone();
    for voicing in &options[1..] {
        if distance(voicing) < distance(&best) {
            best = voicing.clone();
        }
    }
    best
}

/// `nearestChordDegree`.
fn nearest_chord_degree(root: i64, degree: i64) -> i64 {
    let chord = triad_degrees(root);
    let mut best = degree;
    let mut best_distance = i64::MAX;
    for candidate in (degree - 4)..=(degree + 4) {
        let pc = candidate.rem_euclid(7);
        if !chord.iter().any(|t| t.rem_euclid(7) == pc) {
            continue;
        }
        let d = (candidate - degree).abs();
        if d < best_distance {
            best = candidate;
            best_distance = d;
        }
    }
    best
}

struct Motif {
    rhythm: Rhythm,
    contour: Vec<i64>,
}

fn make_motif(rng: &mut Rng, density: (usize, usize)) -> Motif {
    let candidates: Vec<Rhythm> = MOTIF_RHYTHMS.iter().copied().filter(|r| r.len() >= density.0 && r.len() <= density.1).collect();
    let rhythm = if candidates.is_empty() { pick(rng, &MOTIF_RHYTHMS) } else { pick(rng, &candidates) };
    let contour = (0..rhythm.len()).map(|i| if i == 0 { 0 } else { pick(rng, &[-2, -1, -1, 1, 1, 2, 0, 3, -3]) }).collect();
    Motif { rhythm, contour }
}

/// `stateMotif`.
fn state_motif(motif: &Motif, root: i64, start_degree: i64, beat_offset: f64, mode: &[i64], rng: &mut Rng, ending_variant: bool) -> (Vec<Note>, i64) {
    let mut notes = Vec::with_capacity(motif.rhythm.len());
    let mut degree = start_degree;
    for (index, &(beat, length)) in motif.rhythm.iter().enumerate() {
        let mut step = motif.contour.get(index).copied().unwrap_or(0);
        let last = index == motif.rhythm.len() - 1;
        if last && ending_variant {
            step = pick(rng, &[-2, 2, -1, 1, -4]);
        }
        degree += step;
        while degree < 0 {
            degree += 7;
        }
        while degree > 11 {
            degree -= 7;
        }
        let strong = beat % 2.0 == 0.0;
        if strong || last {
            degree = nearest_chord_degree(root, degree);
        }
        while degree < 0 {
            degree += 7;
        }
        while degree > 11 {
            degree -= 7;
        }
        notes.push(Note {
            beat: beat_offset + beat,
            length: length * 0.92,
            pitch: degree_pitch(mode, degree, LEAD_TONIC) as f64,
            velocity: (if strong { STRONG_VELOCITY } else { 0.62 }) + rng() * 0.08,
            voice: Voice::Lead,
        });
    }
    (notes, degree)
}

/// `dailyMusicSalt`.
pub fn daily_music_salt(player_key: &str, date_key: &str) -> String {
    format!("{player_key}|{date_key}")
}

/// `localDateKey`, from the local date's parts (month 1-12).
pub fn local_date_key(year: i32, month: u32, day: u32) -> String {
    format!("{year}-{month:02}-{day:02}")
}

/// The JS comparator `(a, b) => a.beat - b.beat || a.pitch - b.pitch`, as an ordering.
fn note_order(a: &Note, b: &Note) -> std::cmp::Ordering {
    let d = a.beat - b.beat;
    let d = if d != 0.0 && !d.is_nan() { d } else { a.pitch - b.pitch };
    if d < 0.0 {
        std::cmp::Ordering::Less
    } else if d > 0.0 {
        std::cmp::Ordering::Greater
    } else {
        std::cmp::Ordering::Equal
    }
}

/// `composeDailyPiece`: one realm's piece for the salt (`realm` is a realm id or `"run"`). Pure and deterministic.
pub fn compose_daily_piece(salt: &str, realm: &str) -> Piece {
    let mood = realm_mood(realm).unwrap_or_else(|| panic!("no mood for realm {realm:?}"));
    let mut stream = mulberry(hash_string_to_seed(&format!("daily-music:{salt}:{realm}")));
    let rng: &mut Rng = &mut stream;
    let bpm = between(rng, mood.bpm.0, mood.bpm.1);
    let mode_name = pick(rng, mood.modes);
    let mode: &[i64] = mode_steps(mode_name);
    let progression = pick(rng, &PROGRESSIONS);
    let mut notes: Vec<Note> = Vec::new();
    let chord_beats = BARS_PER_CHORD * BEATS_PER_BAR;
    let loop_beats = LOOP_BARS * BEATS_PER_BAR;
    let turnaround = pick(rng, &[3i64, 4]);
    let mut chords: Vec<i64> = progression.to_vec();
    chords.extend_from_slice(&progression[..3]);
    chords.push(if progression[3] == turnaround { 0 } else { turnaround });

    // Pad and bass.
    const BASS_PATTERNS: [&[(f64, f64, i64)]; 4] = [
        &[(0.0, 3.0, 0), (3.0, 1.0, 0), (4.0, 3.0, 0), (7.0, 1.0, 4)],
        &[(0.0, 2.0, 0), (2.0, 2.0, 0), (4.0, 2.0, 0), (6.0, 2.0, 4)],
        &[(0.0, 1.5, 0), (1.5, 1.0, 0), (2.5, 1.5, 0), (4.0, 1.5, 0), (5.5, 1.0, 4), (6.5, 1.5, 0)],
        &[(0.0, 4.0, 0), (4.0, 4.0, 0)],
    ];
    let bass_pattern = if mood.kit == Kit::None { BASS_PATTERNS[3] } else { pick(rng, &BASS_PATTERNS[..3]) };
    let mut previous_voicing: Option<Vec<i64>> = None;
    for (index, &root) in chords.iter().enumerate() {
        let offset = (index as i64 * chord_beats) as f64;
        let voicing = voice_lead(mode, root, previous_voicing.as_deref());
        for &pitch in &voicing {
            notes.push(Note { beat: offset, length: chord_beats as f64, pitch: pitch as f64, velocity: 0.5, voice: Voice::Pad });
        }
        previous_voicing = Some(voicing);
        notes.push(Note { beat: offset, length: chord_beats as f64, pitch: (PAD_TONIC - 12) as f64, velocity: 0.8, voice: Voice::Pad });
        for &(beat, length, fifth_up) in bass_pattern {
            let mut pitch = degree_pitch(mode, root + fifth_up, BASS_TONIC);
            while pitch > BASS_TONIC + 12 {
                pitch -= 12;
            }
            notes.push(Note {
                beat: offset + beat,
                length: length * 0.9,
                pitch: pitch as f64,
                velocity: if beat == 0.0 { 0.85 } else { 0.7 },
                voice: Voice::Bass,
            });
        }
    }

    // The melody: A A' B A'', twice, the second B thinned.
    let motif_a = make_motif(rng, mood.density);
    let motif_b = make_motif(rng, mood.density);
    let mut degree = pick(rng, &[2i64, 4, 7]);
    let plan: [(char, bool); 4] = [('A', false), ('A', true), ('B', false), ('A', true)];
    for pass in 0..2usize {
        for (index, &(which, varied)) in plan.iter().enumerate() {
            let chord_index = pass * 4 + index;
            let root = chords[chord_index];
            let motif = if which == 'A' { &motif_a } else { &motif_b };
            let start = if which == 'A' && !varied {
                let target = pick(rng, &[2i64, 4, 7]);
                nearest_chord_degree(root, target)
            } else {
                degree
            };
            let (stated, last_degree) = state_motif(motif, root, start, (chord_index as i64 * chord_beats) as f64, mode, rng, varied);
            if pass == 1 && which == 'B' {
                notes.extend(stated.into_iter().enumerate().filter(|(n, _)| n % 2 == 0).map(|(_, note)| note));
            } else {
                notes.extend(stated);
            }
            degree = last_degree;
        }
    }

    // Arpeggio or bells, an octave over the pad.
    for (index, &root) in chords.iter().enumerate() {
        let offset = (index as i64 * chord_beats) as f64;
        let tones: Vec<i64> = triad_degrees(root).iter().map(|&d| degree_pitch(mode, d, PAD_TONIC + 12)).collect();
        if mood.arp == Arp::Eighths || mood.arp == Arp::Sixteenths {
            let step = if mood.arp == Arp::Eighths { 0.5 } else { 0.25 };
            let order = pick(rng, &[[0usize, 1, 2, 1], [0, 2, 1, 2], [2, 1, 0, 1], [0, 1, 2, 0]]);
            let mut beat = 0.0f64;
            let mut n = 0usize;
            while beat < chord_beats as f64 {
                notes.push(Note {
                    beat: offset + beat,
                    length: step * 1.6,
                    pitch: tones[order[n % order.len()]] as f64,
                    velocity: 0.3 + (if n % 4 == 0 { 0.12 } else { 0.0 }) + rng() * 0.05,
                    voice: Voice::Arp,
                });
                beat += step;
                n += 1;
            }
        } else if mood.arp == Arp::Bells {
            for beat in [0.0, 3.0, 5.5] {
                let mut call = || rng();
                let pitch = tones[pick_rng_index(&mut call, tones.len())] + 12;
                notes.push(Note { beat: offset + beat, length: 3.0, pitch: pitch as f64, velocity: 0.42 + rng() * 0.1, voice: Voice::Bell });
            }
        }
    }

    // The kit.
    if mood.kit != Kit::None {
        for bar in 0..LOOP_BARS {
            let offset = (bar * BEATS_PER_BAR) as f64;
            if mood.kit == Kit::Drive || mood.kit == Kit::Pulse {
                notes.push(Note { beat: offset, length: 0.5, pitch: 36.0, velocity: 0.8, voice: Voice::Kick });
                notes.push(Note { beat: offset + 2.0, length: 0.5, pitch: 36.0, velocity: if mood.kit == Kit::Drive { 0.75 } else { 0.6 }, voice: Voice::Kick });
                if mood.kit == Kit::Drive {
                    notes.push(Note { beat: offset + 2.5, length: 0.5, pitch: 36.0, velocity: 0.5, voice: Voice::Kick });
                }
                notes.push(Note { beat: offset + 1.0, length: 0.25, pitch: 37.0, velocity: 0.4, voice: Voice::Rim });
                notes.push(Note { beat: offset + 3.0, length: 0.25, pitch: 37.0, velocity: 0.45, voice: Voice::Rim });
            }
            let hat_step = if mood.kit == Kit::Drive { 0.25 } else { 0.5 };
            let mut beat = 0.0f64;
            while beat < BEATS_PER_BAR as f64 {
                notes.push(Note {
                    beat: offset + beat,
                    length: 0.1,
                    pitch: 42.0,
                    velocity: (if beat % 1.0 == 0.0 { 0.32 } else { 0.22 }) + rng() * 0.06,
                    voice: if mood.kit == Kit::Shaker { Voice::Shaker } else { Voice::Hat },
                });
                beat += hat_step;
            }
        }
    }

    notes.sort_by(note_order);
    Piece {
        salt: salt.to_string(),
        realm: realm.to_string(),
        bpm: bpm as f64,
        mode: mode_name,
        timbre: mood.timbre,
        loop_beats: loop_beats as f64,
        progression: progression.to_vec(),
        notes,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pitch_class_above_a(p: f64) -> i64 {
        (p as i64 - 69).rem_euclid(12)
    }

    // The TS suite's own properties (`daily-music-composer.test.ts`), on the port.
    #[test]
    fn same_salt_same_piece_and_days_differ() {
        let salt = daily_music_salt("player-a", "2026-10-18");
        for realm in DAILY_PIECES {
            assert_eq!(compose_daily_piece(&salt, realm), compose_daily_piece(&salt, realm));
        }
        let today = compose_daily_piece(&salt, "ember");
        let tomorrow = compose_daily_piece(&daily_music_salt("player-a", "2026-10-19"), "ember");
        assert_ne!(today.notes, tomorrow.notes);
    }

    #[test]
    fn stays_in_its_mode_with_a_pedal_on_a() {
        for day in 1..=20 {
            for realm in DAILY_PIECES {
                let piece = compose_daily_piece(&daily_music_salt("p", &format!("2026-12-{day}")), realm);
                let mode = mode_steps(piece.mode);
                for note in piece.notes.iter().filter(|n| n.voice.is_tonal()) {
                    assert!(mode.contains(&pitch_class_above_a(note.pitch)), "{realm} {:?} {}", note.voice, note.pitch);
                }
                let pedal: Vec<f64> = piece.notes.iter().filter(|n| n.voice == Voice::Pad && n.pitch == 45.0).map(|n| n.beat).collect();
                assert_eq!(pedal, vec![0.0, 8.0, 16.0, 24.0, 32.0, 40.0, 48.0, 56.0]);
                assert_eq!(piece.loop_beats, 64.0);
            }
        }
    }

    #[test]
    fn local_date_key_pads() {
        assert_eq!(local_date_key(2026, 1, 5), "2026-01-05");
    }
}
