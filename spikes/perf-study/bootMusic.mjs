/*
 * The boot's day's music on a device: from navigation to all six pieces handed to the music element (each WAV's
 * object URL), and every frame over 250 ms in that time, so a main-thread stall while the menu shows is seen.
 * CDP_URL (default http://127.0.0.1:9333, the tablet's forwarded Chrome; tablet.mjs has the adb setup) and
 * GAME_URL; OUT the JSON. The player key is fixed, so both builds render the same six pieces.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP(process.env.CDP_URL ?? 'http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();
try {
    await page.addInitScript(() => {
        localStorage.setItem('memory-dungeon.daily-music.player', 'perf0123456789ab');
        localStorage.setItem('memory-dungeon.flashing-notice-seen', 'yes');
        const wavs = [];
        window.__bootMusic = { wavs, long: [] };
        const createObjectURL = URL.createObjectURL;
        URL.createObjectURL = function (blob) {
            if (blob?.type === 'audio/wav') wavs.push(Math.round(performance.now()));
            return createObjectURL.call(this, blob);
        };
        let last = performance.now();
        const tick = (now) => { if (now - last > 250) window.__bootMusic.long.push({ at: Math.round(now), ms: Math.round(now - last) }); last = now; requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
    });
    await page.goto(process.env.GAME_URL ?? 'http://127.0.0.1:5377', { timeout: 180_000 });
    await page.waitForFunction(() => window.__bootMusic.wavs.length >= 6, null, { timeout: 300_000 }).catch(() => {});
    const result = await page.evaluate(() => window.__bootMusic);
    console.log(JSON.stringify(result));
    writeFileSync(process.env.OUT ?? 'boot-music.json', JSON.stringify(result, null, 1));
} finally {
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }).catch(() => {});
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
}
