/**
 * Records the TypeScript game's sound in headless Chrome into files, for md-audio's tests to compare against: what
 * each cue decides to play, and what the cues and the day's music sound like.
 *
 * It builds `audio-page.ts` with Vite (into `rust/target/audio/page`), serves it on a free local port, runs it in the
 * repo's Playwright Chromium and writes what the page posts back. The page uses `OfflineAudioContext` only and Chrome
 * starts muted: no audio device is opened.
 *
 * Usage: tsx rust/parity/render-audio.mts <outDir> [--parts=probes,daily,decisions,cues] [--calls=4000] [--salts=<key|date>,<key|date>]
 */
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { build } from 'vite';
import { REALM_IDS } from '../../src/shared/contracts';

const repo = path.resolve(import.meta.dirname, '../..');
const [outArg, ...flags] = process.argv.slice(2);
if (!outArg) throw new Error('usage: render-audio.mts <outDir> [--parts=...] [--salts=...]');
const out = path.resolve(outArg);
const flag = (name: string, fallback: string): string => flags.find((f) => f.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const parts = flag('parts', 'probes,daily,decisions,cues').split(',');
/** Whose day: the first salt's six pieces and single voices, then the six pieces of each further one. */
const salts = flag('salts', 'player-a|2026-10-18,3fa91c02b77de415|2027-01-01').split(',');

const pageDir = path.join(repo, 'rust/target/audio/page');
await build({
    configFile: false,
    root: path.join(repo, 'rust/parity'),
    base: '/',
    mode: 'parity',
    logLevel: 'warn',
    publicDir: false,
    build: {
        outDir: pageDir,
        emptyOutDir: true,
        target: 'esnext',
        minify: false,
        assetsInlineLimit: 0,
        chunkSizeWarningLimit: 1e6,
        rollupOptions: { input: path.join(repo, 'rust/parity/audio-page.ts'), output: { entryFileNames: 'page.js', format: 'es' }, preserveEntrySignatures: 'strict' }
    }
});

mkdirSync(out, { recursive: true });
const types: Record<string, string> = { '.js': 'text/javascript', '.ogg': 'audio/ogg', '.css': 'text/css' };
const server = createServer((request, response) => {
    const url = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
    if (request.method === 'POST' && url.startsWith('/save/')) {
        const chunks: Buffer[] = [];
        request.on('data', (chunk: Buffer) => chunks.push(chunk));
        request.on('end', () => {
            writeFileSync(path.join(out, path.basename(url)), Buffer.concat(chunks));
            response.end('ok');
        });
        return;
    }
    if (url === '/') {
        response.setHeader('content-type', 'text/html');
        response.end('<!doctype html><title>audio parity</title><script type="module" src="/page.js"></script>');
        return;
    }
    try {
        const file = readFileSync(path.join(pageDir, path.normalize(url)));
        response.setHeader('content-type', types[path.extname(url)] ?? 'application/octet-stream');
        response.end(file);
    } catch {
        response.statusCode = 404;
        response.end();
    }
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

interface AudioParity {
    dailyPiece: (salt: string, realm: string, name: string, voices: readonly string[] | null) => Promise<void>;
    runProbes: () => Promise<string[]>;
    recordCues: (calls: number) => Promise<Record<string, number>>;
    recordBed: () => Promise<number>;
    recordMusic: () => Promise<number>;
    renderCues: () => Promise<number>;
}

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(`page: ${error.message}`));
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    await page.waitForFunction(() => 'audioParity' in window);
    // No worker: the finish then runs in the page, which is the TS's own fallback and the same code.
    await page.evaluate(() => Reflect.deleteProperty(window, 'Worker'));
    if (parts.includes('decisions')) {
        const calls = Number(flag('calls', '4000'));
        const counts = await page.evaluate((calls) => (window as unknown as { audioParity: AudioParity }).audioParity.recordCues(calls), calls);
        const beds = await page.evaluate(() => (window as unknown as { audioParity: AudioParity }).audioParity.recordBed());
        const music = await page.evaluate(() => (window as unknown as { audioParity: AudioParity }).audioParity.recordMusic());
        console.log(`music states: ${music}`);
        console.log(`cue decisions: ${JSON.stringify(counts)}, ${beds} calls of the realm bed`);
        // The game's modules remember which take comes next: what follows starts on a fresh page.
        await page.reload();
        await page.waitForFunction(() => 'audioParity' in window);
        await page.evaluate(() => Reflect.deleteProperty(window, 'Worker'));
    }
    if (parts.includes('cues')) {
        console.log(`cues: ${await page.evaluate(() => (window as unknown as { audioParity: AudioParity }).audioParity.renderCues())} renders`);
    }
    if (parts.includes('probes')) {
        const names = await page.evaluate(() => (window as unknown as { audioParity: AudioParity }).audioParity.runProbes());
        console.log(`probes: ${names.length}`);
    }
    if (parts.includes('daily')) {
        const jobs: { salt: string; realm: string; name: string; voices: string[] | null }[] = salts.flatMap((salt, day) =>
            [...REALM_IDS, 'run'].map((realm) => ({ salt, realm, name: `daily${day + 1}-${realm}`, voices: null }))
        );
        // Each voice by itself, on a piece that has it (the lead once per timbre).
        for (const [realm, voice] of [['ember', 'pad'], ['ember', 'bass'], ['ember', 'lead'], ['tide', 'lead'], ['frost', 'lead'], ['grove', 'lead'], ['storm', 'lead'], ['ember', 'arp'], ['frost', 'bell'], ['storm', 'kick'], ['storm', 'hat'], ['tide', 'shaker'], ['storm', 'rim']] as const) {
            jobs.push({ salt: salts[0]!, realm, name: `solo-${realm}-${voice}`, voices: [voice] });
        }
        for (const job of jobs) {
            await page.evaluate(({ salt, realm, name, voices }) => (window as unknown as { audioParity: AudioParity }).audioParity.dailyPiece(salt, realm, name, voices), job);
        }
        writeFileSync(path.join(out, 'daily.json'), `${JSON.stringify({ jobs, chrome: browser.version() }, null, 1)}\n`);
        console.log(`daily pieces: ${jobs.length} renders of ${salts.length} days, Chrome ${browser.version()}`);
    }
} finally {
    await browser.close();
    server.close();
}
