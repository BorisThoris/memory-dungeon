//! `memorize-phase-rules.ts`: the study window ends and play begins.

use crate::state::{nni, nni_value, RunState};
use crate::Step;

pub const INITIAL_RECALL_FOCUS: f64 = 1.0;
pub const RECALL_FOCUS_MAX: f64 = 3.0;

/// `normalizeRecallFocus`.
pub fn normalize_recall_focus(focus: f64) -> f64 {
    RECALL_FOCUS_MAX.min(nni(focus).max(0.0))
}

/// `getMemorizePhaseRecallFocus`.
fn memorize_phase_recall_focus(run: &RunState) -> f64 {
    let Some(previous) = run.last_level_result.as_ref() else { return INITIAL_RECALL_FOCUS };
    let matches = nni_value(previous.get("recallMatches"));
    let mistakes = nni_value(previous.get("recallMistakes"));
    normalize_recall_focus(if mistakes > 0.0 {
        0.0
    } else if matches >= 2.0 {
        INITIAL_RECALL_FOCUS + 1.0
    } else {
        INITIAL_RECALL_FOCUS
    })
}

/// `finishMemorizePhase`.
pub fn finish_memorize_phase(run: &RunState) -> Step {
    if run.status != "memorize" {
        return Ok(run.clone());
    }
    let mut next = run.clone();
    next.status = "playing".into();
    next.recall_focus = memorize_phase_recall_focus(run);
    next.timer_state.memorize_remaining_ms = None;
    next.timer_state.paused_from_status = None;
    Ok(next)
}
