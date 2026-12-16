import { createNewRun } from '../../shared/run-creation-rules';
import { advanceToNextLevel } from '../../shared/next-floor-transition-rules';
import { finishMemorizePhase } from '../../shared/memorize-phase-rules';
import { normalizeSaveData } from '../../shared/save-data';
import type { RunState } from '../../shared/contracts';
import { runChainTier } from '../../shared/chain-tier-rules';
import { createPlayablePathFixture } from '../../shared/playable-path-fixtures';
import { useAppStore } from '../store/useAppStore';
import { getDistantCardLookStats } from '../components/distantCardLooks';

/**
 * The performance study's seam (docs/product/PERFORMANCE_STACK_STUDY_2026-12-16.md).
 *
 * Installed only in a build made with `VITE_PERF_SEAM=1` (App.tsx imports this module behind that
 * flag, so a shipping build never contains it). It lets a headless harness put a floor of any depth
 * on the board through the game's own floor transition, then play it through the store's own
 * `pressTile`, which is how `spikes/perf-study/measure-today.mjs` reaches 1024 and 4096 pairs.
 */
export const perfRunAtLevel = (level: number, runSeed: number): RunState => {
    const base = createNewRun(0, { runSeed, gameMode: 'endless' });
    const prior = { ...base, status: 'levelComplete', board: { ...base.board!, level: level - 1 } } as RunState;
    // No miss bank: a run built without one never ends on a miss, so a measurement can miss freely.
    return { ...finishMemorizePhase(advanceToNextLevel(prior)), missBank: undefined };
};

export const installPerfSeam = (): void => {
    (window as unknown as { __memoryDungeonPerf: unknown }).__memoryDungeonPerf = {
        store: useAppStore,
        /** The distant cards' look cache (`distantCardLooks.ts`): looks held, bytes, hits, evictions. */
        distantCardLooks: getDistantCardLookStats,
        chainTier: (): string => {
            const run = useAppStore.getState().run;
            return run ? runChainTier(run) : 'none';
        },
        /** The cascade-clump fixture: Clean, Sharp, then Fever on the third match (`cascade-clump-fixture.test.ts`). */
        loadCascadeClump: (): { pairs: number } => {
            const fixture = createPlayablePathFixture('cascadeClump');
            const saveData = normalizeSaveData({ ...useAppStore.getState().saveData, onboardingDismissed: true });
            useAppStore.setState({ view: 'playing', run: { ...fixture.run!, missBank: undefined }, saveData, matchScorePop: null, mismatchScorePop: null });
            return { pairs: fixture.run!.board!.pairCount };
        },
        loadLevel: (level: number, runSeed = 4242): { pairs: number; tiles: number; buildMs: number } => {
            const started = performance.now();
            const run = perfRunAtLevel(level, runSeed);
            const buildMs = performance.now() - started;
            const saveData = normalizeSaveData({ ...useAppStore.getState().saveData, onboardingDismissed: true });
            useAppStore.setState({
                view: 'playing',
                run,
                saveData,
                boardPinMode: false,
                peekModeArmed: false,
                tileSwapArmed: false,
                tileSwapFirstTileId: null,
                matchScorePop: null,
                mismatchScorePop: null
            });
            return { pairs: run.board!.pairCount, tiles: run.board!.tiles.length, buildMs };
        }
    };
};
