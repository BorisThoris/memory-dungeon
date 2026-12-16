/* A run standing on floor `level`, dealt through the game's own floor transition (as `src/renderer/dev/perfSeam.ts`). */
import { createNewRun } from '../../src/shared/run-creation-rules';
import { advanceToNextLevel } from '../../src/shared/next-floor-transition-rules';
import { finishMemorizePhase } from '../../src/shared/memorize-phase-rules';
import type { RunState } from '../../src/shared/contracts';

export const runAtLevel = (level: number, runSeed = 4242): RunState => {
    const base = createNewRun(0, { runSeed, gameMode: 'endless' });
    const prior = { ...base, status: 'levelComplete', board: { ...base.board!, level: level - 1 } } as RunState;
    return { ...finishMemorizePhase(advanceToNextLevel(prior)), missBank: undefined };
};
