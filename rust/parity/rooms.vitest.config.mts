/** Runs `record-rooms.capture.ts` with the repo's own Vite config, so the rooms' art resolves as it does in the game. */
import path from 'node:path';
import { defineConfig } from 'vitest/config';
import viteConfig from '../../vite.config.mts';

const repo = path.resolve(__dirname, '../..');

export default defineConfig((env) => {
    const base = typeof viteConfig === 'function' ? viteConfig(env) : viteConfig;
    return { ...base, root: repo, test: { ...(base.test ?? {}), include: ['rust/parity/record-rooms.capture.ts'], setupFiles: [path.join(repo, 'vitest.setup.ts')], maxWorkers: 1 } };
});
