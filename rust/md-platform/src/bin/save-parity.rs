//! Replays the TS-recorded save corpus (`rust/parity/record-saves.ts`) through md-platform and reports where they
//! agree. Exits 1 on any difference. Usage: `save-parity <corpusDir> [--json <out.json>]`.
//!
//! Per case:
//! - `normalize`: `normalize_unknown_save_data` equals the TS output, keys in order and numbers as f64;
//! - `text`: its `JSON.stringify` text is the TS's, byte for byte;
//! - `throws`: `normalize_unknown_save_data_or_throw` refuses exactly when the TS throws, with the same message;
//! - `file`: the desktop save file's text (`saveFileText`) is the TS's, byte for byte;
//! - `roundtrip`: the TS-written text loads into the typed `SaveData` and writes back the same text.
//!
//! Plus `overlay` (`overlayMachineLocalSettings`), `settings` (`normalizeUnknownSettings` and its OrThrow), `dates` (`Date.parse`) and `catalog` (the id lists).
//! A case whose JSON text serde_json cannot hold (a number past f64, a lone surrogate) is counted as
//! `unrepresentable`, never as matched.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use md_platform::catalog::*;
use md_platform::js::{self, diff};
use md_platform::js_date::date_parse;
use md_platform::machine_local::overlay_machine_local_settings;
use md_platform::model::SaveData;
use md_platform::normalize::{
    default_settings, normalize_unknown_save_data, normalize_unknown_save_data_or_throw, normalize_unknown_settings,
    normalize_unknown_settings_or_throw,
};
use md_platform::platform::NativeSaveStore;
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsCase {
    input_text: String,
    output_text: String,
    throws: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Case {
    name: String,
    source: String,
    /// Set instead of the rest when the case cannot be written as JSON Rust reads (a lone surrogate).
    unrepresentable: Option<String>,
    #[serde(default)]
    input_text: String,
    #[serde(default)]
    output: Value,
    #[serde(default)]
    output_text: String,
    #[serde(default)]
    throws: Option<String>,
    #[serde(default)]
    file_text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OverlayCase {
    raw_text: String,
    local_text: Option<String>,
    output: Value,
}

#[derive(Default)]
struct Tally {
    checked: usize,
    matched: usize,
    differed: usize,
    unrepresentable: usize,
    by_source: BTreeMap<String, [usize; 3]>,
    by_check: BTreeMap<&'static str, usize>,
    examples: Vec<String>,
}

impl Tally {
    fn fail(&mut self, check: &'static str, name: &str, detail: String) {
        *self.by_check.entry(check).or_default() += 1;
        if self.examples.len() < 40 {
            self.examples.push(format!("[{check}] {name}: {detail}"));
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let dir = Path::new(args.get(1).map(String::as_str).unwrap_or("target/save-corpus"));
    let json_out = args.iter().position(|a| a == "--json").and_then(|i| args.get(i + 1));
    let mut tally = Tally::default();

    for line in fs::read_to_string(dir.join("cases.jsonl")).expect("cases.jsonl (run record-saves.ts)").lines() {
        if line.is_empty() {
            continue;
        }
        let case: Case = serde_json::from_str(line).expect("a case line");
        tally.checked += 1;
        let source = tally.by_source.entry(case.source.clone()).or_default();
        if let Some(reason) = &case.unrepresentable {
            source[2] += 1;
            tally.unrepresentable += 1;
            tally.fail("unrepresentable", &case.name, reason.clone());
            continue;
        }
        let input: Value = match serde_json::from_str(&case.input_text) {
            Ok(v) => v,
            Err(e) => {
                source[2] += 1;
                tally.unrepresentable += 1;
                tally.fail("unrepresentable_input", &case.name, e.to_string());
                continue;
            }
        };
        if serde_json::from_str::<Value>(&case.output_text).is_err() {
            source[2] += 1;
            tally.unrepresentable += 1;
            tally.fail("unrepresentable_output", &case.name, "the TS output holds a lone surrogate".into());
            continue;
        }
        let mut ok = true;
        let rust = normalize_unknown_save_data(&input);
        let mut out = Vec::new();
        diff("", &rust, &case.output, &mut out);
        if !out.is_empty() {
            ok = false;
            tally.fail("normalize", &case.name, out.join("; "));
        }
        let text = js::stringify(&rust);
        if out.is_empty() && text != case.output_text {
            ok = false;
            tally.fail("text", &case.name, first_difference(&text, &case.output_text));
        }
        let throws = normalize_unknown_save_data_or_throw(&input).err().map(|e| e.to_string());
        if throws != case.throws {
            ok = false;
            tally.fail("throws", &case.name, format!("rust {throws:?} ts {:?}", case.throws));
        }
        let file = NativeSaveStore::save_file_text(&rust);
        if file != case.file_text {
            ok = false;
            tally.fail("file", &case.name, first_difference(&file, &case.file_text));
        }
        match SaveData::from_json_text(&case.output_text) {
            Ok(save) => {
                let back = save.to_json_text();
                if back != case.output_text {
                    ok = false;
                    tally.fail("roundtrip", &case.name, first_difference(&back, &case.output_text));
                }
            }
            Err(e) => {
                ok = false;
                tally.fail("roundtrip", &case.name, format!("TS text does not load: {e}"));
            }
        }
        let source = tally.by_source.get_mut(&case.source).expect("source");
        if ok {
            source[0] += 1;
            tally.matched += 1;
        } else {
            source[1] += 1;
            tally.differed += 1;
        }
    }

    let (mut overlay_checked, mut overlay_matched) = (0, 0);
    for line in fs::read_to_string(dir.join("overlay.jsonl")).expect("overlay.jsonl").lines().filter(|l| !l.is_empty()) {
        let case: OverlayCase = serde_json::from_str(line).expect("an overlay line");
        overlay_checked += 1;
        let raw: Value = serde_json::from_str(&case.raw_text).expect("raw json");
        let local: Option<Value> = case.local_text.as_deref().map(|t| serde_json::from_str(t).expect("local json"));
        let rust = overlay_machine_local_settings(&raw, local.as_ref());
        let mut out = Vec::new();
        diff("", &rust, &case.output, &mut out);
        if out.is_empty() {
            overlay_matched += 1;
        } else {
            tally.fail("overlay", &case.raw_text.chars().take(60).collect::<String>(), out.join("; "));
        }
    }

    // normalizeUnknownSettings (exact text) and its OrThrow refusal.
    let (mut settings_checked, mut settings_matched) = (0, 0);
    for line in fs::read_to_string(dir.join("settings.jsonl")).expect("settings.jsonl").lines().filter(|l| !l.is_empty()) {
        let case: SettingsCase = serde_json::from_str(line).expect("a settings line");
        settings_checked += 1;
        let input: Value = serde_json::from_str(&case.input_text).expect("settings json");
        let text = js::stringify(&normalize_unknown_settings(&input));
        let throws = normalize_unknown_settings_or_throw(&input).err().map(|e| e.to_string());
        if text == case.output_text && throws == case.throws {
            settings_matched += 1;
        } else if text != case.output_text {
            tally.fail("settings", &case.input_text.chars().take(60).collect::<String>(), first_difference(&text, &case.output_text));
        } else {
            tally.fail("settings_throws", &case.input_text.chars().take(60).collect::<String>(), format!("rust {throws:?} ts {:?}", case.throws));
        }
    }

    let dates: Vec<(String, Option<f64>)> = serde_json::from_str(&fs::read_to_string(dir.join("dates.json")).expect("dates.json")).expect("dates");
    let mut dates_matched = 0;
    for (text, want) in &dates {
        let got = date_parse(text);
        let same = match want {
            Some(ms) => got == *ms,
            None => got.is_nan(),
        };
        if same {
            dates_matched += 1;
        } else {
            tally.fail("date_parse", text, format!("rust {got} ts {want:?}"));
        }
    }

    let catalog: Value = serde_json::from_str(&fs::read_to_string(dir.join("catalog.json")).expect("catalog.json")).expect("catalog");
    let mine = json!({
        "saveSchemaVersion": SAVE_SCHEMA_VERSION, "runHistorySeedCap": RUN_HISTORY_SEED_CAP, "achievementIds": ACHIEVEMENT_IDS,
        "mutatorIds": MUTATOR_IDS, "cosmeticIds": COSMETIC_IDS, "cosmeticSlots": COSMETIC_SLOTS, "honorUnlockIds": HONOR_UNLOCK_IDS,
        "endlessUnlockTag": ENDLESS_UNLOCK_TAG, "featTags": FEAT_TAGS, "featOptionTags": FEAT_OPTION_TAGS, "relicIds": RELIC_IDS,
        "authoredChallengeIds": AUTHORED_CHALLENGE_IDS, "startingKitOrder": STARTING_KIT_ORDER, "startingKitIds": STARTING_KIT_IDS,
        "kitMarkStarts": KIT_MARK_STARTS, "maxDepth": MAX_DEPTH, "descentActIds": DESCENT_ACT_IDS, "dreadTierIds": DREAD_TIER_IDS,
        "runInventoryItemIds": RUN_INVENTORY_ITEM_IDS, "memorizeSkipMomentumMax": MEMORIZE_SKIP_MOMENTUM_MAX,
        "defaultSettings": default_settings()
    });
    let mut catalog_diffs = Vec::new();
    for (key, value) in mine.as_object().expect("object") {
        match catalog.get(key) {
            Some(theirs) => diff(&format!(".{key}"), value, theirs, &mut catalog_diffs),
            None => catalog_diffs.push(format!(".{key}: not in the TS catalog")),
        }
    }
    for d in &catalog_diffs {
        tally.fail("catalog", "catalog", d.clone());
    }

    let summary = json!({
        "cases": tally.checked, "matched": tally.matched, "differed": tally.differed, "unrepresentable": tally.unrepresentable,
        "bySource": tally.by_source.iter().map(|(k, [m, d, u])| (k.clone(), json!({"matched": m, "differed": d, "unrepresentable": u}))).collect::<serde_json::Map<_, _>>(),
        "failuresByCheck": tally.by_check,
        "overlay": {"checked": overlay_checked, "matched": overlay_matched},
        "settings": {"checked": settings_checked, "matched": settings_matched},
        "dates": {"checked": dates.len(), "matched": dates_matched},
        "catalogDifferences": catalog_diffs.len()
    });
    println!("{}", serde_json::to_string_pretty(&summary).expect("summary"));
    for example in &tally.examples {
        println!("  {example}");
    }
    if let Some(path) = json_out {
        fs::write(path, serde_json::to_string_pretty(&summary).expect("summary")).expect("write --json");
    }
    let green = tally.differed == 0 && overlay_matched == overlay_checked && settings_matched == settings_checked && dates_matched == dates.len() && catalog_diffs.is_empty();
    std::process::exit(if green { 0 } else { 1 });
}

fn first_difference(a: &str, b: &str) -> String {
    let at = a.chars().zip(b.chars()).take_while(|(x, y)| x == y).count();
    let around = |s: &str| s.chars().skip(at.saturating_sub(30)).take(70).collect::<String>();
    format!("at char {at}: rust …{}… ts …{}…", around(a), around(b))
}
