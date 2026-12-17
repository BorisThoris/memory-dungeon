/*
 * The same measurements on a real Android device's Chrome, over adb (RT7 Titan, 192.168.50.125:5555).
 * The caller sets up `adb reverse tcp:5377 tcp:5377`, `adb reverse tcp:5378 tcp:5378` and
 * `adb forward tcp:9333 localabstract:chrome_devtools_remote`, opens Chrome, and restores the device
 * afterwards. Frame time here is the real device's vsync-paced rAF interval (Chrome's limit stays on).
 *
 * SPIKES=wasm,ts,three (the default) picks the spike's variants, SPIKES= none; GAME_URL is the game build
 * (default http://127.0.0.1:5377), LEVELS its floors.
 * TRACE=1 also records every shader program and texture upload per phase (shaderTrace.mjs, uploadTrace.mjs;
 * GAME_DIST names the build's folder, for its source maps); PROFILE=1 records a CPU profile of each board's
 * mount, idle and cascade, written beside OUT. Every frame over 250 ms is listed with its page time.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { sampleFrames, webglRenderer } from './gpuBrowser.mjs';
import { bucketProfile } from './profileBuckets.mjs';
import { installShaderTrace, setShaderPhase, takeShaderTrace } from './shaderTrace.mjs';
import { installUploadTrace, takeUploadTrace } from './uploadTrace.mjs';

const OUT = process.env.OUT ?? 'tablet.json';
const MS = Number(process.env.PHASE_MS ?? 5000);
const SPIKES = (process.env.SPIKES ?? 'wasm,ts,three').split(',').filter(Boolean);
const GAME_URL = process.env.GAME_URL ?? 'http://127.0.0.1:5377';
const GAME_DIST = process.env.GAME_DIST ?? 'dist-e2e-perf';
const TRACE = process.env.TRACE === '1';
const PROFILE = process.env.PROFILE === '1';
/**
 * ADB_DEVICE (e.g. 192.168.50.125:5555): the device's own Slack (Intune) sign-in comes to the front now and then
 * and stops Chrome's frames, so Chrome is brought back before every phase, and each phase records whether it was
 * still in front afterwards (`foreground`): a phase that lost it measured nothing.
 */
