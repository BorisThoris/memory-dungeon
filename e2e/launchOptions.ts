import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { LaunchOptions } from '@playwright/test';

/**
 * The browser launch options every e2e run uses, in one place, so a spec that needs extra flags adds them
 * instead of replacing the defaults.
 *
 * `test.use({ launchOptions: { args: [...] } })` replaces the config's `launchOptions` outright (it is not
 * merged), so a spec that set its own `args` silently dropped the GPU flags below and rendered WebGL in
 * SwiftShader on the CPU: on 2026-12-16 one such spec (`living-elements`) held about nine of the VM's 16
 * cores for its whole run. Specs call `e2eLaunchOptions(['--mute-audio'])` instead.
 */

/**
 * The Chromium to launch when the pinned build is not installed (the Android runners: Termux has no
 * Playwright build, so they point at a system Chromium).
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

export const systemChromiumPath = resolveSystemChromium();

/**
 * WebGL on the GPU. Headless Chromium otherwise renders WebGL in SwiftShader on the CPU: on the
 * owner's RTX 3090, inside the isolated test window station, a 1080p shader frame took 216 ms in
 * SwiftShader and 0.75 ms on D3D11. 2D canvas stays on the CPU so canvas hashes do not change.
 * On Windows that is D3D11. In WSL (a Linux host with `/dev/dxg`, the owner's VM sharing the same 3090) it is D3D12
 * through ANGLE on EGL with Mesa's d3d12 driver and no display: measured 2026-12-01, Playwright's defaults there gave
 * SwiftShader and 200 full-HD clears in 4114 ms, these flags gave "D3D12 (NVIDIA GeForce RTX 3090)" in 782 ms. The same
 * 30 test-hall rooms, same commit, machine busy: SwiftShader at one worker 1095 s (one timeout), the GPU at one worker
 * 813 s (all passed), the GPU at four workers 536 s with 9 rooms timing out in `newPage`, so the hall stays at one worker.
 * Other hosts (CI, the Android runners' system Chromium) keep Playwright's defaults; PLAYWRIGHT_GPU=0 turns it off everywhere.
 */
const gpuEnabled = !systemChromiumPath && process.env.PLAYWRIGHT_GPU !== '0';
const isWsl = process.platform === 'linux' && existsSync('/dev/dxg');
if (gpuEnabled && isWsl) {
    // Mesa picks the d3d12 Gallium driver from the environment the browser inherits; plain GL without it is SwiftShader.
    process.env.GALLIUM_DRIVER ??= 'd3d12';
}
export const gpuWebglArgs: string[] = !gpuEnabled
    ? []
    : process.platform === 'win32'
      ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-accelerated-2d-canvas']
      : isWsl
        ? ['--use-gl=angle', '--use-angle=gl-egl', '--ozone-platform=headless', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-accelerated-2d-canvas']
        : [];

/** The default launch options plus a spec's own flags (later flags win where Chromium sees a duplicate). */
export const e2eLaunchOptions = (extraArgs: string[] = []): LaunchOptions => {
    const args = [...gpuWebglArgs, ...extraArgs];
    return {
        ...(systemChromiumPath ? { executablePath: systemChromiumPath } : {}),
        ...(args.length ? { args } : {})
    };
};
