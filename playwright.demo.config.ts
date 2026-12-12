import type { PlaywrightTestConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * The demo flavour in the browser (`e2e/demo-flavour.spec.ts`): its own dev server with `VITE_BUILD_FLAVOUR=demo`, the
 * way `yarn package:win:demo` builds the renderer, on its own port and never reusing a server that might be another
 * checkout's full build. `PLAYWRIGHT_DEMO_PORT` moves it.
 */
const parsedPort = Number.parseInt(process.env.PLAYWRIGHT_DEMO_PORT ?? '', 10);
const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5197;
const baseURL = `http://127.0.0.1:${port}`;

const config: PlaywrightTestConfig = {
    ...base,
    testIgnore: [],
    testMatch: 'demo-flavour.spec.ts',
    globalSetup: undefined,
    workers: 1,
    use: { ...base.use, baseURL },
    webServer: {
        command: `cross-env VITE_BUILD_FLAVOUR=demo E2E_DISABLE_HMR=1 yarn vite --host 127.0.0.1 --port ${port} --strictPort`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 180_000
    }
};

export default config;
