// Deterministic landscape game capture for the Steam trailer (1920x1080, device scale 1).
//
// The reel's capture (`scripts/reel-pipeline/capture/capture.mjs`) made portable: Chromium's BeginFrame
// control plus virtual time, so the game advances exactly 1/fps per frame and every frame is rendered and
// saved, whatever the wall clock does. Headless WebGL on a loaded VM runs at a few frames a second; that
// does not matter here, because time is virtual. On the GPU by default (run it under `gpuq` with
// GALLIUM_DRIVER=d3d12); `--gpu 0` falls back to SwiftShader.
//
//   node scripts/trailer-pipeline/capture.mjs --scenario <name> --out <dir> [--base http://127.0.0.1:5391/]
//        [--query pace=fast] [--fps 60] [--quality 92] [--epoch ms] [--seed n] [--gpu 1] [--save populated]
//
// Scenarios live in ./scenarios/<name>.mjs and export `run(api)`. Beyond the reel's api
// (frames, skip, until, mark, state) this one reads the store (`api.run()`), presses cards through the
// store (`api.press(id)`), clicks DOM controls without waiting on animation frames (`api.click(selector)`),
// and plays turns as a careful player (`api.playTurn()`).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
}, []));
const FPS = Number(args.fps ?? 60);
const QUALITY = Number(args.quality ?? 92);
const OUT = args.out;
const BASE = args.base ?? 'http://127.0.0.1:5391/';
const W = 1920;
const H = 1080;
const GPU = String(args.gpu ?? '1') !== '0';
if (!args.scenario || !OUT) throw new Error('need --scenario and --out');
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });

const here = path.dirname(fileURLToPath(import.meta.url));
// Volumes at zero: the trailer's sound is built from files, never captured. Reduce Motion off (full effects,
// no banner); the proximity hints and focus assist off, as a player who has not asked for them sees the board.
const save = JSON.parse(fs.readFileSync(path.join(here, 'saves', `${args.save ?? 'fresh'}.json`), 'utf8'));
const SAVE = JSON.stringify(save);
// What a trailer must never show: the test-pace TEST tag and the playtest tag on the run bar (the run itself is
// a normal run from the player's side; the pace only decides which floor comes next), the dev-only debug
// overlays, the toast stack, and the preview affordances the reel hid.
const HIDE = [
    '[data-testid="hud-test-pace"], [data-testid="hud-playtest"] { display: none !important; }',
    '.crn-host, [data-preview-action], [data-testid="gambit-opportunity-hint"] { display: none !important; }',
    '[data-testid="vite-error-overlay"], vite-error-overlay { display: none !important; }'
].join('\n');

