//! `uiSfx.ts`: the interface's and the menu's one-shots. Each plays its recording, or a short tone without one.

use super::manifest::sample;
use super::{Pool, Sfx, Source, INAUDIBLE, SILENCE};
use crate::webaudio::{Param, Wave};

/// `UiSfxCue`: the TS name, the recording, and the tone under it (from, to, seconds, shape).
pub const UI_CUES: [(&str, &str, f64, Option<f64>, f64, Wave); 11] = [
    ("click", "ui-click", 620.0, None, 0.04, Wave::Sine),
    ("confirm", "ui-confirm", 520.0, Some(760.0), 0.09, Wave::Triangle),
    ("back", "ui-back", 360.0, Some(240.0), 0.08, Wave::Sine),
    ("counter", "ui-counter", 860.0, None, 0.035, Wave::Sine),
    ("menuOpen", "menu-open", 280.0, Some(540.0), 0.16, Wave::Triangle),
    ("runStart", "run-start", 220.0, Some(620.0), 0.22, Wave::Triangle),
    ("introSting", "intro-sting", 280.0, Some(880.0), 0.24, Wave::Triangle),
    ("pauseOpen", "pause-open", 340.0, Some(260.0), 0.12, Wave::Triangle),
    ("pauseResume", "pause-resume", 410.0, Some(690.0), 0.12, Wave::Triangle),
    ("gameOverOpen", "game-over-open", 210.0, Some(132.0), 0.2, Wave::Sawtooth),
    ("copy", "ui-copy", 760.0, Some(980.0), 0.08, Wave::Sine),
];

impl Sfx {
    /// `playUiCue` with the cue's own tone. An unknown name plays nothing.
    pub fn play_ui(&mut self, cue: &str, gain: f64) {
        let Some(&(_, key, hz, hz_end, seconds, wave)) = UI_CUES.iter().find(|c| c.0 == cue) else { return };
        if gain <= INAUDIBLE {
            self.silence_ui();
            return;
        }
        let Some(sample) = sample(key) else { return };
        let at = self.time;
        self.make_room(Pool::Ui, sample.category);
        let (source, peak, length) = match self.durations.get(key) {
            Some(&length) => (Source::Sample { key, rate: 1.0, detune_cents: 0.0 }, gain * 0.32, length),
            None => {
                let mut pitch = Param::new(440.0).set(hz, at);
                if let Some(end) = hz_end {
                    pitch = pitch.exponential(end.max(20.0), at + seconds);
                }
                (Source::Tone { wave, hz: pitch }, gain * 0.28, seconds)
            }
        };
        let level = Param::new(1.0).set(SILENCE, at).exponential(peak, at + 0.01).exponential(SILENCE, at + length);
        self.start(Pool::Ui, sample.category, source, level, at, at + length + 0.02);
    }
}
