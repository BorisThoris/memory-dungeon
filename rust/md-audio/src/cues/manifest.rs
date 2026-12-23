//! The recorded cues' manifests (`assets/audio/sfx/manifest.json`, `assets/audio/ui/manifest.json`), compiled in from
//! the TypeScript game's own files: which file a cue plays, its family, its level, its envelope.

use std::sync::OnceLock;

use serde_json::Value;

/// One recorded cue.
#[derive(Clone, Debug, PartialEq)]
pub struct Sample {
    pub key: String,
    /// The cue's name in the mixer: `sfx/<file stem>` or `ui/<file stem>`.
    pub cue: String,
    pub category: Category,
    pub gain: f64,
    /// The recording keeps its own decay; only its last moment is faded.
    pub natural: bool,
}

/// `SfxCategory` and `UiSfxCategory`: the families whose voices are counted together.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Category {
    Flip,
    Match,
    Mismatch,
    Power,
    Shuffle,
    Realm,
    Ui,
    Menu,
}

impl Category {
    fn parse(name: &str) -> Option<Self> {
        Some(match name {
            "flip" => Self::Flip,
            "match" => Self::Match,
            "mismatch" => Self::Mismatch,
            "power" => Self::Power,
            "shuffle" => Self::Shuffle,
            "realm" => Self::Realm,
            "ui" => Self::Ui,
            "menu" => Self::Menu,
            _ => return None,
        })
    }
}

struct Manifests {
    samples: Vec<Sample>,
    match_tiers: Vec<(String, f64, f64)>,
}

fn manifests() -> &'static Manifests {
    static MANIFESTS: OnceLock<Manifests> = OnceLock::new();
    MANIFESTS.get_or_init(|| {
        const SFX: &str = include_str!("../../../../src/renderer/assets/audio/sfx/manifest.json");
        const UI: &str = include_str!("../../../../src/renderer/assets/audio/ui/manifest.json");
        let mut samples = Vec::new();
        let mut match_tiers = Vec::new();
        for (folder, text) in [("sfx", SFX), ("ui", UI)] {
            let manifest: Value = serde_json::from_str(text).expect("the cue manifest is JSON");
            for (key, entry) in manifest["entries"].as_object().expect("the cue manifest has entries") {
                let file = entry["file"].as_str().expect("a cue has a file");
                samples.push(Sample {
                    key: key.clone(),
                    cue: format!("{folder}/{}", file.trim_end_matches(".ogg")),
                    category: entry["category"].as_str().and_then(Category::parse).expect("a cue has a known category"),
                    gain: entry["gain"].as_f64().unwrap_or(1.0),
                    natural: entry["envelope"] == "natural",
                });
            }
            for key in ["match-tier-low", "match-tier-mid", "match-tier-high"] {
                if let Some(range) = manifest["matchTierDepthRanges"][key].as_array() {
                    match_tiers.push((key.to_string(), range[0].as_f64().unwrap(), range[1].as_f64().unwrap()));
                }
            }
        }
        Manifests { samples, match_tiers }
    })
}

/// Every recorded cue.
pub fn samples() -> &'static [Sample] {
    &manifests().samples
}

/// The recorded cue with this key.
pub fn sample(key: &str) -> Option<&'static Sample> {
    samples().iter().find(|s| s.key == key)
}

/// `resolveMatchTierSampleKey`.
pub fn match_tier_sample_key(chain_depth: f64) -> &'static str {
    let depth = chain_depth.min(14.0).max(1.0);
    manifests().match_tiers.iter().find(|(_, low, high)| depth >= *low && depth <= *high).map_or("match-tier-low", |(key, _, _)| key)
}

/// `matchTierRootDepth`.
pub fn match_tier_root_depth(key: &str) -> f64 {
    manifests().match_tiers.iter().find(|(k, _, _)| k == key).map_or(1.0, |(_, low, _)| *low)
}
