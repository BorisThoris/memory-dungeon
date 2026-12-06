#!/usr/bin/env node
/**
 * The packaged smoke test (SR-D2, `docs/product/STEAM_RELEASE_PLAN_2026-11-27.md`; passes recorded in
 * `docs/qa/steam-package-smoke.md`). It plays the build that ships, not the dev server:
 *
 *   1. starts the electron-builder `dir` build's app on a throwaway profile (`--user-data-dir`), so the
 *      owner's real save is never read or written, with a DevTools port it connects to over CDP
 *   2. boots to the main menu (timed), skips the startup intro, Play, Start run, and times the
 *      "Dealing the board" loading screen (`RunLoadingScreen`, which waits on every run asset)
 *   3. clears floor 1 by matching pairs and takes the floor-clear UI (store, doors) until the HUD
 *      says floor 2; picks are real mouse clicks on the cards, with the board's own pick handler as
 *      the fallback when a click is not taken
 *   4. checks the save file in the profile is written and parses, the crash-log folder is empty and
 *      the page threw nothing, quits through the app's own quit, then starts it again on the same
 *      profile and checks the menu offers the run back (Continue)
 *
 * The board's grid hooks exist only in dev builds; the app gets them from `MEMORY_DUNGEON_AUTOMATION=1`
 * (`src/shared/automation-seam.ts`). Nothing else about the build changes.
 *
 * It runs in the Linux VM only (the owner, 2026-12-06: tests run on the VM, never on the Windows desktop,
 * and play no sound): `yarn qa:steam-smoke` (`scripts/qa-steam-smoke.sh`, run inside WSL) builds the
 * Linux `dir` target and starts this under `gpuq xvfb-run`. The script refuses to run anywhere but Linux,
 * without an Xvfb server behind DISPLAY, or with WAYLAND_DISPLAY or PULSE_SERVER set, and starts the app
 * with `--mute-audio`. It also refuses while STEAM_APP_ID is set: a build with a baked app id asks Steam
 * to relaunch it. The Windows exe is smoke-tested by hand (`steam-package-smoke-checklist.md`).
 *
 *   node scripts/qa-steam-smoke.mjs --out <dir> [--exe <path to the linux-unpacked binary>] [--swiftshader]
 *
 * Chromium GPU flags come from MEMORY_DUNGEON_SMOKE_CHROMIUM_FLAGS (the launcher fills it).
 *
 * Writes `<out>/result.json`, `<out>/smoke.log` and screenshots; exit 0 only on a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAVE_FILE = 'memory-dungeon-save.json';
const CRASH_DIR = 'crash-logs';
const BOOT_TIMEOUT_MS = 180_000;
const LOADING_TIMEOUT_MS = 180_000;
const FLOOR_TIMEOUT_MS = 600_000;

const argValue = (name) => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : undefined;
};
const today = new Date().toISOString().slice(0, 10);
const OUT = path.resolve(argValue('--out') ?? `/mnt/d/agent-work/memory-dungeon/${today}-steam-smoke`);
const SWIFTSHADER = process.argv.includes('--swiftshader');
const LINUX_UNPACKED = path.join(ROOT, 'release', 'linux-unpacked');
const EXE_CANDIDATES = [
    argValue('--exe'),
    process.env.MEMORY_DUNGEON_SMOKE_EXE,
    path.join(LINUX_UNPACKED, 'memory-dungeon'),
    path.join(LINUX_UNPACKED, 'Memory Dungeon')
].filter(Boolean);
const CHROMIUM_FLAGS = (process.env.MEMORY_DUNGEON_SMOKE_CHROMIUM_FLAGS ?? '').split(/\s+/u).filter(Boolean);

fs.mkdirSync(OUT, { recursive: true });
const logFile = path.join(OUT, 'smoke.log');
fs.writeFileSync(logFile, '');
const started = Date.now();
const log = (...parts) => {
    const line = `[${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s] ${parts.join(' ')}`;
    fs.appendFileSync(logFile, `${line}\n`);
    console.log(line);
};
// Whatever ends the process lands in the log, not only on a terminal nobody reads.
process.on('uncaughtException', (error) => log('uncaughtException', String(error?.stack ?? error)));
process.on('unhandledRejection', (error) => log('unhandledRejection', String(error?.stack ?? error)));
process.on('exit', (code) => log('process exit', code));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const result = {
    date: new Date().toISOString(),
    host: os.hostname(),
    exe: null,
    exeBuiltAt: null,
    swiftshader: SWIFTSHADER,
    isolation: null,
    webglRenderer: null,
    timings: {},
    floorReached: null,
    picks: { mouse: 0, fallback: 0 },
    save: null,
    crashLogs: [],
    pageErrors: [],
    consoleErrors: [],
    resumeOffered: null,
    checks: {},
    passed: false,
    failure: null
};
/** Every app this run started, so a failure leaves none behind (its own pids only). */
const launched = [];
const writeResult = () => fs.writeFileSync(path.join(OUT, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);

/** The VM-only rule: Linux, an Xvfb server behind DISPLAY, no Wayland and no sound server. */
const verifyVm = () => {
    if (process.platform !== 'linux') {
        throw new Error('BLOCKED: the packaged smoke test runs in the Linux VM only, never on the Windows desktop');
    }
    for (const name of ['WAYLAND_DISPLAY', 'PULSE_SERVER']) {
        if (process.env[name]) {
            throw new Error(`BLOCKED: ${name} is set; unset it so nothing reaches a real screen or speaker`);
        }
    }
    const display = process.env.DISPLAY ?? '';
    const number = display.replace(/^.*:/u, '').split('.')[0];
    const xvfb = number !== '' && fs.readdirSync('/proc').filter((entry) => /^\d+$/u.test(entry)).some((pid) => {
        try {
            const command = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
            return path.basename(command[0] ?? '') === 'Xvfb' && command.includes(`:${number}`);
        } catch {
            return false;
        }
    });
    if (!xvfb) {
        throw new Error(`BLOCKED: DISPLAY (${display || 'unset'}) is not an Xvfb server; run under xvfb-run (yarn qa:steam-smoke)`);
    }
    result.isolation = `Xvfb ${display}, --mute-audio, no PULSE_SERVER`;
};

const findExe = () => {
    const exe = EXE_CANDIDATES.find((candidate) => fs.existsSync(candidate));
    if (!exe) {
        throw new Error(`no packaged app; build the Linux dir target (looked in ${EXE_CANDIDATES.join(', ')})`);
    }
    result.exe = exe;
    result.exeBuiltAt = fs.statSync(path.join(path.dirname(exe), 'resources', 'app.asar')).mtime.toISOString();
    return exe;
};

/** Starts the exe on `profile` with a DevTools port of the OS's choosing, and connects to its window. */
const launch = async (exe, profile, label) => {
    const portFile = path.join(profile, 'DevToolsActivePort');
    fs.rmSync(portFile, { force: true });
    const args = [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--mute-audio', '--no-sandbox', ...CHROMIUM_FLAGS];
    if (SWIFTSHADER) {
        args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
    }
    const env = { ...process.env, MEMORY_DUNGEON_AUTOMATION: '1' };
    delete env.STEAM_APP_ID;
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.WAYLAND_DISPLAY;
    delete env.PULSE_SERVER;
    const t0 = Date.now();
    const child = spawn(exe, args, { cwd: path.dirname(exe), env, stdio: ['ignore', 'pipe', 'pipe'] });
    const childLog = fs.createWriteStream(path.join(OUT, `app-${label}.log`));
    child.stdout.pipe(childLog);
    child.stderr.pipe(childLog);
    let exited = null;
    child.on('exit', (code, signal) => {
        exited = { code, signal };
        log(`${label}: app exited`, JSON.stringify(exited));
    });
    launched.push({ child, hasExited: () => exited !== null });
    log(`${label}: started pid ${child.pid}`);
    let port = null;
    while (port === null && Date.now() - t0 < BOOT_TIMEOUT_MS) {
        if (exited) {
            throw new Error(`${label}: the app exited before opening a DevTools port (${JSON.stringify(exited)})`);
        }
        if (fs.existsSync(portFile)) {
            // Read again until a whole port is there: the file can be caught half written.
            // EBUSY while Chromium still holds it open: try again.
            let text = '';
            try {
                text = fs.readFileSync(portFile, 'utf8');
            } catch {
                text = '';
            }
            const written = text.includes('\n') ? Number.parseInt(text, 10) : Number.NaN;
            port = written > 0 ? written : null;
            if (port === null) {
                await sleep(250);
            }
        } else {
            await sleep(250);
        }
    }
    if (!port) {
        throw new Error(`${label}: no DevToolsActivePort after ${BOOT_TIMEOUT_MS / 1000} s; the exe may refuse --remote-debugging-port`);
    }
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 60_000 });
    let page = null;
    while (!page && Date.now() - t0 < BOOT_TIMEOUT_MS) {
        page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => candidate.url().startsWith('app://')) ?? null;
        if (!page) {
            await sleep(250);
        }
    }
    if (!page) {
        throw new Error(`${label}: no app:// window`);
    }
    page.on('pageerror', (error) => {
        result.pageErrors.push(`${label}: ${String(error)}`);
        log(`${label}: pageerror`, String(error));
    });
    page.on('console', (message) => {
        if (message.type() === 'error') {
            result.consoleErrors.push(`${label}: ${message.text()}`.slice(0, 400));
        }
    });
    return { child, browser, page, startedAt: t0, hasExited: () => exited !== null };
};

