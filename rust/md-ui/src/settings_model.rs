//! Which settings this build shows, and reading and changing one by its key. A setting is shown once something in Rust
//! reads it; the others stay in the save untouched.

use crate::data::settings_text::{KEY_ACTIONS, ROWS};
use crate::data::{Kind, Row};
use md_platform::model::{JsNum, Settings};

/// The controls shown, and what reads each.
pub const SHOWN: &[(&str, &str)] = &[
    ("echoFeedbackEnabled", "md-core's create_run, from the next run"),
    ("masterVolume", "md-audio"),
    ("musicVolume", "md-audio"),
    ("dailyMusicEnabled", "md-audio"),
    ("sfxVolume", "md-audio"),
    ("uiScale", "md-app's shell"),
    ("reduceMotion", "md-app's cards and rooms"),
    ("highContrast", "md-ui"),
    ("largerText", "md-ui"),
    ("waitOnMiss", "md-core's create_run, from the next run"),
];

/// The shortcuts list has no screen here yet, so its key is not offered.
pub fn shown_key_actions() -> impl Iterator<Item = (&'static str, &'static str)> {
    KEY_ACTIONS.iter().filter(|(id, ..)| *id != "help").map(|(id, name, _)| (*id, *name))
}

pub fn shown_rows() -> impl Iterator<Item = &'static Row> {
    ROWS.iter().filter(|row| SHOWN.iter().any(|(key, _)| *key == row.key))
}

pub fn is_on(s: &Settings, key: &str) -> bool {
    match key {
        "echoFeedbackEnabled" => s.echo_feedback_enabled,
        "dailyMusicEnabled" => s.daily_music_enabled,
        "reduceMotion" => s.reduce_motion,
        "highContrast" => s.high_contrast,
        "largerText" => s.larger_text,
        "waitOnMiss" => s.wait_on_miss,
        _ => false,
    }
}

pub fn toggle(s: &mut Settings, key: &str) {
    let on = match key {
        "echoFeedbackEnabled" => &mut s.echo_feedback_enabled,
        "dailyMusicEnabled" => &mut s.daily_music_enabled,
        "reduceMotion" => &mut s.reduce_motion,
        "highContrast" => &mut s.high_contrast,
        "largerText" => &mut s.larger_text,
        "waitOnMiss" => &mut s.wait_on_miss,
        _ => return,
    };
    *on = !*on;
}

fn number_mut<'a>(s: &'a mut Settings, key: &str) -> Option<&'a mut JsNum> {
    Some(match key {
        "masterVolume" => &mut s.master_volume,
        "musicVolume" => &mut s.music_volume,
        "sfxVolume" => &mut s.sfx_volume,
        "uiScale" => &mut s.ui_scale,
        _ => return None,
    })
}

pub fn number(s: &Settings, key: &str) -> f64 {
    match key {
        "masterVolume" => s.master_volume.0,
        "musicVolume" => s.music_volume.0,
        "sfxVolume" => s.sfx_volume.0,
        "uiScale" => s.ui_scale.0,
        _ => 0.0,
    }
}

fn range(key: &str) -> Option<(f64, f64, f64)> {
    match ROWS.iter().find(|row| row.key == key)?.kind {
        Kind::Slider { min, max, step, .. } => Some((min, max, step)),
        _ => None,
    }
}

/// Sets a slider to the step nearest a value, as a browser's range input does.
fn set_number(s: &mut Settings, key: &str, value: f64) {
    let (Some((min, max, step)), Some(slot)) = (range(key), number_mut(s, key)) else { return };
    let stepped = min + ((value.clamp(min, max) - min) / step).round() * step;
    // The steps are hundredths: this drops what the sum left behind them.
    slot.0 = ((stepped * 100.0).round() / 100.0).min(max);
}

/// A slider pressed at this share of its thread.
pub fn slide_to(s: &mut Settings, key: &str, share: f64) {
    if let Some((min, max, _)) = range(key) {
        set_number(s, key, min + share.clamp(0.0, 1.0) * (max - min));
    }
}

/// A slider moved by an arrow key.
pub fn nudge(s: &mut Settings, key: &str, steps: f64) {
    if let Some((_, _, step)) = range(key) {
        set_number(s, key, number(s, key) + steps * step);
    }
}

/// `safeUiScaleFor` (`uiScaleLimits.ts`): the scale asked for on a large window, 1 on a phone or one as small.
pub fn safe_ui_scale(asked: f64, width: f32, height: f32) -> f64 {
    const PHONE: f32 = 760.0;
    const TABLET: f32 = 1220.0;
    let short_desktop = width > TABLET && width > height && height <= PHONE;
    if !asked.is_finite() || width <= PHONE || (height <= PHONE && !short_desktop) {
        1.0
    } else {
        asked.min(1.2)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use md_platform::SaveData;

    #[test]
    fn every_shown_control_exists_and_changes_its_setting() {
        for (key, _) in SHOWN {
            let row = ROWS.iter().find(|row| row.key == *key).unwrap_or_else(|| panic!("{key} is no control"));
            let before = SaveData::default_save().settings;
            let mut after = before.clone();
            match row.kind {
                Kind::Toggle => {
                    toggle(&mut after, key);
                    assert_ne!(is_on(&before, key), is_on(&after, key), "{key}");
                }
                Kind::Slider { min, max, .. } => {
                    slide_to(&mut after, key, 0.0);
                    assert_eq!(number(&after, key), min, "{key}");
                    slide_to(&mut after, key, 1.0);
                    assert_eq!(number(&after, key), max, "{key}");
                }
                Kind::Choice(_) => panic!("{key}: no choice is shown yet"),
            }
            assert_ne!(before, after, "{key} changed nothing in the save");
        }
    }

    #[test]
    fn a_slider_stops_on_its_steps() {
        let mut s = SaveData::default_save().settings;
        slide_to(&mut s, "masterVolume", 0.8333);
        assert_eq!(s.master_volume.0, 0.85);
        nudge(&mut s, "masterVolume", -1.0);
        assert_eq!(s.master_volume.0, 0.8);
        nudge(&mut s, "masterVolume", 9.0);
        assert_eq!(s.master_volume.0, 1.0);
    }
}
