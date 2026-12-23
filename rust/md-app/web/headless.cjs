// Plays the web build in headless Chrome and keeps what it reports: a screenshot at each `SHOT <name>` the test
// player prints, and every ADAPTER / STARTUP / BENCH / TOUR / FATAL line.
// node headless.cjs <url> <out dir> [timeout s]
// Env: PLAYWRIGHT (the playwright module), CHROME (the chromium binary), CHROME_FLAGS (e.g. `$(gpu-chromium-flags)`).
// VIEWPORT (default 1280x800), DPR (device pixels per CSS pixel, default 1).
// Run it through `gpuq` so it holds a GPU slot. It exits 1 on a FATAL line, a page error or a timeout.
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const [url, outDir, timeoutS = '180'] = process.argv.slice(2);
if (!url || !outDir) {
    console.error('usage: node headless.cjs <url> <out dir> [timeout s]');
    process.exit(2);
}
const [width, height] = (process.env.VIEWPORT || '1280x800').split('x').map(Number);
fs.mkdirSync(outDir, { recursive: true });

(async () => {
    const browser = await chromium.launch({
        executablePath: process.env.CHROME || undefined,
        args: (process.env.CHROME_FLAGS || '').split(/\s+/).filter(Boolean),
    });
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(process.env.DPR || 1) });
    const webgl = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return 'no webgl2';
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'no debug info';
    });
    console.log(`BROWSER WebGL2 renderer: ${webgl}`);
    let failed = false;
    let finished;
    const done = new Promise((resolve) => (finished = resolve));
    const shots = [];
    page.on('pageerror', (e) => {
        console.log(`PAGEERROR ${e.message}`);
        failed = true;
        finished();
    });
    page.on('console', async (msg) => {
        const text = msg.text();
        if (/^(ADAPTER|SURFACE|RESIZED|STARTUP|LOADING|SOUND|BENCH|TOUR|FATAL|SHOT|language|md-core)/.test(text) || msg.type() === 'error') console.log(text);
        const shot = /^SHOT (\S+)/.exec(text);
        if (shot) {
            const file = path.join(outDir, `web-${shot[1]}.png`);
            shots.push(
                new Promise((r) => setTimeout(r, 500)).then(() => page.screenshot({ path: file })).then(() => console.log(`saved ${file}`))
            );
        }
        // A real press, in a corner with nothing to press: the browser starts sound only after one.
        if (text.startsWith('STARTUP play')) await page.mouse.click(2, 2);
        if (text.startsWith('FATAL')) failed = true;
        if (/^(TOUR DONE|BENCH|FATAL)/.test(text)) setTimeout(finished, 1500);
    });
    const timer = setTimeout(() => {
        console.log(`TIMEOUT after ${timeoutS} s`);
        failed = true;
        finished();
    }, Number(timeoutS) * 1000);
    await page.goto(url, { timeout: 120000 });
    await done;
    clearTimeout(timer);
    await Promise.all(shots);
    await browser.close();
    process.exit(failed ? 1 : 0);
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
