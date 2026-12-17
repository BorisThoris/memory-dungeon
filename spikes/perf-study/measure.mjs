/*
 * The performance study's harness (docs/product/PERFORMANCE_STACK_STUDY_2026-12-16.md).
 *
 * Today's production build (made with VITE_PERF_SEAM=1, served by `vite preview`) and the wasm-board
 * spike's three variants, in the same headless Chromium on the RTX 3090, interleaved run by run.
 *
 *   GAME_URL=http://127.0.0.1:5377 SPIKE_URL=http://127.0.0.1:5378 RUNS=2 OUT=results.json \
 *     gpuq node spikes/perf-study/measure.mjs
 *
 * Frame time is the rAF interval with the frame-rate limit off, so it is what a frame costs, not the
 * 60 Hz vsync interval. Every sample records the load average it ran under.
 */
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { bucketProfile } from './profileBuckets.mjs';
import { launchGpuChromium, sampleFrames, webglRenderer } from './gpuBrowser.mjs';
import { installShaderTrace, setShaderPhase, takeShaderTrace } from './shaderTrace.mjs';
import { installMemTrace, takeMemTrace } from './memTrace.mjs';
import { installUploadTrace, setUploadPhase, takeUploadTrace } from './uploadTrace.mjs';

const GAME_URL = process.env.GAME_URL ?? 'http://127.0.0.1:5377';
const SPIKE_URL = process.env.SPIKE_URL ?? 'http://127.0.0.1:5378';
const RUNS = Number(process.env.RUNS ?? 2);
const PHASE_MS = Number(process.env.PHASE_MS ?? 5000);
const OUT = process.env.OUT ?? 'perf-results.json';
const GAME_DIST = process.env.GAME_DIST ?? 'dist-e2e-perf';
/** Which programs each phase links and first reads (shaderTrace.mjs); SHADER_TRACE=0 turns it off. */
const SHADER_TRACE = process.env.SHADER_TRACE !== '0';
/** Texture and 2D canvas bytes, and process RSS, after the idle phase and after the cascade (memTrace.mjs); MEM_TRACE=0 turns it off. */
const MEM_TRACE = process.env.MEM_TRACE !== '0';
/** Every texture upload per phase, its blocking time and whose texture it was (uploadTrace.mjs); UPLOAD_TRACE=1 turns it on. */
const UPLOAD_TRACE = process.env.UPLOAD_TRACE === '1';
const TARGETS = (process.env.TARGETS ?? 'game,wasm,ts,three').split(',');
/** Floors whose boards hold about 16, 64, 256, 1024 and 4096 pairs (pair-curve.ts, seed 4242). */
const LEVELS = (process.env.LEVELS ?? '16,103,163,222,282').split(',').map(Number);
const PROFILE_LEVELS = (process.env.PROFILE_LEVELS ?? '16,222').split(',').map(Number);
const VIEWPORT = { width: 1280, height: 800 }; // the Steam Deck's panel, the e2e startup budget's size

const load = () => +loadavg()[0].toFixed(1);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const SAVE = JSON.stringify({
    schemaVersion: 10, bestScore: 0, achievements: {},
    settings: { masterVolume: 0, musicVolume: 0, sfxVolume: 0, displayMode: 'windowed', uiScale: 1, reduceMotion: false, graphicsQuality: 'high' },
    onboardingDismissed: true, lastRunSummary: null, powersFtueSeen: true,
    // The classic back, picked: a deep floor unlocks an earned back, which an unpicked slot puts on mid-run, and the
    // switch re-uploads the back's art in a flip (2026-12-17). A floor's own costs are measured without that event.
    equippedCosmetics: { card_back: 'card_back_classic' }
});

const seedStorage = (page) => page.addInitScript((save) => {
    if (sessionStorage.getItem('perf.seeded')) return;
    localStorage.clear();
    localStorage.setItem('memory-dungeon-save-data', save);
    localStorage.setItem('memory-dungeon.flashing-notice-seen', 'yes');
    sessionStorage.setItem('perf.seeded', '1');
}, SAVE);

