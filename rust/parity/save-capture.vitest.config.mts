/**
 * Runs the TS tests that hand saves to the save boundary, with `save-capture.setup.ts` writing down every input
 * (the save corpus, `docs/rust-rewrite/PLAN.md` section 2.6). Used by `rust/parity/save-run.sh`.
 */
import path from 'node:path';
import { defineConfig } from 'vitest/config';
import viteConfig from '../../vite.config.mts';

const repo = path.resolve(__dirname, '../..');

/** Every test file that calls a save normalizer (`rg -l 'normalizeUnknownSaveData|normalizeSaveData|normalizeUnknownSettings'`). */
export const SAVE_TEST_FILES = [
    'src/shared/feat-unlocks.test.ts',
    'src/shared/save-data.test.ts',
    'src/shared/playtest-report.test.ts',
    'src/shared/run-summary-rules.test.ts',
    'src/shared/kit-marks-rules.test.ts',
    'src/shared/descent-record.test.ts',
    'src/shared/trial-modifiers.test.ts',
    'src/shared/achievement-reachability.test.ts',
    'src/shared/profile-deepest-floor.test.ts',
    'src/shared/key-bindings.test.ts',
    'src/shared/daily-seed.test.ts',
    'src/shared/cosmetics.test.ts',
    'src/shared/authored-challenges.test.ts',
    'src/shared/version-gate.test.ts',
    'src/shared/replay-record.test.ts',
    'src/renderer/desktop-client.test.ts',
    'src/main/save-file-guard.test.ts',
    'src/main/saveRepository.test.ts',
    'src/main/persistence-write-error.test.ts',
    'src/renderer/components/memoryHelpNote.test.ts',
    'src/main/persistence.test.ts',
    'src/renderer/store/saveFileReload.test.ts',
    'src/renderer/store/playtestStoreSlice.test.ts'
];

export default defineConfig((env) => {
    const base = typeof viteConfig === 'function' ? viteConfig(env) : viteConfig;
    const test = base.test ?? {};
    return {
        ...base,
        root: repo,
        test: {
            ...test,
            include: SAVE_TEST_FILES,
            setupFiles: [path.join(repo, 'vitest.setup.ts'), path.join(repo, 'rust/parity/save-capture.setup.ts')],
            maxWorkers: 2
        }
    };
});
