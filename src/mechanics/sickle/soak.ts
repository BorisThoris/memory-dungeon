import type { SoakCheck } from '../../shared/run-soak';
import { harvestReapCheck, sickleBeat } from '../scythe/soak';

/** The Sickle's whole-run soak invariants (rules 126, `relic-pool-harvest.ts`). */
export const invariants: Record<string, SoakCheck> = {
    'a Sickle reap answers a match in line and takes one face-down pair not turned since the study': harvestReapCheck('sickle', 'Sickle', sickleBeat)
};