/** Quits through the app's own IPC; kills only its own pid if that does not end it. */
const quit = async (session, label) => {
    await session.page.evaluate(() => window.desktop?.quitApp()).catch(() => {});
    const deadline = Date.now() + 20_000;
    while (!session.hasExited() && Date.now() < deadline) {
        await sleep(250);
    }
    await session.browser.close().catch(() => {});
    if (!session.hasExited()) {
        log(`${label}: did not quit in 20 s, killing pid ${session.child.pid}`);
        result.checks[`${label}QuitClean`] = false;
        session.child.kill('SIGKILL');
    } else {
        result.checks[`${label}QuitClean`] = true;
    }
};

const shot = async (page, name) => {
    await page.screenshot({ path: path.join(OUT, `${name}.png`) }).catch((error) => log('screenshot failed', name, String(error)));
};

const until = async (what, timeoutMs, probe, intervalMs = 250) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const value = await probe();
        if (value) {
            return value;
        }
        if (Date.now() > deadline) {
            throw new Error(`timed out after ${timeoutMs / 1000} s ${what}`);
        }
        await sleep(intervalMs);
    }
};

const visible = (locator) => locator.first().isVisible().catch(() => false);

/** Boot to the main menu: the intro skipped with its own Escape, Play (or Continue) taking clicks. */
const reachMenu = async (page, startedAt, wanted) => {
    const intro = page.getByRole('dialog', { name: /startup relic intro/i });
    const button =
        wanted === 'continue'
            ? page.getByRole('button', { name: 'Continue', exact: true })
            : page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i });
    let firstPaint = null;
    let lastSkip = 0;
    await until('waiting for the main menu', BOOT_TIMEOUT_MS, async () => {
        if (firstPaint === null && (await visible(page.locator('#root > *')))) {
            firstPaint = Date.now() - startedAt;
        }
        if ((await visible(intro)) && Date.now() - lastSkip > 3_000) {
            lastSkip = Date.now();
            await intro.first().press('Escape', { timeout: 2_000 }).catch(() => {});
        }
        return (await visible(button)) && !(await visible(intro));
    });
    await until('waiting for the menu to take clicks', 30_000, async () => (await page.locator('[data-e2e-menu-pointer="interactive"]').count()) > 0);
    return { firstPaintMs: firstPaint, menuMs: Date.now() - startedAt };
};

