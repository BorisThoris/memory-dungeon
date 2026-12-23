/**
 * Pictures of the TypeScript board in the runs `cards-gallery.mts` wrote, to lay beside md-app's.
 * Usage: node rust/parity/cards-shots.mjs <vite url> <runs dir> <out dir> <WxH> <name>[:step] ...
 * A name is a hall room, `gallery` or `gallery-study`. Env: PLAYWRIGHT, CHROME, CHROME_FLAGS, DPR, WAIT (ms), REDUCE (1).
 * Run it through gpuq; it stops if the browser does not draw on the RTX 3090.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [url, runs, out, size, ...names] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const reduceMotion = process.env.REDUCE === '1';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: (process.env.CHROME_FLAGS || '').split(/\s+/).filter(Boolean) });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(process.env.DPR || 1) });
const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'none';
});
console.log(`renderer: ${renderer}`);
if (!renderer.includes('3090')) throw new Error('not the RTX 3090');
page.on('pageerror', (e) => console.log(`PAGEERROR ${e.message}`));
// A hall room opens the game past its menu; every picture then swaps its own run in.
await page.goto(`${url}/?hallRoom=pairs`, { timeout: 300_000 });
await page.getByTestId('game-hud').waitFor({ timeout: 300_000 });
await page.evaluate(async (still) => {
    const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
    const { saveData } = useAppStore.getState();
    useAppStore.setState({ saveData: { ...saveData, settings: { ...saveData.settings, reduceMotion: still, seenCardMarksEnabled: true, uiScale: 1 } } });
}, reduceMotion);
for (const name of names) {
    const [id, step = '0'] = name.split(':');
    const gallery = id.startsWith('gallery');
    const file = JSON.parse(readFileSync(join(runs, gallery ? `${id}.json` : `hall/${id}.json`), 'utf8'));
    const run = gallery ? file.run : file[Number(step)];
    await page.evaluate(async ([next, seen]) => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { useSeenCardsStore } = await import('/src/renderer/store/seenCards.ts');
        useAppStore.setState({ run: null });
        await new Promise((r) => setTimeout(r, 50));
        useAppStore.setState({ view: 'playing', run: next });
        if (seen) useSeenCardsStore.setState({ ids: seen });
    }, [run, file.seen ?? null]);
    await page.waitForTimeout(Number(process.env.WAIT || 6000));
    const path = join(out, `ts-${id}-${step}-${size}.png`);
    await page.screenshot({ path });
    console.log(`saved ${path}`);
}
await browser.close();
