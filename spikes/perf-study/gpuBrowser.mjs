// Headless Chromium on the RTX 3090 (ANGLE over GL-EGL on WSL's d3d12 Mesa driver), uncapped frame rate.
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

export const gpuFlags = () => execFileSync('gpu-chromium-flags', { encoding: 'utf8' }).trim().split(/\s+/);

export const launchGpuChromium = async ({ uncapped = true } = {}) => {
    for (const key of ['DISPLAY', 'WAYLAND_DISPLAY', 'PULSE_SERVER']) delete process.env[key];
    process.env.GALLIUM_DRIVER = 'd3d12';
    const args = [...gpuFlags(), '--mute-audio', '--autoplay-policy=no-user-gesture-required'];
    // Frame time is the cost of a frame, not the vsync interval: rAF runs as fast as the frame allows.
    if (uncapped) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
    return chromium.launch({ headless: true, args, env: { ...process.env, GALLIUM_DRIVER: 'd3d12' } });
};

export const webglRenderer = (page) => page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'no webgl2';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
});

/**
 * Samples rAF intervals for `ms` and returns p50/p95/p99/max in ms plus the frame count, and every frame over
 * 250 ms with the page time it ended at (`long`), to line up with a profile or a trace.
 */
export const sampleFrames = (page, ms) => page.evaluate((duration) => new Promise((resolve) => {
    const deltas = []; const long = []; let last = performance.now(); const end = last + duration;
    const tick = (now) => { deltas.push(now - last); if (now - last > 250) long.push({ at: Math.round(now), ms: Math.round(now - last) }); last = now; if (now < end) requestAnimationFrame(tick); else {
        const s = [...deltas].sort((a, b) => a - b); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
        resolve({ frames: s.length, p50: +q(.5).toFixed(2), p95: +q(.95).toFixed(2), p99: +q(.99).toFixed(2), max: +s[s.length - 1].toFixed(1), fps: +(1000 * s.length / duration).toFixed(1), long });
    } };
    requestAnimationFrame(tick);
}), ms);

if (process.argv[1]?.endsWith('gpuBrowser.mjs')) {
    const browser = await launchGpuChromium();
    const page = await browser.newPage();
    await page.goto('about:blank');
    console.log('renderer:', await webglRenderer(page));
    console.log('idle frames:', await sampleFrames(page, 1000));
    await browser.close();
}
