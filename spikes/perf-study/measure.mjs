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
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';
import { launchGpuChromium, sampleFrames, webglRenderer } from './gpuBrowser.mjs';

const GAME_URL = process.env.GAME_URL ?? 'http://127.0.0.1:5377';
const SPIKE_URL = process.env.SPIKE_URL ?? 'http://127.0.0.1:5378';
const GAME_DIST = process.env.GAME_DIST ?? 'dist-e2e-perf';
const RUNS = Number(process.env.RUNS ?? 2);
const PHASE_MS = Number(process.env.PHASE_MS ?? 5000);
const OUT = process.env.OUT ?? 'perf-results.json';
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
    onboardingDismissed: true, lastRunSummary: null, powersFtueSeen: true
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

const mapCache = new Map();
const consumerFor = (url) => {
    if (mapCache.has(url)) return mapCache.get(url);
    let consumer = null;
    const m = /\/(assets\/[^?#]+\.js)/.exec(url);
    if (m) {
        const file = join(GAME_DIST, `${m[1]}.map`);
        if (existsSync(file)) consumer = new SourceMapConsumer(JSON.parse(readFileSync(file, 'utf8')));
    }
    mapCache.set(url, consumer);
    return consumer;
};

/** Self time of a CPU profile, bucketed by the original source file each frame maps back to. */
const bucketProfile = (profile) => {
    const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
    const self = new Map();
    profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));
    const buckets = {}, files = {};
    let total = 0;
    for (const [id, us] of self) {
        const { callFrame } = nodes.get(id);
        let source = callFrame.functionName && !callFrame.url ? `(${callFrame.functionName.replace(/[()]/g, '')})` : callFrame.url || '(native)';
        const consumer = callFrame.url ? consumerFor(callFrame.url) : null;
        if (consumer) {
            const pos = consumer.originalPositionFor({ line: callFrame.lineNumber + 1, column: callFrame.columnNumber });
            if (pos.source) source = pos.source.replace(/^.*?(node_modules\/|src\/)/, '$1');
        }
        const bucket =
            /^\((idle|program|garbage collector)\)$/.test(source) ? source :
            /node_modules\/(react-dom|react|scheduler)\//.test(source) ? 'react' :
            /node_modules\/@react-three\//.test(source) ? 'r3f' :
            /node_modules\/three\//.test(source) ? 'three' :
            /node_modules\/zustand\//.test(source) ? 'zustand' :
            /^src\/shared\//.test(source) ? 'rules (src/shared)' :
            /^src\/mechanics\//.test(source) ? 'rules (src/mechanics)' :
            /^src\/renderer\/store\//.test(source) ? 'store (src/renderer/store)' :
            /^src\/renderer\/components\/(TileBoard|tileBoard|DistantCards|distantCard|card|tile|board)/.test(source) ? 'board renderer code' :
            /^src\/renderer\/components\/(GameplayScene|SceneCanvas|scene|realm|elementScene|ElementScene|gold|roomSpill|cathedral)/.test(source) ? 'scene painting code' :
            /^src\/renderer\//.test(source) ? 'other renderer code' :
            /node_modules\//.test(source) ? 'other libraries' : source.startsWith('(') ? source : 'unmapped/native';
        buckets[bucket] = (buckets[bucket] ?? 0) + us;
        if (bucket !== '(idle)') files[source] = (files[source] ?? 0) + us;
        total += us;
    }
    const busy = total - (buckets['(idle)'] ?? 0);
    const pct = (us) => +(100 * us / busy).toFixed(1);
    return {
        wallMs: Math.round(total / 1000), busyMs: Math.round(busy / 1000), mainThreadBusyPct: +(100 * busy / total).toFixed(1),
        bucketsPctOfBusy: Object.fromEntries(Object.entries(buckets).filter(([k]) => k !== '(idle)').sort((a, b) => b[1] - a[1]).map(([k, us]) => [k, pct(us)])),
        topFiles: Object.entries(files).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([f, us]) => `${pct(us)}% ${f}`)
    };
};

/** In-page turn driver: misses (flips) or matches (cascades, the chain, Fever) through the store's own pressTile. */
const startDriver = (page, mode) => page.evaluate((mode) => {
    const perf = window.__memoryDungeonPerf;
    const w = window;
    w.__perfDriver && clearInterval(w.__perfDriver.timer);
    const stats = { turns: 0, maxTier: 'none', tiers: {} };
    const rank = { none: 0, clean: 1, sharp: 2, fever: 3 };
    const timer = setInterval(() => {
        const { run, pressTile } = perf.store.getState();
        if (!run?.board || run.status !== 'playing') return;
        const tier = perf.chainTier();
        stats.tiers[tier] = (stats.tiers[tier] ?? 0) + 1;
        if ((rank[tier] ?? 0) > (rank[stats.maxTier] ?? 0)) stats.maxTier = tier;
        if (run.board.flippedTileIds.length > 0) return;
        const hidden = run.board.tiles.filter((t) => t.state === 'hidden');
        if (hidden.length < 4) return;
        const a = hidden[(stats.turns * 7919) % hidden.length];
        const b = mode === 'match'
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
    await page.goto(GAME_URL, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await page.waitForFunction(() => !!window.__memoryDungeonPerf, null, { timeout: 180_000 });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const rows = [];
    for (const level of LEVELS) {
        const row = { target: 'game', run: runIndex, level };
        try {
            const built = await page.evaluate((l) => window.__memoryDungeonPerf.loadLevel(l), level);
            Object.assign(row, built);
            await page.getByTestId('game-hud').waitFor({ state: 'visible', timeout: 180_000 });
            await page.locator('[data-testid="tile-board-stage"] canvas').first().waitFor({ state: 'visible', timeout: 180_000 });
            await page.waitForTimeout(4000); // the deal and the entrance settle
            row.quality = await page.evaluate(() => window.__memoryDungeonPerf.store.getState().settings.graphicsQuality);
            row.idle = { ...(await sampleFrames(page, PHASE_MS)), load: load() };
            await startDriver(page, 'miss');
            row.flips = { ...(await sampleFrames(page, PHASE_MS)), load: load(), driver: await stopDriver(page) };
            await page.waitForTimeout(1500);
            const profile = runIndex === 1 && PROFILE_LEVELS.includes(level);
            if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
            await startDriver(page, 'match');
            row.cascade = { ...(await sampleFrames(page, PHASE_MS)), load: load(), driver: await stopDriver(page) };
            if (profile) {
                const { profile: p } = await cdp.send('Profiler.stop');
                row.cascadeProfile = bucketProfile(p);
                writeFileSync(`${OUT.replace(/\.json$/, '')}-game-L${level}.cpuprofile`, JSON.stringify(p));
            }
            row.memory = await heap(cdp);
            row.remaining = await page.evaluate(() => window.__memoryDungeonPerf.store.getState().run?.board?.tiles.filter((t) => t.state === 'hidden').length);
            await page.screenshot({ path: `${OUT.replace(/\.json$/, '')}-game-L${level}-r${runIndex}.png` });
        } catch (error) {
            row.error = String(error).slice(0, 300);
        }
        log(JSON.stringify({ ...row, cascadeProfile: row.cascadeProfile ? '(recorded)' : undefined }));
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
