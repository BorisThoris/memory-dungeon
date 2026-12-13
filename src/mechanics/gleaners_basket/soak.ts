import type { SoakCheck } from '../../shared/run-soak';
import { basketBeat, harvestReapCheck } from '../scythe/soak';

/** The Gleaner's Basket's whole-run soak invariants (rules 126, `relic-pool-harvest.ts`). */
export const invariants: Record<string, SoakCheck> = {
    'a Gleaner’s Basket reap answers a match of two cards fresh since the study and takes one face-down pair not turned since then': harvestReapCheck('gleaners_basket', 'Gleaner’s Basket', basketBeat)
};
