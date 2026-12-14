import type { SoakCheck } from '../../shared/run-soak';
import { forgeStrikeCheck, quenchTongsBeat } from '../flint/soak';

/** The Quench Tongs' whole-run soak invariants (rules 127, `relic-pool-forge.ts`). */
export const invariants: Record<string, SoakCheck> = {
    'a Quench Tongs strike answers a match that lifts the chain a rung, at most one pair more than the rung’s place, each a face-down pair not turned since the study': forgeStrikeCheck('quench_tongs', 'Quench Tongs', quenchTongsBeat)
};