const hudFloor = async (page) => {
    const text = await page.getByTestId('hud-floor').first().textContent({ timeout: 2_000 }).catch(() => null);
    const match = text?.match(/\d+/u);
    return match ? Number(match[0]) : null;
};

const boardStatus = (page) =>
    page.getByTestId('tile-board-frame').first().getAttribute('data-board-run-status', { timeout: 2_000 }).catch(() => null);

/** Every card on the board by 1-based grid cell, through the seam's hooks. */
const readCells = (page) =>
    page.evaluate(() => {
        const w = window;
        if (!w.__e2eGetTileIdAtGrid1 || !w.__e2eGetTileStateAtGrid1) {
            return null;
        }
        const cells = [];
        for (let row = 1; row <= 16; row += 1) {
            for (let column = 1; column <= 16; column += 1) {
                const id = w.__e2eGetTileIdAtGrid1(row, column);
                if (id) {
                    cells.push({ row, column, id, state: w.__e2eGetTileStateAtGrid1(row, column) });
                }
            }
        }
        return cells;
    });

const tileState = (page, cell) => page.evaluate(([row, column]) => window.__e2eGetTileStateAtGrid1?.(row, column) ?? null, [cell.row, cell.column]);

/** One card turned: a mouse click on it where the scene draws it, else the board's pick handler. */
const pick = async (page, cell) => {
    const rect = await page.evaluate(([row, column]) => window.__e2eGetTileClientRectAtGrid1?.(row, column) ?? null, [cell.row, cell.column]);
    if (rect && rect.width > 4 && rect.height > 4) {
        await page.mouse.click(rect.left + rect.width / 2, rect.top + rect.height / 2);
        const turned = await until('', 2_500, async () => (await tileState(page, cell)) !== 'hidden').catch(() => false);
        if (turned) {
            result.picks.mouse += 1;
            return;
        }
    }
    await page.evaluate(([row, column]) => window.__e2ePickTileAtGrid1?.(row, column), [cell.row, cell.column]);
    result.picks.fallback += 1;
};

