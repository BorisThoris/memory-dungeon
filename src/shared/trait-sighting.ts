import type { RunState } from './contracts';
import { runFilteredStringArray } from './run-array-guards';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * The gate and the sightings of the trait charges (`trait-charge-rules.ts`, rules 115), apart from the charges themselves
 * so the flip and the peek can record a sighting without importing the board powers the Sweep shares with the bomb.
 */
export const TRAIT_CHARGES_FROM = 115;

export const traitCharges = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => runNonNegativeInteger(run.runRulesVersion) >= TRAIT_CHARGES_FROM;

/** The cards the player has turned face up this floor (rules 115). */
export const sightedTileIds = (run: Partial<Pick<RunState, 'sightedTileIds'>>): string[] => runFilteredStringArray(run.sightedTileIds);

/**
 * The run with `tileIds` added to the cards turned this floor. Only a flip or a peek calls this: the study shows every
 * card at once, so counting it would make every pair "seen" and the Inscription would ask nothing of memory. A sighting
 * belongs to the card, not its cell: a shuffle or a drift moves the card, and the player then has to find it again to
 * tap it, which is exactly the remembering the charge rewards. Before rules 115 the run comes back untouched.
 */
export const recordSighting = <R extends Partial<Pick<RunState, 'runRulesVersion' | 'sightedTileIds'>>>(run: R, tileIds: readonly string[]): R => {
    if (!traitCharges(run) || tileIds.length === 0) return run;
    const seen = sightedTileIds(run);
    const fresh = tileIds.filter((id) => !seen.includes(id));
    return fresh.length === 0 ? run : { ...run, sightedTileIds: [...seen, ...fresh] };
};