const ADB_DEVICE = process.env.ADB_DEVICE ?? '';
const adb = (...args) => execFileSync('adb', ['-s', ADB_DEVICE, ...args], { encoding: 'utf8', timeout: 20_000 });
const chromeInFront = () => (ADB_DEVICE ? /com\.android\.chrome/.test(adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity=.*/)?.[0] ?? '') : null);
const front = async (page) => {
    if (!ADB_DEVICE || chromeInFront()) return;
    adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
    await page.waitForTimeout(2000);
    await page.bringToFront().catch(() => {});
};
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();
const result = { rows: [] };
const save = () => writeFileSync(OUT, JSON.stringify(result, null, 1));
try {
    await page.goto('about:blank');
    result.renderer = await webglRenderer(page);
    result.userAgent = await page.evaluate(() => navigator.userAgent);
    result.webgpu = await page.evaluate(async () => !!(navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null))));
    console.log(result.renderer, result.webgpu);
    for (const impl of SPIKES) {
        const t0 = Date.now();
        await page.goto(`http://127.0.0.1:5378/?impl=${impl}`);
        await page.waitForFunction(() => window.__spike?.state().firstFrameMs > 0, null, { timeout: 60_000 });
        const row = { target: impl, firstFrameMs: Date.now() - t0 };
        for (const [name, phase] of [['idle', 0], ['cascade', 2]]) {
            await page.evaluate((p) => { window.__spike.setPhase(p); window.__spike.resetWork(); }, phase);
            row[name] = { ...(await sampleFrames(page, MS)), work: await page.evaluate(() => window.__spike.work()) };
        }
        row.state = await page.evaluate(() => window.__spike.state());
        console.log(JSON.stringify(row)); result.rows.push(row); save();
    }
    await page.goto('about:blank');
    await page.evaluate((save) => {
        localStorage.clear();
    }, null).catch(() => {});
    await page.addInitScript(() => {
        if (sessionStorage.getItem('perf.seeded')) return;
        localStorage.setItem('memory-dungeon-save-data', JSON.stringify({ schemaVersion: 10, bestScore: 0, achievements: {},
            settings: { masterVolume: 0, musicVolume: 0, sfxVolume: 0, displayMode: 'windowed', uiScale: 1, reduceMotion: false },
            onboardingDismissed: true, lastRunSummary: null, powersFtueSeen: true }));
        localStorage.setItem('memory-dungeon.flashing-notice-seen', 'yes');
        sessionStorage.setItem('perf.seeded', '1');
    });
    if (TRACE) { await installShaderTrace(page); await installUploadTrace(page); }
    const cdp = PROFILE ? await context.newCDPSession(page) : null;
    if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); }
    // A CPU profile around one step, kept beside OUT, with its buckets in the row.
    const profiled = async (row, name, step) => {
        await front(page);
        if (cdp) await cdp.send('Profiler.start');
        if (TRACE) await setShaderPhase(page, `L${row.level}:${name}`);
        // A phase waits on Chrome's frames, which stop while the sign-in is in front: watch, bring Chrome back, and
        // mark the phase as interrupted (its numbers include the time Chrome was behind).
        const watch = ADB_DEVICE ? setInterval(() => {
            try {
                if (chromeInFront()) return;
                row.interrupted = { ...row.interrupted, [name]: true };
                // In page time, to line up with the long frames' `at`.
                (row.stolenAt ??= []).push(Math.round(Date.now() - pageOrigin));
                adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
            } catch { /* the next look tries again */ }
        }, 2000) : null;
        const value = await step().finally(() => watch && clearInterval(watch));
        if (cdp) {
            const { profile } = await cdp.send('Profiler.stop');
            writeFileSync(`${OUT.replace(/\.json$/, '')}-L${row.level}-${name}.cpuprofile`, JSON.stringify(profile));
            row.profiles = { ...row.profiles, [name]: bucketProfile(profile) };
        }
        if (ADB_DEVICE) row.foreground = { ...row.foreground, [name]: chromeInFront() };
        return value;
    };
    const t0 = Date.now();
    await page.goto(`${GAME_URL}/`, { timeout: 180_000 });
    await page.waitForFunction(() => !!window.__memoryDungeonPerf, null, { timeout: 180_000 });
    result.gameSeamMs = Date.now() - t0;
    const pageOrigin = await page.evaluate(() => performance.timeOrigin);
    // WAIT_BOOT=1: measure the boards after the boot's preload (the menu's Play enabled), as measure.mjs does;
    // without it the first board is measured while the boot is still preparing the run (the day's music, the art).
    if (process.env.WAIT_BOOT === '1') {
        const play = page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i });
        const intro = page.getByRole('dialog', { name: /startup relic intro/i });
        for (let i = 0; i < 1800; i += 1) {
            if (await intro.isVisible().catch(() => false)) await intro.press('Escape').catch(() => {});
            if (await play.isEnabled({ timeout: 50 }).catch(() => false)) break;
            await page.waitForTimeout(100);
        }
        result.bootMs = Date.now() - t0;
    }
    for (const level of (process.env.LEVELS ?? '16,103').split(',').map(Number)) {
        const row = { target: 'game', level };
        row.mountAt = await page.evaluate(() => Math.round(performance.now()));
        Object.assign(row, await profiled(row, 'mount', async () => {
            const built = await page.evaluate((l) => window.__memoryDungeonPerf.loadLevel(l), level);
            row.mountFrames = await sampleFrames(page, 6000);
            return built;
        }));
        row.quality = await page.evaluate(() => window.__memoryDungeonPerf.store.getState().settings.graphicsQuality);
        row.idle = await profiled(row, 'idle', () => sampleFrames(page, MS));
        await page.evaluate(() => {
            const perf = window.__memoryDungeonPerf; const stats = { turns: 0 };
            window.__perfDriver = { stats, timer: setInterval(() => {
                const { run, pressTile } = perf.store.getState();
                if (!run?.board || run.status !== 'playing' || run.board.flippedTileIds.length > 0) return;
                const hidden = run.board.tiles.filter((t) => t.state === 'hidden');
                const a = hidden[(stats.turns * 7919) % hidden.length]; const b = a && hidden.find((t) => t.pairKey === a.pairKey && t.id !== a.id);
                if (!b) return; pressTile(a.id); pressTile(b.id); stats.turns += 1;
            }, 40) };
        });
        row.cascade = await profiled(row, 'cascade', () => sampleFrames(page, MS));
        row.turns = await page.evaluate(() => { clearInterval(window.__perfDriver.timer); return window.__perfDriver.stats.turns; });
        row.looks = await page.evaluate(() => window.__memoryDungeonPerf.distantCardLooks?.() ?? null);
        if (TRACE) {
            await setShaderPhase(page, `L${level}:after`);
            row.shaders = await takeShaderTrace(page, GAME_DIST, `L${level}`);
            row.uploads = await takeUploadTrace(page, GAME_DIST, `L${level}`);
        }
        console.log(JSON.stringify(row)); result.rows.push(row); save();
    }
} finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
}