const playButton = (page) => page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i });

/** Cold load: a fresh context, so nothing is cached; navigation start to a Play button that can be pressed. */
const coldLoad = async (browser) => {
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    await seedStorage(page);
    const t0 = Date.now();
    await page.goto(GAME_URL, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    const domMs = Date.now() - t0;
    const intro = page.getByRole('dialog', { name: /startup relic intro/i });
    let menuMs = null;
    for (let i = 0; i < 600 && menuMs == null; i += 1) {
        if (await intro.isVisible().catch(() => false)) await intro.press('Escape').catch(() => {});
        if (await playButton(page).isEnabled({ timeout: 50 }).catch(() => false)) menuMs = Date.now() - t0;
        else await page.waitForTimeout(100);
    }
    const nav = await page.evaluate(() => {
        const paint = Object.fromEntries(performance.getEntriesByType('paint').map((e) => [e.name, Math.round(e.startTime)]));
        const res = performance.getEntriesByType('resource');
        const sum = (f) => res.filter(f).reduce((a, r) => a + (r.decodedBodySize || 0), 0);
        return { ...paint, jsDecodedKB: Math.round(sum((r) => /\.m?js(\?|$)/.test(r.name)) / 1024),
            wasmKB: Math.round(sum((r) => /\.wasm/.test(r.name)) / 1024), allDecodedKB: Math.round(sum(() => true) / 1024), requests: res.length };
    });
    await context.close();
    return { domMs, menuMs, ...nav, load: load() };
};

/** In-page turn driver: misses (flips) or matches (cascades, the chain, Fever) through the store's own pressTile. */
const startDriver = (page, mode) => page.evaluate((mode) => {
    const perf = window.__memoryDungeonPerf;
    const w = window;
    w.__perfDriver && clearInterval(w.__perfDriver.timer);
    const stats = { turns: 0, accepted: 0, maxTier: 'none', tiers: {} };
    const rank = { none: 0, clean: 1, sharp: 2, fever: 3 };
    const timer = setInterval(() => {
        const { run, pressTile } = perf.store.getState();
        if (!run?.board) return;
        const tier = perf.chainTier();
        stats.tiers[tier] = (stats.tiers[tier] ?? 0) + 1;
        if ((rank[tier] ?? 0) > (rank[stats.maxTier] ?? 0)) stats.maxTier = tier;
        if (run.status !== 'playing' || run.board.flippedTileIds.length > 0) return;
        const hidden = run.board.tiles.filter((t) => t.state === 'hidden');
        if (hidden.length < 4) return;
        stats.accepted = run.stats?.matchesFound ?? stats.accepted;
        const a = mode === 'ordered' ? hidden[0] : hidden[(stats.turns * 7919) % hidden.length];
        const b = mode !== 'miss'
            ? hidden.find((t) => t.pairKey === a.pairKey && t.id !== a.id)
            : hidden.find((t, i) => i > (stats.turns * 104729) % hidden.length && t.pairKey !== a.pairKey) ?? hidden.find((t) => t.pairKey !== a.pairKey);
        if (!b) return;
        pressTile(a.id); pressTile(b.id);
        stats.turns += 1;
    }, 40);
    w.__perfDriver = { timer, stats };
}, mode);
const stopDriver = (page) => page.evaluate(() => { clearInterval(window.__perfDriver?.timer); return window.__perfDriver?.stats; });

const heap = async (cdp) => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    return { jsHeapMB: +(m.JSHeapUsedSize / 2 ** 20).toFixed(1), domNodes: m.Nodes, listeners: m.JSEventListeners };
};

