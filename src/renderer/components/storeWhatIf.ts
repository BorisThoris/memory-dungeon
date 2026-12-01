import type { RelicId, RunState } from '../../shared/contracts';
import { heldRelicIds } from '../../shared/run-relic-rules';
import { CROWN_STEP, SNOWBALL_RELICS_FROM } from '../../shared/snowball-relic-rules';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import { STORE_LOOK_COPY } from '../copy/storeLook';

/**
 * **The stop's what-if line** (ST-7, `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md` section 6): what a shelf
 * relic would have done on the floor just cleared, read from what the run already records. It answers only where that
 * record settles the answer exactly; every other relic gets no line, never an estimate.
 *
 * - **Glass Crown**: the run counts its clean floors in a row whether or not it holds the Crown
 *   (`cleanFloorStreak`, kept from rules 100 by `floor-clear-transition.ts`), and the Crown multiplies every match's
 *   score by `1 + CROWN_STEP` for each of them (`relicScoreFactors`), so the factor it would bring is known.
 * - **Second Wind** and **Mend Thread**: the cleared floor's misses (`lastLevelResult.mistakes`). A cleared floor
 *   ends on a match, so a miss on it was always followed by one (the Thread's trigger). Both are left silent when the
 *   run holds a relic that forgives a miss or holds a life above the cap, since which miss that relic took is not
 *   recorded.
 */
const FORGIVES_A_MISS: readonly RelicId[] = ['second_wind', 'tide_heart', 'gamblers_purse', 'frenzy_dial', 'mend_thread'];

type WhatIfRun = Pick<RunState, 'relics' | 'lastLevelResult'> & Partial<Pick<RunState, 'cleanFloorStreak' | 'runRulesVersion'>>;

export const storeWhatIf = (run: WhatIfRun, id: RelicId): string | null => {
    if (id === 'glass_crown') {
        if ((run.runRulesVersion ?? 0) < SNOWBALL_RELICS_FROM) return null;
        const streak = runNonNegativeInteger(run.cleanFloorStreak);
        return streak > 0 ? STORE_LOOK_COPY.whatIfCrown(streak, (1 + CROWN_STEP * streak).toFixed(2)) : null;
    }
    if (id !== 'second_wind' && id !== 'mend_thread') return null;
    const misses = runNonNegativeInteger(run.lastLevelResult?.mistakes);
    if (misses === 0) return null;
    const held = heldRelicIds(run);
    if (held.some((relic) => FORGIVES_A_MISS.includes(relic))) return null;
    return id === 'second_wind' ? STORE_LOOK_COPY.whatIfSecondWind : STORE_LOOK_COPY.whatIfMendThread;
};
