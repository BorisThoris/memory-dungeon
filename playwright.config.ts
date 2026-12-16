import type { PlaywrightTestConfig } from '@playwright/test';
import { e2eLaunchOptions } from './e2e/launchOptions';

/** PLAYWRIGHT_PORT lets parallel agent sessions each run the suite on their own dev server. */
const parsedPort = Number.parseInt(process.env.PLAYWRIGHT_PORT ?? '', 10);
const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5173;
const baseURL = `http://127.0.0.1:${port}`;

/**
 * PLAYWRIGHT_SERVE=preview runs the suites against the e2e bundle (`scripts/vite-e2e-bundle.ts`): one build,
 * then `vite preview`, instead of the dev server's ~929 module requests per boot. Each port gets its own
 * output directory so parallel agent sessions do not overwrite each other's build. E2E_SKIP_BUILD=1 reuses
 * the last build (only after no source change).
 */
const servePreview = process.env.PLAYWRIGHT_SERVE === 'preview';
const e2eOutDir = `dist-e2e-${port}`;
const previewCommand = [
    process.env.E2E_SKIP_BUILD === '1'
        ? null
        : `cross-env NODE_ENV=development VITE_OUT_DIR=${e2eOutDir} VITE_KEEP_WIP_PUBLIC_ASSETS=1 vite build --mode e2e --logLevel warn`,
    `cross-env VITE_OUT_DIR=${e2eOutDir} vite preview --mode e2e --host 127.0.0.1 --port ${port} --strictPort`
]
    .filter(Boolean)
    .join(' && ');


const parsedWorkers = Number.parseInt(process.env.PLAYWRIGHT_WORKERS ?? '', 10);
const workers = Number.isFinite(parsedWorkers) && parsedWorkers > 0 ? parsedWorkers : 1;

/** REF-079: fresh browser context per test is Playwright default; block SWs to avoid cross-test cache bleed. */
const config: PlaywrightTestConfig = {
    testDir: './e2e',
    // Electron launches the built app itself; playwright.desktop.config.ts runs it.
    testIgnore: ['desktop-launch.spec.ts', 'offline.spec.ts', 'demo-flavour.spec.ts'],
    /*
     * The app is a single strict-port Vite/WebGL target; broad parallel Playwright runs overload
     * startup, WebGL contexts, and route fixtures. Shards may opt into more workers through env.
     */
    fullyParallel: process.env.PLAYWRIGHT_FULLY_PARALLEL === '1',
    /*
     * 120 s, not Playwright's 30 s. A test that raises its own budget with `test.setTimeout` in its body
     * only gets it once its fixtures exist, so on a loaded machine `newPage`/`newContext` hit the default
     * 30 s first: those were most of the hall's failures (measured 2026-12-02, 30 rooms, load 27-49).
     * A hung test still fails, two minutes later.
     */
    timeout: 120_000,
    /*
     * One boot from the menu into a run before the first test, so the dev server has transformed the app's
     * modules before a test's 30 s boot waits start counting (`e2e/global-warmup.ts`, E2E_WARMUP=0 skips it).
     */
    globalSetup: './e2e/global-warmup.ts',
    workers,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 2 : 0,
    reporter: 'list',
    use: {
        headless: true,
        baseURL,
        /** GPU WebGL, or a system Chromium on the Android runners: see e2e/launchOptions.ts. Specs extend it with e2eLaunchOptions(). */
        launchOptions: e2eLaunchOptions(),
        serviceWorkers: 'block',
        /** Keeps CI artifacts smaller than `trace: 'on'` while preserving traces for flaky retries. */
        trace: 'retain-on-failure',
        video: 'retain-on-failure',
        // A boot that timed out shows what was on screen (the splash, the intro, the run's loading screen).
        screenshot: 'only-on-failure'
    },
    projects: [
        {
            name: 'chromium',
            use: {
                browserName: 'chromium',
                hasTouch: false,
                isMobile: false,
                viewport: { width: 1280, height: 720 }
            }
        }
    ],
    webServer: {
        command: servePreview ? previewCommand : `cross-env E2E_DISABLE_HMR=1 yarn vite --host 127.0.0.1 --port ${port} --strictPort`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        /** Cold caches / busy agents: avoid false failures while Vite prebundles (default 60s is tight). */
        timeout: 180_000
    }
};

export default config;
