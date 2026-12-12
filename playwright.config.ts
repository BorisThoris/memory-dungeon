import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PlaywrightTestConfig } from '@playwright/test';

/**
 * The Chromium to launch when the pinned build is not installed.
 *
 * `PLAYWRIGHT_CHROMIUM_PATH` says it outright. Failing that, a runner that sets the standard
 * `PLAYWRIGHT_BROWSERS_PATH` usually has a browser under it, and taking that is what lets a gate
 * run from `yarn fullcheck` rather than only from a shell that happened to export a second
 * variable — a gate that cannot start is worse than no gate, because it reports as a failure
 * with nothing to say about the product.
 */
const resolveSystemChromium = (): string | null => {
    const explicit = process.env.PLAYWRIGHT_CHROMIUM_PATH;
    if (explicit) {
        return explicit;
    }
    const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
    if (!root || root === '0') {
        return null;
    }
    const candidate = join(root, 'chromium');
    return existsSync(candidate) ? candidate : null;
};

const systemChromiumPath = resolveSystemChromium();

/**
 * WebGL on the GPU. Headless Chromium otherwise renders WebGL in SwiftShader on the CPU: on the
 * owner's RTX 3090, inside the isolated test window station, a 1080p shader frame took 216 ms in
 * SwiftShader and 0.75 ms on D3D11. 2D canvas stays on the CPU so canvas hashes do not change.
 * On Windows that is D3D11. In WSL (a Linux host with `/dev/dxg`, the owner's VM sharing the same 3090) it is D3D12
 * through ANGLE on EGL with Mesa's d3d12 driver and no display: measured 2026-12-01, Playwright's defaults there gave
 * SwiftShader and 200 full-HD clears in 4114 ms, these flags gave "D3D12 (NVIDIA GeForce RTX 3090)" in 782 ms. The same
 * 30 test-hall rooms, same commit, machine busy: SwiftShader at one worker 1095 s (one timeout), the GPU at one worker
 * 813 s (all passed), the GPU at four workers 536 s with 9 rooms timing out in `newPage`, so the hall stays at one worker.
 * Other hosts (CI) keep Playwright's defaults; PLAYWRIGHT_GPU=0 turns it off everywhere.
 */
const gpuEnabled = !systemChromiumPath && process.env.PLAYWRIGHT_GPU !== '0';
const isWsl = process.platform === 'linux' && existsSync('/dev/dxg');
if (gpuEnabled && isWsl) {
    // Mesa picks the d3d12 Gallium driver from the environment the browser inherits; plain GL without it is SwiftShader.
    process.env.GALLIUM_DRIVER ??= 'd3d12';
}
const gpuWebglArgs = !gpuEnabled
    ? []
    : process.platform === 'win32'
      ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-accelerated-2d-canvas']
      : isWsl
        ? ['--use-gl=angle', '--use-angle=gl-egl', '--ozone-platform=headless', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-accelerated-2d-canvas']
        : [];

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
        /** Point at a system Chromium when the pinned browser build is not installed (remote runners). */
        ...(systemChromiumPath ? { launchOptions: { executablePath: systemChromiumPath } } : {}),
        ...(gpuWebglArgs.length ? { launchOptions: { args: gpuWebglArgs } } : {}),
        // (gpuWebglArgs is empty whenever systemChromiumPath is set, so the two launchOptions never overwrite each other.)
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
