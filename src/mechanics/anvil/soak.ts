import type { SoakCheck } from '../../shared/run-soak';
import { anvilBeat, forgeStrikeCheck } from '../flint/soak';

/** The Anvil's whole-run soak invariants (rules 127, `relic-pool-forge.ts`). */
export const invariants: Record<string, SoakCheck> = {
    'an Anvil strike answers a match on every second link of the chain and takes one face-down pair not turned since the study': forgeStrikeCheck('anvil', 'Anvil', anvilBeat)
};