/** The floor-clear UI, taken the way a player takes it: the store's Descend, a travel door, a continue. */
const takeFloorClear = async (page) => {
    for (const locator of [
        page.getByRole('button', { name: /descend/i }),
        page.getByTestId('realm-door-0'),
        page.getByRole('button', { name: /^(continue|next floor|onward)/i })
    ]) {
        if (await visible(locator)) {
            await locator.first().click({ timeout: 5_000 }).catch(() => {});
            return true;
        }
    }
    return false;
};

/** Clears floor 1 by pairs and leftovers until the HUD reads floor 2. */
const playToFloor2 = async (page) => {
    const deadline = Date.now() + FLOOR_TIMEOUT_MS;
    let shotClear = false;
    while (Date.now() < deadline) {
        const floor = await hudFloor(page);
        if (floor !== null && floor >= 2) {
            return floor;
        }
        const status = await boardStatus(page);
        if (status === 'levelComplete') {
            if (!shotClear) {
                shotClear = true;
                await sleep(1_500);
                await shot(page, '04-floor-1-clear');
            }
            await takeFloorClear(page);
            await sleep(800);
            continue;
        }
        if (status !== 'playing') {
            await sleep(300);
            continue;
        }
        const cells = await readCells(page);
        if (!cells) {
            throw new Error('the board grid hooks are missing: the exe did not open the automation seam');
        }
        const hidden = cells.filter((cell) => cell.state === 'hidden');
        const pairs = new Map();
        for (const cell of hidden.filter((candidate) => /-[AB]$/u.test(candidate.id))) {
            const key = cell.id.replace(/-[AB]$/u, '');
            pairs.set(key, [...(pairs.get(key) ?? []), cell]);
        }
        const pair = [...pairs.values()].find((cells2) => cells2.length >= 2);
        if (pair) {
            await pick(page, pair[0]);
            await sleep(250);
            await pick(page, pair[1]);
            await sleep(900);
            continue;
        }
        const leftover = hidden[0];
        if (leftover) {
            await pick(page, leftover);
            await sleep(900);
            continue;
        }
        await sleep(400);
    }
    throw new Error(`floor 2 not reached in ${FLOOR_TIMEOUT_MS / 1000} s (floor ${await hudFloor(page)}, status ${await boardStatus(page)})`);
};

const readSave = (profile) => {
    const file = path.join(profile, SAVE_FILE);
    if (!fs.existsSync(file)) {
        return { exists: false };
    }
    const stat = fs.statSync(file);
    try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        return { exists: true, parses: true, bytes: stat.size, mtimeMs: stat.mtimeMs, keys: Object.keys(data).sort(), data };
    } catch (error) {
        return { exists: true, parses: false, bytes: stat.size, error: String(error) };
    }
};

const listCrashLogs = (profile) => {
    const directory = path.join(profile, CRASH_DIR);
    return fs.existsSync(directory) ? fs.readdirSync(directory) : [];
};

/** The owner's real save (the packaged build's default profile), which this test must never touch. */
const realSavePath = path.join(os.homedir(), '.config', 'Memory Dungeon', SAVE_FILE);
const realSaveStamp = () => (fs.existsSync(realSavePath) ? fs.statSync(realSavePath).mtimeMs : null);