const gpuArgs = GPU
    ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu']
    : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({
    headless: true,
    args: ['--enable-begin-frame-control', '--run-all-compositor-stages-before-draw', '--disable-new-content-rendering-timeout',
        '--disable-threaded-animation', '--disable-threaded-scrolling', '--disable-checker-imaging', '--no-sandbox',
        '--autoplay-policy=no-user-gesture-required', '--force-device-scale-factor=1', ...gpuArgs]
});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
const page = await ctx.newPage();
page.on('crash', () => { console.error('PAGE CRASHED'); process.exit(2); });
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e)));
// The title screen's world record panel would show a real player's name.
await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/**', (route) =>
    route.fulfill({ json: { record: { name: 'Seeker', score: 0, at: '2026-12-01T00:00:00Z' } } }));
await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ['memory-dungeon-save-data', SAVE]);
// Math.random seeded, as in the reel: the run is seeded by the game, the page's other randomness by this.
await page.addInitScript((seed) => {
    let s = seed >>> 0;
    Math.random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}, Number(args.seed ?? 20261218));
await page.addInitScript((css) => {
    const add = () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
}, HIDE);
const url = new URL(BASE);
if (args.query) for (const [k, v] of new URLSearchParams(String(args.query))) url.searchParams.set(k, v);
await page.goto(url.href, { timeout: 300_000 });

const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? String(gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
});
console.log(`renderer: ${renderer}`);
if (GPU && !/3090|NVIDIA|D3D12/i.test(renderer)) console.warn('WARNING: GPU asked for but the renderer is not the RTX 3090');

const cdp = await ctx.newCDPSession(page);
await cdp.send('HeadlessExperimental.enable');
// One clock base for the BeginFrame timestamps and the virtual clock (see the reel's capture for why).
const base = Number(args.epoch ?? 1_700_000_000_000);
await cdp.send('Emulation.setVirtualTimePolicy', { policy: 'pause', initialVirtualTime: base / 1000 });
const dt = 1000 / FPS;
let ticks = base;
let frame = 0;
let gameMs = 0;
const marks = [];
const t0 = Date.now();

const advance = () => new Promise((resolve, reject) => {
    const onExpired = () => { cdp.off('Emulation.virtualTimeBudgetExpired', onExpired); resolve(); };
    cdp.on('Emulation.virtualTimeBudgetExpired', onExpired);
    cdp.send('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: dt }).catch(reject);
});
const step = async (record) => {
    await advance();
    ticks += dt;
    gameMs += dt;
    const r = await cdp.send('HeadlessExperimental.beginFrame', {
        frameTimeTicks: ticks, interval: dt, noDisplayUpdates: !record, screenshot: record ? { format: 'jpeg', quality: QUALITY } : undefined
    });
    if (record) {
        if (!r.screenshotData) throw new Error(`no pixels for frame ${frame}`);
        fs.writeFileSync(path.join(OUT, 'frames', `f${String(frame).padStart(5, '0')}.jpg`), Buffer.from(r.screenshotData, 'base64'));
        frame++;
        if (frame % 120 === 0) console.log(`frame ${frame}  (${((Date.now() - t0) / 1000).toFixed(0)} s wall)`);
    }
};
// A still for scouting: one rendered frame saved under a name, outside the take's numbering.
const still = async (name) => {
    await advance();
    ticks += dt;
    gameMs += dt;
    const r = await cdp.send('HeadlessExperimental.beginFrame', { frameTimeTicks: ticks, interval: dt, screenshot: { format: 'jpeg', quality: 85 } });
    if (r.screenshotData) fs.writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(r.screenshotData, 'base64'));
};

const store = "(await import('/src/renderer/store/useAppStore.ts')).useAppStore";
const api = {
    page, fps: FPS, args, still,
    get frame() { return frame; },
    frames: async (n) => { for (let i = 0; i < n; i++) await step(true); return frame; },
    skip: async (seconds) => { for (let i = 0; i < Math.round(seconds * FPS); i++) await step(false); },
    hold: async (seconds, record) => (record ? api.frames(Math.round(seconds * FPS)) : api.skip(seconds)),
    until: async (pred, maxSeconds, record) => {
        for (let i = 0; i < Math.round(maxSeconds * FPS); i++) {
            if (await pred(await api.run())) return true;
            await step(record);
        }
        return false;
    },
    mark: (label, extra = {}) => {
        marks.push({ label, frame, t: frame / FPS, gameMs: Math.round(gameMs), ...extra });
        console.log(`  mark ${label} @ frame ${frame}`);
        // Written as it goes, so a long take can be cut while it is still running (and survives a crash).
        fs.writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify(marks, null, 2));
    },
    /** The run as the store holds it, cut to what a scenario steers by. */
    run: () => page.evaluate(new Function(`return (async () => {
        const s = ${store}.getState();
        const run = s.run; const b = run?.board;
        const tiles = b?.tiles ?? [];
        const flippedIds = b?.flippedTileIds ?? [];
        return {
            view: s.view, status: run?.status ?? null, level: b?.level ?? 0,
            floorTag: b?.floorTag ?? null, archetype: b?.floorArchetypeId ?? null,
            realm: run?.realmId ?? null, severity: run?.realmSeverity ?? null,
            pairs: b?.pairCount ?? 0, streak: run?.stats?.currentStreak ?? 0,
            score: run?.stats?.totalScore ?? 0, mutators: run?.activeMutators ?? [],
            tier: document.querySelector('[data-testid=run-shell]')?.getAttribute('data-chain-tier') ?? null,
            clearBeat: !!document.querySelector('[data-testid=floor-clear-beat]'),
            boardUp: !!document.querySelector('[data-testid=tile-board-frame]'),
            flipped: tiles.filter((t) => flippedIds.includes(t.id)).map((t) => ({ id: t.id, k: t.pairKey })),
            hidden: tiles.filter((t) => t.state === 'hidden' && !t.pairKey.startsWith('__') && !((t.frost ?? 0) > 0) && t.vined !== true)
                .map((t) => ({ id: t.id, k: t.pairKey, q: t.seq })),
            blocked: run?.stickyBlockIndex != null ? tiles[run.stickyBlockIndex]?.id ?? null : null
        };
    })()`)),
    press: (id) => page.evaluate(new Function('id', `return (async () => { ${store}.getState().pressTile(id); })()`), id),
    /** Runs a function of the store in the page: `api.storeDo('(s) => s.getState().x()')`. */
    storeDo: (fnSrc, arg) => page.evaluate(new Function('arg', `return (async () => { const fn = ${fnSrc}; return fn(${store}, arg); })()`), arg),
    exists: (selector) => page.evaluate((sel) => !!document.querySelector(sel), selector),
    click: (selector) => page.evaluate((sel) => { const el = document.querySelector(sel); if (el) el.click(); return !!el; }, selector),
    clickText: (re, scope = 'button') => page.evaluate(([src, flags, sc]) => {
        const rx = new RegExp(src, flags);
        const el = [...document.querySelectorAll(sc)].find((e) => rx.test(e.textContent ?? '') && e.offsetParent !== null);
        if (el) el.click();
        return !!el;
    }, [re.source, re.flags, scope]),
    /**
     * One turn of a player who remembers: the first face-down card, then its partner (sequences in order).
     * `wrong` turns a different card instead (a miss on purpose). Returns false when no turn could be played.
     */
    playTurn: async ({ wrong = false, pick = 0, settle = 0.35, gap = 0.3, record = false } = {}) => {
        const s = await api.run();
        if (s.status !== 'playing' || s.flipped.length > 0) return false;
        const openers = s.hidden.filter((t) => t.id !== s.blocked);
        // Only cards whose partner is still face down open a turn (a deep floor can leave a card whose partner is gone).
        const partnerOf = (c) => s.hidden.find((t) => t.k === c.k && t.id !== c.id && (c.q == null || t.q === c.q + 1));
        const candidates = openers.filter((t) => (t.q == null || t.q === 1) && partnerOf(t));
        const first = candidates[pick % Math.max(1, candidates.length)];
        if (!first) return false;
        const partner = partnerOf(first);
        const other = s.hidden.find((t) => t.k !== first.k && t.id !== s.blocked);
        const second = wrong ? other : partner;
        if (!second) return false;
        if (record) api.mark('fx-flip');
        await api.press(first.id);
        await api.hold(gap, record);
        if (record) api.mark('fx-flip');
        await api.press(second.id);
        if (record) {
            const r = await api.run();
            api.mark(wrong ? 'fx-miss' : `fx-match-${r.tier ?? 'none'}`, { tier: r.tier, streak: r.streak });
        }
        await api.hold(settle, record);
        // Triples: a third card of the same kind when two matched and one waits.
        const after = await api.run();
        if (after.flipped.length === 2 && after.flipped[0].k === after.flipped[1].k) {
            const third = after.hidden.find((t) => t.k === after.flipped[0].k);
            if (third) { await api.press(third.id); await api.hold(settle, record); }
        }
        return true;
    },
    consoleErrors
};

const scenario = await import(pathToFileURL(path.join(here, 'scenarios', `${args.scenario}.mjs`)).href);
try {
    await scenario.run(api);
} finally {
    fs.writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify(marks, null, 2));
    fs.writeFileSync(path.join(OUT, 'capture.json'), JSON.stringify({ fps: FPS, frames: frame, width: W, height: H, scenario: args.scenario, query: args.query ?? null, epoch: base, seed: Number(args.seed ?? 20261218), quality: QUALITY, renderer, pageErrors: consoleErrors.slice(0, 20) }, null, 2));
    console.log(`captured ${frame} frames at ${FPS} fps (${(frame / FPS).toFixed(2)} s) in ${((Date.now() - t0) / 1000).toFixed(0)} s wall`);
    await browser.close();
}
