import type { RunState } from '../../shared/contracts';
import { actBossEmblemUrl } from '../assets/ui/emblems/emblemArt';
import { nextBossActFor } from './descentMapModel';

/** The emblem of the boss the run walks toward (`emblemArt.ts`), for the doors before it; null past the Warden. */
export const nextBossEmblem = (run: Pick<RunState, 'board' | 'stats'> & Partial<Pick<RunState, 'runRulesVersion'>>): string | null => {
    const act = nextBossActFor(run);
    return act ? actBossEmblemUrl(act) : null;
};