const main = async () => {
    log('out', OUT);
    if (process.env.STEAM_APP_ID) {
        throw new Error('STEAM_APP_ID is set: a Steam-relaunching build could open on the interactive desktop; unset it');
    }
    verifyVm();
    log('isolation', result.isolation);
    const exe = findExe();
    log('exe', exe, 'app.asar', result.exeBuiltAt);
    const realBefore = realSaveStamp();
    const profile = fs.mkdtempSync(path.join(OUT, 'profile-'));

    // First launch: a cold profile, the way a new player meets the game.
    const first = await launch(exe, profile, 'first');
    const { page } = first;
    const boot = await reachMenu(page, first.startedAt, 'play');
    result.timings.firstPaintMs = boot.firstPaintMs;
    result.timings.bootToMenuMs = boot.menuMs;
    log('menu after', boot.menuMs, 'ms');
    result.webglRenderer = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
        if (!gl) return 'no WebGL';
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    log('webgl', result.webglRenderer);
    await shot(page, '01-menu');

    await page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i }).first().click({ force: true });
    const startRun = page.getByRole('button', { name: 'Start run', exact: true });
    await until('waiting for Start run', 30_000, () => visible(startRun));
    await shot(page, '02-start-run');
    const clickedAt = Date.now();
    await startRun.first().click();
    const loading = page.getByTestId('run-loading-screen');
    const sawLoading = await until('', 10_000, () => visible(loading), 50).catch(() => false);
    if (sawLoading) {
        await shot(page, '03-loading');
    }
    await until('on the loading screen ("Dealing the board")', LOADING_TIMEOUT_MS, async () => !(await visible(loading)), 100);
    result.timings.loadingScreenMs = Date.now() - clickedAt;
    result.timings.loadingScreenSeen = Boolean(sawLoading);
    await until('waiting for the board', 60_000, async () => (await boardStatus(page)) !== null);
    result.timings.startRunToBoardMs = Date.now() - clickedAt;
    await until('waiting for play', 60_000, async () => (await boardStatus(page)) === 'playing');
    result.timings.startRunToPlayMs = Date.now() - clickedAt;
    log('loading screen', result.timings.loadingScreenMs, 'ms; playing after', result.timings.startRunToPlayMs, 'ms');
    if (await visible(page.getByTestId('tile-board-gpu-lost'))) {
        throw new Error('the board lost its WebGL context');
    }
    const saveBeforeFloor = readSave(profile);

    const floor1At = Date.now();
    result.floorReached = await playToFloor2(page);
    result.timings.floor1Ms = Date.now() - floor1At;
    log('floor', result.floorReached, 'after', result.timings.floor1Ms, 'ms; picks', JSON.stringify(result.picks));
    await sleep(2_500);
    await shot(page, '05-floor-2');

    const save = readSave(profile);
    result.save = { ...save, data: undefined, writtenDuringRun: Boolean(save.mtimeMs && (!saveBeforeFloor.mtimeMs || save.mtimeMs > saveBeforeFloor.mtimeMs)) };
    if (save.data) {
        result.save.schemaVersion = save.data.schemaVersion;
        result.save.achievements = save.data.achievements;
    }
    log('save', JSON.stringify({ exists: save.exists, parses: save.parses, bytes: save.bytes, writtenDuringRun: result.save.writtenDuringRun }));
    await quit(first, 'first');

    // Second launch on the same profile: the run is offered back.
    const second = await launch(exe, profile, 'second');
    const resumed = await reachMenu(second.page, second.startedAt, 'continue').then(
        (timing) => timing,
        (error) => {
            log('second launch:', String(error));
            return null;
        }
    );
    result.resumeOffered = resumed !== null;
    result.timings.warmBootToMenuMs = resumed?.menuMs ?? null;
    await shot(second.page, '06-relaunch-menu');
    await quit(second, 'second');

    result.crashLogs = listCrashLogs(profile);
    const realAfter = realSaveStamp();
    result.checks = {
        ...result.checks,
        reachedFloor2: result.floorReached >= 2,
        saveWritten: save.exists === true && save.parses === true && result.save.writtenDuringRun,
        crashLogEmpty: result.crashLogs.length === 0,
        noPageErrors: result.pageErrors.length === 0,
        loadingUnderTimeout: result.timings.loadingScreenMs < LOADING_TIMEOUT_MS,
        resumeOffered: result.resumeOffered,
        realSaveUntouched: realBefore === realAfter
    };
    const failed = Object.entries(result.checks).filter(([, ok]) => ok !== true);
    result.passed = failed.length === 0;
    if (!result.passed) {
        result.failure = `failed checks: ${failed.map(([name]) => name).join(', ')}`;
    }
    fs.rmSync(profile, { recursive: true, force: true });
};

try {
    await main();
} catch (error) {
    result.failure = String(error?.stack ?? error);
    log('FAILED', result.failure);
} finally {
    for (const { child, hasExited } of launched) {
        if (!hasExited()) {
            child.kill('SIGKILL');
        }
    }
    writeResult();
    log(result.passed ? 'PASS' : 'FAIL', JSON.stringify({ timings: result.timings, checks: result.checks }));
}
process.exit(result.passed ? 0 : 1);
