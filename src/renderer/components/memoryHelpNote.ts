import type { SaveData, Settings } from '../../shared/contracts';
import { DESCENT_ACTS } from '../../shared/floor-mutator-schedule';

/**
 * When the menu's note on the helps for a weaker memory is owed (2026-12-13).
 *
 * A player with a weaker memory who found the game was not for them never learned that the helps
 * were there (a Replicat review, the 2026-12-13 competitor sweep). So the menu names them once: to
 * a new player, and to a player whose last run ran out of misses in the first act. It waits behind
 * the other first-boot words (the flashing-light note, the playtest welcome) so the menu asks one
 * thing at a time, and it is never owed to a player who already has seen-card marks on.
 * Put away, it stays away for the profile (`SaveData.memoryHelpNoteSeen`).
 */

/** The last floor of the first act (the Gate): a run that ran dry by here ended early. */
export const MEMORY_HELP_EARLY_FLOOR = DESCENT_ACTS[0]?.lastFloor ?? 12;

export interface MemoryHelpNoteInput {
    readonly save: Pick<SaveData, 'onboardingDismissed' | 'memoryHelpNoteSeen' | 'lastRunSummary'>;
    readonly settings: Pick<Settings, 'seenCardMarksEnabled'>;
    /** Another first-boot note is up (flashing light, the playtest welcome): this one waits its turn. */
    readonly otherNoteShowing: boolean;
}

/**
 * A first boot asks once (`playtest-self-guided.spec.ts`): once the playtest's welcome has been up this boot, this note
 * does not follow it in the same session; it waits for the next launch. `askedBefore` is what this boot already knew.
 */
export const playtestWelcomeAskedThisBoot = (askedBefore: boolean, welcomeDue: boolean): boolean => askedBefore || welcomeDue;

/** The last run ran out of misses within the first act; a practice run does not count. */
export const lastRunEndedEarly = (summary: SaveData['lastRunSummary'] | undefined): boolean =>
    summary != null &&
    summary.practiceMode !== true &&
    summary.runEndReason === 'miss_budget' &&
    summary.highestLevel <= MEMORY_HELP_EARLY_FLOOR;

export const memoryHelpNoteDue = ({ save, settings, otherNoteShowing }: MemoryHelpNoteInput): boolean => {
    if (save.memoryHelpNoteSeen === true) return false;
    if (settings.seenCardMarksEnabled === true) return false;
    if (otherNoteShowing) return false;
    return !save.onboardingDismissed || lastRunEndedEarly(save.lastRunSummary);
};
