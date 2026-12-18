import type { RunState } from '../../shared/contracts';
import type { SoakCheck } from '../../shared/run-soak';

/** What a trial or a challenge fixes before the first floor: none of it may change in play. */
const setupOf = (run: RunState): string =>
    JSON.stringify([
        run.depth ?? 0,
        run.startingKit ?? null,
        run.wildMenuRun === true,
        run.activeContract?.noShuffle === true,
        run.activeContract?.maxPinsTotalRun ?? null,
        run.dailySeed ?? null,
        run.challengeId ?? null
    ]);

/** The seeded trials' and the challenges' whole-run soak invariants (`daily-seed.ts`, `authored-challenges.ts`). */
export const invariants: Record<string, SoakCheck> = {
    'a trial or a challenge keeps its setup in play: Depth, kit, vows, Wild and its mark never change': (before, run) =>
        before && setupOf(before) !== setupOf(run) ? `the setup moved from ${setupOf(before)} to ${setupOf(run)}` : null,
    // The Pin vow is a trial modifier and half of three challenges: its ten pins hold for the whole run.
    'a Pin-vowed run never places more pins than its vow allows': (_before, run) => {
        const cap = run.activeContract?.maxPinsTotalRun;
        return cap != null && (run.pinsPlacedCountThisRun ?? 0) > cap ? `${run.pinsPlacedCountThisRun} pins placed under a vow of ${cap}` : null;
    }
};
