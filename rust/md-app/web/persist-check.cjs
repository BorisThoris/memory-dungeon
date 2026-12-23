// Checks that the web build keeps what a player would lose: plays a little, reloads the page mid-run, continues, gives the
// run up, and reloads again. Reads localStorage as the TypeScript game would. Prints CHECK lines; exits 1 on a failure.
// node persist-check.cjs <url> <out dir>   (same environment as headless.cjs)
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const [url, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: (process.env.CHROME_FLAGS || '').split(/\s+/).filter(Boolean) });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const lines = [];
    page.on('console', (m) => lines.push(m.text()));
    page.on('pageerror', (e) => lines.push(`PAGEERROR ${e.message}`));
    let failed = false;
    const check = (name, ok, seen) => {
        console.log(`CHECK ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(seen)}`}`);
        failed ||= !ok;
    };
    const until = async (what, test) => {
        for (let i = 0; i < 300; i++) {
            if (await test()) return;
            await page.waitForTimeout(200);
        }
        throw new Error(`waited 60 s for ${what}; console: ${lines.slice(-8).join(' | ')}`);
    };
    const load = async () => {
        lines.length = 0;
        await page.goto(url);
        await until('the menu', () => lines.some((l) => l.startsWith('STARTUP play')));
        await page.waitForTimeout(600);
    };
    const stored = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
    const kept = () => stored('memory-dungeon.suspended-run');
    const shot = (name) => page.screenshot({ path: path.join(outDir, `persist-${name}.png`) });

    // Play opens Choose Your Path; its first Start run is the plain one.
    const startRun = async () => {
        await page.keyboard.press('Enter');
        const press = () => page.evaluate(() => {
            const start = [...document.querySelectorAll('#md-access button')].find((b) => b.textContent.startsWith('Start run'));
            start?.click();
            return Boolean(start);
        });
        await until('the path page', press);
    };

    await load();
    await startRun();
    await until('a run kept', async () => (await kept()) !== null);
    await page.waitForTimeout(500);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    const before = await kept();
    check('a run is kept as it starts', before.run.board.level === 1 && before.format === 1, before.format);

    await load();
    await shot('1-continue');
    await page.keyboard.press('Enter');
    await until('the run to continue', () => lines.some((l) => l.startsWith('RUN continued')));
    await page.waitForTimeout(800);
    await shot('2-continued');
    check('the same run goes on', lines.some((l) => l.includes(`seed=${before.run.runSeed} `)), lines.filter((l) => l.startsWith('RUN')));

    // The pause sheet is up; its last button gives the run up.
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await until('the profile', async () => ((await stored('memory-dungeon-save-data'))?.runHistory ?? []).length > 0);
    await shot('3-results');
    const save = await stored('memory-dungeon-save-data');
    check('the run is in the history', save.runHistory.length === 1 && save.lastRunSummary.runEndReason === 'quit', save.lastRunSummary);
    check('it no longer waits', (await kept()) === null, await kept());

    await load();
    await shot('4-menu');
    check('the profile is read back', JSON.stringify(await stored('memory-dungeon-save-data')) === JSON.stringify(save), 'changed');
    check('no page errors', !lines.some((l) => /PAGEERROR|panicked|FATAL/.test(l)), lines.filter((l) => /PAGEERROR|panicked|FATAL/.test(l)));
    await browser.close();
    process.exit(failed ? 1 : 0);
})().catch((e) => {
    console.error(String(e));
    process.exit(1);
});
