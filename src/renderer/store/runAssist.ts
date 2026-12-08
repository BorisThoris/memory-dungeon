import type { RunState, Settings } from '../../shared/contracts';

/*
 * An assisted run (owner, 2026-11-18): pair-distance hints show where a card's match lies, so a run
 * that had them on at any point is labelled in history and kept off the global record. Sticky:
 * turning them off mid-run does not unlabel it. Seen-card marks (2026-12-08, `seenCards.ts`) hold
 * the player's memory of which cards were turned, so they assist the same way.
 *
 * Tracked here rather than on the live run: the run object is replaced only by the rules, and
 * rewriting it from a store listener would break every check that a no-op left it alone. The flag
 * reaches the run once, when it ends (`runResolutionController`).
 */
let assistedThisRun = false;

/**
 * Whether the settings have an assist on that keeps a run off the global record. Only the seen-card
 * marks count for now (2026-12-08): pair-distance hints are on by default, and until this date their
 * flag never reached the saved summary, so counting them would quietly take every default run off the
 * record. Whether hints should cost the record again (the 2026-11-18 wording) is the owner's call.
 */
export const assistSettingsOn = (settings: Pick<Settings, 'pairProximityHintsEnabled' | 'seenCardMarksEnabled'>): boolean =>
    settings.seenCardMarksEnabled === true;

/** A run begins when there was none, or the last one was over. */
const isRunStart = (previous: RunState | null, next: RunState): boolean =>
    next.status !== 'gameOver' && (previous === null || previous.status === 'gameOver');

export const trackRunAssist = (previous: RunState | null, next: RunState | null, hintsOn: boolean): void => {
    if (!next) return;
    if (isRunStart(previous, next)) assistedThisRun = false;
    if (hintsOn && next.status !== 'gameOver') assistedThisRun = true;
};

/** The run as it ended, marked when hints were on at any point in it. */
export const withRunAssist = <T extends RunState>(run: T): T => (assistedThisRun ? { ...run, assisted: true } : run);
