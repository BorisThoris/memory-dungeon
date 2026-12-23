// Checks the ways in that are not a mouse, in headless Chrome: the menu opens before the rooms are decoded and a run waits
// for them; a (simulated) gamepad plays; the elements for a screen reader name what is on screen, and a face-down card by
// its place and element only; Chinese is offered, loads and is written. Prints CHECK lines; exits 1 on a failure.
// node access-check.cjs <url> <out dir>   (same environment as headless.cjs; the url may carry `?requireGpu=3090`)
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const [url, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: (process.env.CHROME_FLAGS || '').split(/\s+/).filter(Boolean) });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const lines = [];
    page.on('console', (m) => {
        lines.push(m.text());
        if (/^(ADAPTER|STARTUP|LOADING|FATAL|language|md-core|accessibility|no )/.test(m.text())) console.log(m.text());
        if (m.text().startsWith('FATAL')) process.exit(1);
    });
    page.on('pageerror', (e) => {
        console.log(`PAGEERROR ${e.message}`);
        failed = true;
    });
    let failed = false;
    const check = (name, ok, seen) => {
        console.log(`CHECK ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(seen)}`}`);
        failed ||= !ok;
    };
    const until = async (what, test) => {
        for (let i = 0; i < 300; i++) {
            if (await test()) return;
            await page.waitForTimeout(100);
        }
        await shot('stuck');
        throw new Error(`waited 30 s for ${what}; console: ${lines.slice(-8).join(' | ')}; mirror: ${JSON.stringify(await mirror())}`);
    };
    const shot = (name) => page.screenshot({ path: path.join(outDir, `access-${name}.png`) });
    const mirror = () =>
        page.evaluate(() => {
            const root = document.getElementById('md-access');
            const [news, ...items] = root ? [...root.children] : [{ textContent: '' }];
            return { lang: root?.lang, news: news.textContent, texts: items.filter((e) => e.tagName === 'P').map((e) => e.textContent), buttons: items.filter((e) => e.tagName === 'BUTTON').map((e) => e.textContent), html: root?.outerHTML ?? '' };
        });
    // One standard-mapping pad: `pad(12)` holds button 12 for a while and lets go.
    await page.addInitScript(() => {
        const button = () => ({ pressed: false, touched: false, value: 0 });
        window.__pad = { id: 'Test pad (STANDARD GAMEPAD Vendor: 045e Product: 028e)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, button) };
        navigator.getGamepads = () => [window.__pad];
    });
    const pad = async (index, ms = 120) => {
        const set = (on) => page.evaluate(([i, on]) => Object.assign(window.__pad.buttons[i], { pressed: on, value: on ? 1 : 0 }), [index, on]);
        await set(true);
        await page.waitForTimeout(ms);
        await set(false);
        await page.waitForTimeout(ms);
    };
    const [A, B, RB, START, DOWN] = [0, 1, 5, 9, 13];
    const open = async (query) => {
        lines.length = 0;
        await page.goto(url + (url.includes('?') ? '&' : '?') + query);
        await until('the menu', () => lines.some((l) => l.startsWith('STARTUP play')));
    };
    const ready = () => lines.some((l) => l.startsWith('LOADING rooms ready'));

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

    await open('seed=1');
    const early = !ready();
    await startRun();
    // Watched from inside the page: a slow machine can miss the whole study from here.
    const studied = page.evaluate(async () => {
        for (;;) {
            const names = [...document.querySelectorAll('#md-access button')].map((b) => b.textContent);
            if (names.some((n) => n.startsWith('Tile '))) return names;
            await new Promise((r) => setTimeout(r, 50));
        }
    });
    await page.waitForTimeout(60);
    await shot('1-run-waits');
    console.log(`the rooms were ${early ? 'still loading' : 'already in'} when the menu opened, ${ready() ? 'in' : 'still loading'} at the picture`);
    check('the menu opens before the rooms are in', early, lines);
    const study = await studied;
    check('the run began only once the rooms were in', ready(), lines);
    console.log(`study: ${JSON.stringify(study)}`);
    await until('the floor to start', async () => (await mirror()).buttons.some((b) => b.startsWith('Hidden tile')));
    await page.waitForTimeout(400);
    const hidden = await mirror();
    const faces = study.map((b) => /^Tile (.*), row/.exec(b)?.[1]).filter(Boolean);
    const cards = hidden.buttons.filter((b) => /row \d/.test(b));
    check('every card of the study is still there, face down', cards.length === faces.length, hidden.buttons);
    check('a face-down card is only its place and its element', cards.every((b) => /^Hidden tile, row \d+, column \d+(\. (Ember|Tide|Moss|Bone) suit\.)?$/.test(b)), cards);
    await pad(DOWN);
    await pad(A);
    await until('a card to turn', async () => (await mirror()).buttons.some((b) => b.startsWith('Tile ')));
    await shot('3-pad-turned');
    const turned = await mirror();
    check('the pad turns a card, and it is said', turned.news.startsWith('Tile '), turned.news);
    await pad(RB);
    await page.waitForTimeout(200);
    await shot('4-pad-tools');
    await pad(START);
    await until('the pause', async () => (await mirror()).buttons.includes('Resume'));
    const paused = await mirror();
    check('the page under a sheet is not read', !paused.buttons.some((b) => /row \d/.test(b)), paused.buttons);
    await pad(B);
    await until('the board again', async () => (await mirror()).buttons.some((b) => /row \d/.test(b)));

    // As a screen reader presses: on the element itself, not by the mouse.
    await page.evaluate(() => {
        const cards = [...document.querySelectorAll('#md-access button')].filter((b) => b.textContent.startsWith('Hidden tile'));
        cards[cards.length - 1].focus();
        cards[cards.length - 1].click();
    });
    await page.waitForTimeout(500);
    const second = await mirror();
    check('a press on the element turns the card, and the game does not pause', !second.buttons.includes('Resume') && second.news !== turned.news, second.news);
    console.log(`after two cards: ${second.news}`);

    await open('lang=zh-Hans');
    await until('Chinese', async () => (await mirror()).lang === 'zh-Hans');
    await page.waitForTimeout(400);
    await shot('5-chinese-menu');
    const words = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../src/locales/zh-Hans.json'), 'utf8'));
    for (const name of ['Settings', 'Video', 'Language']) {
        const word = words[name];
        await until(name, async () => (await mirror()).buttons.some((b) => b.startsWith(word)));
        await page.evaluate((word) => [...document.querySelectorAll('#md-access button')].find((b) => b.textContent.startsWith(word)).click(), word);
    }
    await until('the languages', async () => (await mirror()).buttons.includes('简体中文'));
    await page.waitForTimeout(300);
    await shot('6-chinese-settings');
    console.log(`settings: ${JSON.stringify((await mirror()).buttons)}`);
    await browser.close();
    process.exit(failed ? 1 : 0);
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