const measureGame = async (browser, runIndex) => {
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await seedStorage(page);
    if (SHADER_TRACE) await installShaderTrace(page);
    if (MEM_TRACE) await installMemTrace(page);
    if (UPLOAD_TRACE) await installUploadTrace(page);
    const browserCdp = MEM_TRACE ? await browser.newBrowserCDPSession().catch(() => null) : null;
    // A build without shader error checks (shaderErrorChecks.ts) turns them back on with this key, to measure both.
    if (process.env.CHECK_SHADER_ERRORS === '1') await page.addInitScript(() => localStorage.setItem('memory-dungeon.perf.check-shader-errors', '1'));
    await page.goto(GAME_URL, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await page.waitForFunction(() => !!window.__memoryDungeonPerf, null, { timeout: 180_000 });
    // Let the boot finish (the menu's Play enabled) so the first board is not measured during the boot's preload.
    const intro = page.getByRole('dialog', { name: /startup relic intro/i });
    for (let i = 0; i < 1200; i += 1) {
        if (await intro.isVisible().catch(() => false)) await intro.press('Escape').catch(() => {});
        if (await playButton(page).isEnabled({ timeout: 50 }).catch(() => false)) break;
        await page.waitForTimeout(100);
    }
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const rows = [];
    for (const level of LEVELS) {
        const row = { target: 'game', run: runIndex, level };
        const tag = `L${level}-${rows.filter((r) => r.level === level).length + 1}`;
        const phase = async (name) => {
            if (SHADER_TRACE) await setShaderPhase(page, `${tag}:${name}`);
            if (UPLOAD_TRACE) await setUploadPhase(page, `${tag}:${name}`);
        };
        try {
            await phase('mount');
            const built = level === 0
                ? await page.evaluate(() => window.__memoryDungeonPerf.loadCascadeClump())
                : await page.evaluate((l) => window.__memoryDungeonPerf.loadLevel(l), level);
            Object.assign(row, built);
            await page.getByTestId('game-hud').waitFor({ state: 'visible', timeout: 180_000 });
            await page.locator('[data-testid="tile-board-stage"] canvas').first().waitFor({ state: 'visible', timeout: 180_000 });
            await page.waitForTimeout(4000); // the deal and the entrance settle
            row.quality = await page.evaluate(() => window.__memoryDungeonPerf.store.getState().settings.graphicsQuality);
            const profileIdle = runIndex === 1 && process.env.PROFILE_IDLE === '1' && PROFILE_LEVELS.includes(level);
            if (profileIdle) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
            await phase('idle');
            row.idle = { ...(await sampleFrames(page, PHASE_MS)), load: load() };
            if (MEM_TRACE) row.mem = { idle: await takeMemTrace(page, cdp, browserCdp) };
            if (profileIdle) {
                const { profile: p } = await cdp.send('Profiler.stop');
                row.idleProfile = bucketProfile(p);
                writeFileSync(`${OUT.replace(/\.json$/, '')}-game-L${level}-${rows.filter((r) => r.level === level).length + 1}-idle.cpuprofile`, JSON.stringify(p));
            }
            const profileFlips = runIndex === 1 && process.env.PROFILE_FLIPS === '1' && PROFILE_LEVELS.includes(level) && level !== 0;
            if (profileFlips) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
            await phase('flips');
            if (level !== 0) await startDriver(page, 'miss');
            row.flips = level === 0 ? null : { ...(await sampleFrames(page, PHASE_MS)), load: load(), driver: await stopDriver(page) };
            if (profileFlips) {
                const { profile: p } = await cdp.send('Profiler.stop');
                row.flipsProfile = bucketProfile(p);
                writeFileSync(`${OUT.replace(/\.json$/, '')}-game-${tag}-flips.cpuprofile`, JSON.stringify(p));
            }
            await phase('between');
            await page.waitForTimeout(1500);
            const profile = runIndex === 1 && PROFILE_LEVELS.includes(level);
            if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
            await phase('cascade');
            await startDriver(page, level === 0 ? 'ordered' : 'match');
            row.cascade = { ...(await sampleFrames(page, PHASE_MS)), load: load(), driver: await stopDriver(page) };
            if (profile) {
                const { profile: p } = await cdp.send('Profiler.stop');
                row.cascadeProfile = bucketProfile(p);
                writeFileSync(`${OUT.replace(/\.json$/, '')}-game-${tag}.cpuprofile`, JSON.stringify(p));
            }
            await phase('after');
            if (SHADER_TRACE) row.shaders = await takeShaderTrace(page, GAME_DIST, tag);
            if (UPLOAD_TRACE) row.uploads = await takeUploadTrace(page, GAME_DIST, tag);
            row.memory = await heap(cdp);
            if (MEM_TRACE) row.mem = { ...row.mem, after: await takeMemTrace(page, cdp, browserCdp) };
            row.remaining = await page.evaluate(() => window.__memoryDungeonPerf.store.getState().run?.board?.tiles.filter((t) => t.state === 'hidden').length);
            await page.screenshot({ path: `${OUT.replace(/\.json$/, '')}-game-L${level}-r${runIndex}.png` });
        } catch (error) {
            row.error = String(error).slice(0, 300);
        }
        log(JSON.stringify({ ...row, cascadeProfile: row.cascadeProfile ? '(recorded)' : undefined, idleProfile: row.idleProfile ? '(recorded)' : undefined }));
        rows.push(row);
    }
    if (errors.length) rows.push({ target: 'game', run: runIndex, pageErrors: errors.slice(0, 5) });
    await context.close();
    return rows;
};

const measureSpike = async (browser, impl, runIndex) => {
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    const t0 = Date.now();
    await page.goto(`${SPIKE_URL}/?impl=${impl}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__spike?.state().firstFrameMs > 0, null, { timeout: 60_000 });
    const firstFrameMs = Date.now() - t0;
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const row = { target: impl, run: runIndex, pairs: 1024, firstFrameMs, firstFrameInPageMs: await page.evaluate(() => window.__spike.state().firstFrameMs) };
    for (const [name, phase] of [['idle', 0], ['flips', 1], ['cascade', 2]]) {
        await page.evaluate((p) => { window.__spike.setPhase(p); window.__spike.resetWork(); }, phase);
        const profile = runIndex === 1 && name === 'cascade';
        if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
        row[name] = { ...(await sampleFrames(page, PHASE_MS)), load: load(), work: await page.evaluate(() => window.__spike.work()) };
        if (profile) {
            const { profile: p } = await cdp.send('Profiler.stop');
            row.cascadeProfile = bucketProfile(p);
            writeFileSync(`${OUT.replace(/\.json$/, '')}-spike-${impl}.cpuprofile`, JSON.stringify(p));
        }
    }
    row.state = await page.evaluate(() => window.__spike.state());
    row.memory = await heap(cdp);
    await page.screenshot({ path: `${OUT.replace(/\.json$/, '')}-spike-${impl}-r${runIndex}.png` });
    log(JSON.stringify({ ...row, cascadeProfile: row.cascadeProfile ? '(recorded)' : undefined }));
    await context.close();
    return row;
};

const browser = await launchGpuChromium();
const probe = await browser.newPage();
const renderer = await webglRenderer(probe);
await probe.close();
log('renderer', renderer);
if (!/RTX 3090/.test(renderer)) { console.error('Not on the RTX 3090; refusing to measure.'); process.exit(2); }
const results = { renderer, startedAt: new Date().toISOString(), phaseMs: PHASE_MS, levels: LEVELS, cold: [], rows: [] };
for (let run = 1; run <= RUNS; run += 1) {
    // Interleaved: the order rotates every run so no target always runs on the quietest or busiest minute.
    const order = TARGETS.map((_, i) => TARGETS[(i + run - 1) % TARGETS.length]);
    for (const target of order) {
        if (target === 'game') {
            if (process.env.COLD !== '0') { const c = { run, ...(await coldLoad(browser)) }; log('cold', JSON.stringify(c)); results.cold.push(c); }
            results.rows.push(...(await measureGame(browser, run)));
        } else {
            results.rows.push(await measureSpike(browser, target, run));
        }
        writeFileSync(OUT, JSON.stringify(results, null, 1));
    }
}
await browser.close();
log('done', OUT);
