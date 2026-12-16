import os from 'node:os';
import { configDefaults, defineConfig } from 'vitest/config';
import { censusTimeout } from './src/test/censusTimeout';
import viteConfig from './vite.config.mts';

/**
 * The vitest settings live in `vite.config.mts`; this file changes how many workers run them and in
 * what order.
 *
 * Workers: two was right for the Windows build machine, where many workers fail to start and fight
 * Defender over node_modules. Linux (the WSL VM, CI) runs the suite far faster with a worker per
 * core. `VITEST_MAX_WORKERS` overrides either (vitest reads it itself).
 *
 * Order: the census files below each play whole runs or thousands of boards, 20s to four minutes of
 * one core apiece. Run beside six hundred light files on every core of a shared VM they were starved
 * and timed out on the machine's load rather than the game (2026-12-02: five to six timeouts a full
 * run, a different set each time). So they are their own project, run after the light files
 * finish (`sequence.groupOrder`), each on a core of its own. The timing-sensitive files CLAUDE.md
 * names are here for the same reason: they spawn the repo's scripts or measure their own speed.
 *
 * A file runs on one core start to finish, so the longest file is the census's floor: the soak and
 * the endless report were split by describe and by test (2026-12-03) to keep any one file near two
 * minutes. Split a new census file the same way once it is the tail.
 */
export const CENSUS_TEST_FILES = [
    'src/shared/sim-endless-output.test.ts',
    'src/shared/sim-endless-health.test.ts',
    'src/shared/run-soak.test.ts',
    'src/shared/run-soak-relics.test.ts',
    'src/shared/archetype-pressure-simulation.test.ts',
    'src/shared/release-checklist.test.ts',
    'src/shared/cascade-balance-simulation.test.ts',
    'src/shared/ai-repo-model.test.ts',
    'src/shared/late-board.test.ts',
    'src/shared/authored-floors.test.ts',
    'src/shared/i18n-rules-isolation.test.ts',
    'src/shared/run-occupancy-simulation.test.ts',
    'src/shared/system-occupancy-simulation.test.ts',
    'src/shared/difficulty-curve-simulation.test.ts',
    'src/shared/gate-changed.test.ts',
    'src/shared/gameplay-journal-cost.test.ts',
    'src/shared/playtest-dry-run.test.ts',
    'src/shared/achievement-variety-soak.test.ts',
    'src/shared/stop-shelf-experiment.test.ts'
];

const maxWorkers = process.platform === 'win32' ? 2 : Math.max(1, os.availableParallelism());

export default defineConfig((env) => {
    const { test: baseTest = {}, ...base } = typeof viteConfig === 'function' ? viteConfig(env) : viteConfig;
    /* No worker count on the projects: vitest then takes the root's, which is where `--maxWorkers` on
       the command line and `VITEST_MAX_WORKERS` land (gate:long-run's `--maxWorkers=1` and the gate
       runner's budget rely on that). */
    const { maxWorkers: _viteDefault, ...projectTest } = baseTest;
    void _viteDefault;
    const project = (test: Record<string, unknown>) => ({ ...base, test: { ...projectTest, ...test } });
    return {
        ...base,
        test: {
            ...baseTest,
            maxWorkers,
            projects: [
                project({ name: 'unit', exclude: [...configDefaults.exclude, ...CENSUS_TEST_FILES] }),
                /* Five minutes a test, not thirty seconds: the soak's whole runs took over thirty
                   beside the other census files at load 30, and a hung test still fails. CI stretches every
                   census limit by `CENSUS_TIMEOUT_SCALE` (`src/test/censusTimeout.ts`). */
                project({ name: 'census', include: CENSUS_TEST_FILES, sequence: { groupOrder: 1 }, testTimeout: censusTimeout(300_000) })
            ]
        }
    };
});
