//! The shipped tracks and cues, read in place from the TS game's asset folders (never copied, never written):
//! the same files the renderer's globs pick up.
//!
//! - music: `music/menu-loop.ogg`, `music/run-loop.ogg` (else the portfolio pack's ambience loop, as
//!   `gameplayMusic.ts` falls back), and every `music/realm/<realm>-ambience.ogg` for a realm in `REALM_IDS`;
//! - cues: `sfx/*.ogg` (`sampledSfx.ts`) and `ui/*.ogg` (`uiSfx.ts`), named `sfx/<stem>` and `ui/<stem>`.
//!
//! No AI-generated music or sound is added here (owner, 2026-12-18): only what the repo ships.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::director::{TrackKey, REALM_IDS};

/// What a sound file holds: a track of the music bus, or a recorded cue (`sfx/<stem>`, `ui/<stem>`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SoundFile {
    Music(TrackKey),
    Cue(String),
}

/// Every sound file the game plays, with its path under the game's sound folder (`src/renderer/assets/audio`, and
/// `assets/audio` of the web build). The loading screen reads exactly these.
pub fn sound_files() -> Vec<(SoundFile, String)> {
    let mut files = vec![
        (SoundFile::Music(TrackKey::Menu), "music/menu-loop.ogg".to_string()),
        (SoundFile::Music(TrackKey::Run), "music/run-loop.ogg".to_string()),
    ];
    files.extend(REALM_IDS.iter().map(|realm| (SoundFile::Music(TrackKey::Realm(realm.to_string())), format!("music/realm/{realm}-ambience.ogg"))));
    for sample in crate::cues::manifest::samples() {
        let file = (SoundFile::Cue(sample.cue.clone()), format!("{}.ogg", sample.cue));
        if !files.contains(&file) {
            files.push(file);
        }
    }
    files
}

#[derive(Clone, Debug)]
pub struct AudioAssets {
    pub music: BTreeMap<TrackKey, PathBuf>,
    pub cues: BTreeMap<String, PathBuf>,
}

/// The repo root this crate sits in (`rust/md-audio/../..`).
pub fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn ogg_files(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .map(|entries| entries.filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.extension().is_some_and(|x| x == "ogg")).collect())
        .unwrap_or_default();
    files.sort();
    files
}

impl AudioAssets {
    /// The assets of the repo at `root`.
    pub fn from_repo(root: &Path) -> Self {
        let audio = root.join("src/renderer/assets/audio");
        let mut music = BTreeMap::new();
        let menu = audio.join("music/menu-loop.ogg");
        if menu.is_file() {
            music.insert(TrackKey::Menu, menu);
        }
        let run = audio.join("music/run-loop.ogg");
        let run_fallback = root.join("assets/audio/portfolio-feedback-pack/demo-ambience-loop.ogg");
        if run.is_file() {
            music.insert(TrackKey::Run, run);
        } else if run_fallback.is_file() {
            music.insert(TrackKey::Run, run_fallback);
        }
        for realm in REALM_IDS {
            let path = audio.join(format!("music/realm/{realm}-ambience.ogg"));
            if path.is_file() {
                music.insert(TrackKey::Realm(realm.to_string()), path);
            }
        }
        let mut cues = BTreeMap::new();
        for folder in ["sfx", "ui"] {
            for path in ogg_files(&audio.join(folder)) {
                let stem = path.file_stem().unwrap().to_string_lossy().into_owned();
                cues.insert(format!("{folder}/{stem}"), path);
            }
        }
        Self { music, cues }
    }

    /// This checkout's assets.
    pub fn shipped() -> Self {
        Self::from_repo(&repo_root())
    }
}
