import type { CreateRunOptions } from './run-creation-rules';
import { createNewRun, createWildRun } from './run-creation-rules';
import type { RunState } from './contracts';
import type { RunShareKey } from './run-share-key';

/**
 * Builds the run a share key describes.
 *
 * The key carries the seed *and* the rules version the run was played under, and both go in: tile
 * order is derived from the pair, so replaying an older key under today's rules would deal a
 * different board and quietly call it the same run. `runRulesVersionOverride` exists for exactly
 * this, and this is the first thing to use it.
 *
 * Every branch builds the run the setup sheet builds for the same choices, so a shared run and a
 * run started from the sheet are the same run, not two things that look alike.
 */

const CONTRACT_SCHOLAR = { maxMismatches: null, noShuffle: true };
const CONTRACT_PIN_VOW = { maxMismatches: null, maxPinsTotalRun: 10, noShuffle: false };

export const createRunFromShareKey = (
    key: RunShareKey,
    bestScore: number,
    meta: Partial<CreateRunOptions> = {}
): RunState => {
    const seeded: Partial<CreateRunOptions> = {
        ...meta,
        runRulesVersionOverride: key.rulesVersion,
        runSeed: key.seed,
        campPreference: key.campPreference,
        ...(key.depth ? { depth: key.depth } : {}),
        // The key's ban list and only the key's: a shared seed never takes the receiver's own list (`relic-ban-rules.ts`).
        relicBans: key.relicBans ? [...key.relicBans] : [],
        // The key's kit and only the key's (`starting-kit-rules.ts`): a shared seed never takes the receiver's sheet.
        startingKit: key.startingKit ?? null
    };

    switch (key.variant) {
        case 'pin_vow':
            return createNewRun(bestScore, { ...seeded, activeContract: CONTRACT_PIN_VOW });
        case 'practice':
            return createNewRun(bestScore, { ...seeded, practiceMode: true });
        case 'scholar':
            return createNewRun(bestScore, { ...seeded, activeContract: CONTRACT_SCHOLAR });
        case 'wild':
            return createWildRun(bestScore, seeded);
        default:
            return createNewRun(bestScore, seeded);
    }
};
