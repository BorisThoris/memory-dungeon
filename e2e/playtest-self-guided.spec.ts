import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { expectGameplayReady, openRunMenuItem } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSaveAndQuery, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * The self-guided playtest (ST-8, `src/shared/playtest-answers.ts`): a tester opens the normal build with `?playtest=1`
 * and plays alone; the game asks the kit's questions at the moments a facilitator would. This walks it from the menu:
 * the welcome, R6 after each floor clear while a relic is held, R4 at the first stop before the shelf, the run's end,
 * Play again, R8 and ST-8 over the new run before its board (its memorize clock held), and Settings' report and
 * "End playtest". Screenshots of every dialog land in `test-results/playtest-self-guided/<size>/`.
 */

test.beforeEach(async ({ page }) => {
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: Number.MAX_SAFE_INTEGER, at: '2026-10-11T00:00:00Z' } } })
    );
});

interface Snapshot {
    view: string;
    status: string | null;
    level: number;
    flipped: { id: string; k: string }[];
    hidden: { id: string; k: string }[];
    blocked: string | null;
}

const snapshot = (page: Page): Promise<Snapshot> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { view, run } = useAppStore.getState();
        return {
            view,
            status: run?.status ?? null,
            level: run?.board?.level ?? 0,
            flipped: (run?.board?.tiles ?? []).filter((tile) => run?.board?.flippedTileIds.includes(tile.id)).map((tile) => ({ id: tile.id, k: tile.pairKey })),
            blocked: run?.stickyBlockIndex != null ? run.board?.tiles[run.stickyBlockIndex]?.id ?? null : null,
            hidden: (run?.board?.tiles ?? [])
                .filter((tile) => tile.state === 'hidden' && !tile.pairKey.startsWith('__') && !((tile.frost ?? 0) > 0) && tile.vined !== true)
                .map((tile) => ({ id: tile.id, k: tile.pairKey }))
        };
    });

const press = (page: Page, ids: string[]) =>
    page.evaluate(async (tileIds) => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        for (const id of tileIds) useAppStore.getState().pressTile(id);
    }, ids);

const playerStats = (page: Page): Promise<Record<string, unknown>> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        return JSON.parse(JSON.stringify(useAppStore.getState().saveData.playerStats ?? {}));
    });

/** One turn by a careful (`match`) or a sloppy player; false when the board is not taking turns. */
const playTurn = async (page: Page, match: boolean): Promise<boolean> => {
    const s = await snapshot(page);
    if (s.status !== 'playing') return false;
    const open = s.flipped[0];
    if (open && s.flipped.length === 1) {
        const pair = s.hidden.find((tile) => tile.k === open.k);
        const wrong = s.hidden.find((tile) => tile.k !== open.k);
        const second = match ? pair ?? wrong : wrong ?? pair;
        if (second) await press(page, [second.id]);
        return true;
    }
    if (s.flipped.length > 0) return false;
    const first = s.hidden.find((tile) => tile.id !== s.blocked);
    if (!first) return false;
    const partner = s.hidden.find((tile) => tile.k === first.k && tile.id !== first.id);
    const wrong = s.hidden.find((tile) => tile.k !== first.k);
    const second = match ? partner ?? wrong : wrong ?? partner;
    if (second) await press(page, [first.id, second.id]);
    return true;
};

/** The dialog's actions and its top edge sit inside the window: nothing a tester must press is off screen. */
const expectDialogFits = async (page: Page, dialog: Locator): Promise<void> => {
    const viewport = page.viewportSize()!;
    const box = await dialog.boundingBox();
    expect(box, 'the dialog has a box').not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    const buttons = dialog.getByTestId('overlay-modal-actions').getByRole('button');
    for (let i = 0; i < (await buttons.count()); i += 1) {
        const button = buttons.nth(i);
        await button.scrollIntoViewIfNeeded();
        const b = await button.boundingBox();
        expect(b, 'an action has a box').not.toBeNull();
        expect(b!.y).toBeGreaterThanOrEqual(-1);
        expect(b!.y + b!.height).toBeLessThanOrEqual(viewport.height + 1);
        expect(b!.x + b!.width).toBeLessThanOrEqual(viewport.width + 1);
    }
    const scroller = await dialog.evaluate((node) => node.scrollWidth - node.clientWidth);
    expect(scroller, 'no sideways scroll in the dialog').toBeLessThanOrEqual(1);
};

/** The menu's own dialog stands over Play, so the shared intro helper (which waits for Play) cannot be used: skip the intro until `dialog` shows. */
const skipIntroUntil = async (page: Page, dialog: Locator): Promise<void> => {
    const intro = page.getByRole('dialog', { name: /startup relic intro/i });
    await expect
        .poll(
            async () => {
                if (await intro.isVisible().catch(() => false)) await intro.press('Escape', { timeout: 2_000 }).catch(() => {});
                return dialog.isVisible().catch(() => false);
            },
            { timeout: 120_000, intervals: [1_000] }
        )
        .toBe(true);
};

const SIZES = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'phone', width: 390, height: 844 }
] as const;

for (const size of SIZES) {
    test(`a tester plays the self-guided playtest from ?playtest=1 (${size.name})`, async ({ page, context }) => {
        test.setTimeout(900_000);
        await page.setViewportSize({ width: size.width, height: size.height });
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
        const dir = `test-results/playtest-self-guided/${size.name}`;
        mkdirSync(dir, { recursive: true });
        const shot = (name: string) => page.screenshot({ path: `${dir}/${name}.png` });

        // The welcome, once the intro has gone; the mode is on and the corner tag says so.
        await gotoWithSaveAndQuery(page, buildVisualSaveJson(true), 'playtest=1');
        const welcome = page.getByTestId('playtest-welcome');
        await skipIntroUntil(page, welcome);
        await expect(welcome).toContainText(/no wrong answers/i);
        await expect(welcome).toContainText(/nothing leaves this device/i);
        await expect(welcome).toContainText(/copy playtest report/i);
        // Floor questions start once a relic is carried, and the welcome says so.
        await expect(welcome).toContainText(/once you carry a relic/i);
        await expectDialogFits(page, welcome);
        await shot('01-welcome');
        // Testers mash Escape through the startup intro: it must not close the welcome unread.
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        await expect(welcome).toBeVisible();
        await welcome.getByRole('button', { name: 'Start playing' }).click();
        await expect(welcome).toBeHidden();
        await expect(page.getByTestId('playtest-tag')).toBeVisible();
        expect((await playerStats(page)).playtestMode, 'the mode is on in the save').toBeTruthy();

        // A normal-pace run, holding the relic a player would buy, so R6 is asked from the first clear.
        await mainMenuPlayButton(page).click({ force: true });
        await page.getByRole('button', { name: 'Start run', exact: true }).click();
        await expectGameplayReady(page);
        // In a run the tag sits beside the floor on the run bar, like the test pace's.
        await expect(page.getByTestId('hud-playtest')).toBeVisible();
        await expect(page.getByTestId('playtest-tag')).toBeHidden();
        // A word on both: the full one on a desktop, a short readable one on a phone (a touch screen shows no tooltip).
        await expect(page.getByTestId('hud-playtest')).toHaveText(size.name === 'phone' ? /^test$/i : /^playtest$/i);
        await shot('02-run-with-tag');
        await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const run = useAppStore.getState().run!;
            useAppStore.setState({ run: { ...run, relics: [...(run.relics ?? []), 'tallow_candle'] } });
        });

        // Three floors played carefully: R6 after each, R4 and the shelf at the stop after the third.
        const floorQuestion = page.getByTestId('playtest-floor-question');
        const prediction = page.getByTestId('playtest-prediction');
        const store = page.getByTestId('store-sheet');
        const floorsAnswered: number[] = [];
        let predicted = 0;
        const pricesAsked = new Map<string, string>();
        for (let step = 0; step < 600 && !(await store.isVisible().catch(() => false)); step += 1) {
            if (await floorQuestion.isVisible().catch(() => false)) {
                const floor = (await snapshot(page)).level;
                await expect(floorQuestion).toContainText('Did any of your relics do something on that floor?');
                // Every held relic is a plain choice: nothing marks the one that fired.
                await expect(floorQuestion.getByTestId('playtest-floor-relic-tallow_candle')).toBeVisible();
                if (floorsAnswered.length === 0) {
                    await expectDialogFits(page, floorQuestion);
                    // "No answer" is a deliberate Skip, not only an empty Continue.
                    await expect(floorQuestion.getByRole('button', { name: 'Skip' })).toBeVisible();
                    await floorQuestion.getByTestId('playtest-floor-relic-tallow_candle').check();
                    await floorQuestion.getByTestId('playtest-floor-text').fill('The candle lit the cards next to my match.');
                    await shot('03-floor-question');
                } else {
                    await floorQuestion.getByTestId('playtest-floor-none').check();
                }
                await floorQuestion.getByRole('button', { name: 'Continue' }).click();
                await expect(floorQuestion).toBeHidden();
                floorsAnswered.push(floor);
                continue;
            }
            if (await prediction.isVisible().catch(() => false)) {
                await expect(prediction).toContainText('In your own words: when would this kick in, and what would you notice in play?');
                // The card says whose relics these are and what the shelf will charge (checked against the shelf below).
                await expect(prediction.getByTestId('playtest-prediction-lead')).toHaveText(
                    'The store is selling these relics at this stop. Before you see the shelf, tell us what you think each one does.'
                );
                const relicCard = prediction.locator('[data-testid^="playtest-prediction-relic-"]');
                const relicId = ((await relicCard.getAttribute('data-testid')) ?? '').replace('playtest-prediction-relic-', '');
                const priceTag = prediction.getByTestId(`playtest-prediction-price-${relicId}`);
                await expect(priceTag).toHaveText(/^\d+ gold$/);
                pricesAsked.set(relicId, (await priceTag.textContent()) ?? '');
                if (predicted === 0) {
                    await expectDialogFits(page, prediction);
                    await expect(prediction.getByRole('button', { name: 'Save' })).toBeDisabled();
                    await prediction.getByTestId('playtest-prediction-text').fill('It makes the next match worth more gold.');
                    await expect(prediction.getByRole('button', { name: 'Save' })).toBeEnabled();
                    await shot('04-prediction');
                    if (size.name === 'phone') {
                        // The smallest phone the game supports: the card, its price and both actions still fit.
                        await page.setViewportSize({ width: 360, height: 640 });
                        await expectDialogFits(page, prediction);
                        await shot('04-prediction-360');
                        await page.setViewportSize({ width: size.width, height: size.height });
                    }
                    await prediction.getByRole('button', { name: 'Save' }).click();
                } else {
                    await prediction.getByRole('button', { name: 'Skip' }).click();
                }
                predicted += 1;
                continue;
            }
            if (!(await playTurn(page, true))) await page.waitForTimeout(250);
            else await page.waitForTimeout(350);
        }
        await expect(store, 'the first stop opened').toBeVisible();
        expect(floorsAnswered.slice(0, 3)).toEqual([1, 2, 3]);
        expect(predicted, 'every new relic on the shelf was asked about').toBeGreaterThan(0);
        await shot('05-store-after-predictions');
        for (const [id, tag] of pricesAsked) {
            // A relic bought or rerolled away is not on the shelf any more; the ones still there carry the price the card showed.
            const shelfPrice = store.getByTestId(`store-price-${id}`);
            if (await shelfPrice.isVisible().catch(() => false)) await expect(shelfPrice).toHaveText(tag);
        }
        const afterStop = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const { run, saveData } = useAppStore.getState();
            return {
                floors: (run as unknown as { playtestFloorAnswers?: unknown[] }).playtestFloorAnswers ?? [],
                predictions: (saveData.playerStats as unknown as { playtestPredictions?: { id: string; said: string; skipped?: boolean; floor: number }[] }).playtestPredictions ?? []
            };
        });
        expect(afterStop.floors).toEqual([
            { floor: 1, named: ['tallow_candle'], none: false, said: 'The candle lit the cards next to my match.' },
            { floor: 2, named: [], none: true },
            { floor: 3, named: [], none: true }
        ]);
        expect(afterStop.predictions).toHaveLength(predicted);
        expect(afterStop.predictions[0]).toMatchObject({ said: 'It makes the next match worth more gold.', floor: 3 });
        expect(afterStop.predictions.slice(1).every((entry) => entry.skipped === true)).toBe(true);
        await store.getByTestId('store-descend').click();
        const leaveAnyway = page.getByTestId('store-leave-anyway');
        if (await leaveAnyway.isVisible().catch(() => false)) await leaveAnyway.click();

        // Floor 4 played badly until the bank runs dry: the run ends.
        for (let step = 0; step < 400; step += 1) {
            const s = await snapshot(page);
            if (s.view === 'gameOver' || s.status === 'gameOver') break;
            if (await floorQuestion.isVisible().catch(() => false)) {
                await floorQuestion.getByRole('button', { name: 'Continue' }).click();
                continue;
            }
            if (!(await playTurn(page, false))) await page.waitForTimeout(250);
            else await page.waitForTimeout(450);
        }
        const results = page.getByRole('button', { name: /^results/i });
        await expect(results).toBeVisible({ timeout: 30_000 });
        // R8 waits: nothing is asked on the results screen.
        await expect(page.getByTestId('playtest-run-end-ratings')).toBeHidden();
        await results.click();
        await expect(page.getByTestId('game-over-end-reason')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('playtest-run-end-ratings')).toBeHidden();
        await page.getByTestId('game-over-play-again').click();

        // Play again is recorded first; then R8 over the new run, whose board and memorize clock wait behind it.
        await expect
            .poll(async () => ((await playerStats(page)).replayRecord as { replays?: number } | undefined)?.replays ?? 0, { timeout: 30_000 })
            .toBe(1);
        const ratings = page.getByTestId('playtest-run-end-ratings');
        await expect(ratings).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(8_000);
        const held = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const { getMemorizeClock } = await import('/src/renderer/store/memorizeClock.ts');
            const { view, run } = useAppStore.getState();
            return { view, status: run?.status ?? null, clock: getMemorizeClock(), board: document.querySelector('[data-testid="tile-board-frame"]') !== null };
        });
        expect(held).toEqual({ view: 'playing', status: 'memorize', clock: null, board: false });
        await expectDialogFits(page, ratings);
        await ratings.getByTestId('playtest-fun-tallow_candle-4').check({ force: true });
        await ratings.getByTestId('playtest-power-tallow_candle-2').check({ force: true });
        await shot('06-run-end-ratings');
        // Skip on the ratings page goes on to the question that matters most, keeping the ratings picked.
        await ratings.getByRole('button', { name: 'Skip' }).click();
        const built = page.getByTestId('playtest-run-end-built');
        await expect(built).toBeVisible();
        await built.getByTestId('playtest-built-relic').selectOption('tallow_candle');
        await built.getByTestId('playtest-built-why').fill('It lit up the neighbours, so I matched in clusters.');
        await expectDialogFits(page, built);
        await shot('07-run-end-built');
        await built.getByRole('button', { name: 'Save' }).click();
        await expect(built).toBeHidden();
        const records = ((await playerStats(page)).playtestRuns ?? []) as { endedAtMs: number; answers?: unknown }[];
        expect(records).toHaveLength(1);
        expect(records[0]!.answers).toMatchObject({
            floors: [
                { floor: 1, named: ['tallow_candle'], none: false },
                { floor: 2, named: [], none: true },
                { floor: 3, named: [], none: true }
            ],
            ratings: [{ id: 'tallow_candle', fun: 4, power: 2 }],
            builtAround: { id: 'tallow_candle', why: 'It lit up the neighbours, so I matched in clusters.' }
        });
        // The new run's board arrives now.
        await expectGameplayReady(page);
        if (size.name === 'phone') {
            // The short tag fits the compact run bar on the smallest phone too.
            await page.setViewportSize({ width: 360, height: 640 });
            await page.waitForTimeout(1_000);
            const tag = page.getByTestId('hud-playtest');
            await expect(tag).toBeVisible();
            await expect(tag).toHaveText(/^test$/i);
            const box = (await tag.boundingBox())!;
            expect(box.x, 'the tag starts on screen').toBeGreaterThanOrEqual(0);
            expect(box.x + box.width, 'the tag ends on screen').toBeLessThanOrEqual(360);
            expect(box.height, 'the tag stays on one line').toBeLessThan(30);
            await shot('07b-run-tag-360x640');
            await page.setViewportSize({ width: size.width, height: size.height });
            await page.waitForTimeout(500);
        }

        // Settings, About, Move progress: the report, and "End playtest" beside it.
        await openRunMenuItem(page, 'settings');
        const categoryMenu = page.getByTestId('settings-category-menu');
        if (await categoryMenu.isVisible().catch(() => false)) await categoryMenu.selectOption('about');
        else await page.getByRole('button', { name: 'About', exact: true }).click();
        const subsections = page.getByTestId('settings-subsection-nav');
        if (await subsections.isVisible().catch(() => false)) await subsections.getByRole('button', { name: 'Move progress', exact: true }).click();
        await expect(page.getByTestId('settings-playtest-on')).toBeVisible();
        const copy = page.getByTestId('settings-playtest-report-copy');
        await copy.scrollIntoViewIfNeeded();
        await copy.click();
        const box = page.getByTestId('settings-playtest-report-text');
        await expect(box).toBeVisible();
        // The "Copied" status is brought into view, so the press is seen to have worked on a phone too.
        await expect(page.getByTestId('settings-playtest-report-status')).toBeInViewport();
        await shot('07c-report-copied');
        const text = await box.inputValue();
        console.log(`[playtest-self-guided] report:\n${text}`);
        expect(text).toContain('R13 runs started again: 1 of 1');
        // The answers are in the report the tester sends (`playtest-report.ts`).
        expect(text).toContain('Self-guided playtest on since');
        expect(text).toContain('R4 predictions (score each right / half / wrong):');
        expect(text).toContain('(stop on floor 3): "It makes the next match worth more gold."');
        expect(text).toMatch(/F1: said Tallow Candle \("The candle lit the cards next to my match\."\) \| fired \S/u);
        expect(text).toContain('R8 ratings: Tallow Candle fun 4 power 2');
        expect(text).toContain('Built around: Tallow Candle - "It lit up the neighbours, so I matched in clusters."');
        const clipboard = await page.evaluate(() => navigator.clipboard.readText());
        expect(clipboard).toBe(text);
        // "Save report as a file": the same report as a dated .txt download, matching the text shown.
        const save = page.getByTestId('settings-playtest-report-save');
        await save.scrollIntoViewIfNeeded();
        const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
        expect(download.suggestedFilename()).toMatch(/^memory-dungeon-playtest-report-\d{4}-\d{2}-\d{2}\.txt$/u);
        expect(readFileSync(await download.path(), 'utf8')).toBe(await box.inputValue());
        const end = page.getByTestId('settings-playtest-end');
        await end.scrollIntoViewIfNeeded();
        await shot('08-settings-end-playtest');
        await end.click();
        const confirm = page.getByTestId('settings-playtest-end-modal');
        await expect(confirm).toBeVisible();
        await confirm.scrollIntoViewIfNeeded();
        await shot('09-end-confirm');
        await confirm.getByRole('button', { name: 'End playtest' }).click();
        await expect(page.getByTestId('settings-playtest-ended')).toBeVisible();
        await expect(page.getByTestId('playtest-tag')).toBeHidden();
        expect((await playerStats(page)).playtestMode, 'the mode is off').toBeFalsy();
        expect(errors).toEqual([]);
    });
}

test('the playtest asks for the normal build on the test pace', async ({ page }) => {
    test.setTimeout(180_000);
    mkdirSync('test-results/playtest-self-guided', { recursive: true });
    await gotoWithSaveAndQuery(page, buildVisualSaveJson(true), 'playtest=1&pace=fast');
    const notice = page.getByTestId('playtest-needs-normal-build');
    await skipIntroUntil(page, notice);
    await page.screenshot({ path: 'test-results/playtest-self-guided/10-needs-normal-build.png' });
    await notice.getByRole('button', { name: 'OK' }).click();
    await expect(notice).toBeHidden();
    await expect(page.getByTestId('playtest-tag')).toBeHidden();
    const mode = await page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        return (useAppStore.getState().saveData.playerStats as unknown as { playtestMode?: unknown }).playtestMode ?? null;
    });
    expect(mode).toBeNull();
});

/**
 * What the corner tag covers: every painted text run and control under its box, found by hit-testing so a line
 * clipped out of view by its scroller does not count. Empty is the pass.
 */
const coveredByTag = (page: Page): Promise<string[]> =>
    page.getByTestId('playtest-tag').evaluate((tag) => {
        const box = tag.getBoundingClientRect();
        const hits = new Set<string>();
        const painted = (node: Element, x: number, y: number): boolean => document.elementsFromPoint(x, y).some((hit) => hit === node || node.contains(hit));
        const check = (rect: DOMRect, owner: Element, label: string): void => {
            const left = Math.max(rect.left, box.left);
            const right = Math.min(rect.right, box.right);
            const top = Math.max(rect.top, box.top);
            const bottom = Math.min(rect.bottom, box.bottom);
            if (right - left < 1 || bottom - top < 1) return;
            if (painted(owner, (left + right) / 2, (top + bottom) / 2)) hits.add(label);
        };
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const owner = node.parentElement;
            if (!owner || tag.contains(owner) || !node.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of Array.from(range.getClientRects())) check(rect, owner, `text "${node.textContent.trim().slice(0, 40)}"`);
        }
        for (const control of Array.from(document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]'))) {
            check(control.getBoundingClientRect(), control, `${control.tagName.toLowerCase()} "${(control.textContent ?? '').trim().slice(0, 40)}"`);
        }
        return [...hits];
    });

/** How much of the report box shows: its box cut to its scroller and to everything above the settings footer. */
const reportShownHeight = (page: Page): Promise<number> =>
    page.getByTestId('settings-playtest-report-text').evaluate((box) => {
        let top = box.getBoundingClientRect().top;
        let bottom = box.getBoundingClientRect().bottom;
        for (let node = box.parentElement; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (/(auto|scroll|hidden)/u.test(style.overflowY)) {
                const r = node.getBoundingClientRect();
                top = Math.max(top, r.top);
                bottom = Math.min(bottom, r.bottom);
            }
        }
        const footer = document.querySelector('[data-testid="settings-shell-footer"]');
        if (footer) bottom = Math.min(bottom, footer.getBoundingClientRect().top);
        return Math.max(0, Math.min(bottom, window.innerHeight) - top);
    });

const FIT_SIZES = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'phone', width: 390, height: 844 },
    { name: 'small-phone', width: 360, height: 640 },
    { name: 'tablet', width: 600, height: 792 }
] as const;

for (const size of FIT_SIZES) {
    test(`a first boot of the playtest asks once and its tag covers nothing (${size.name})`, async ({ page, context }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width: size.width, height: size.height });
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        const dir = `test-results/playtest-self-guided/fit-${size.name}`;
        mkdirSync(dir, { recursive: true });
        const shot = (name: string) => page.screenshot({ path: `${dir}/${name}.png` });

        // A new player with Reduce Motion off: the welcome carries the flashing-light note, so the menu has no second one.
        await gotoWithSaveAndQuery(page, buildVisualSaveJson(false, false), 'playtest=1');
        const welcome = page.getByTestId('playtest-welcome');
        await skipIntroUntil(page, welcome);
        await expect(welcome.getByTestId('playtest-welcome-flashing')).toContainText('Reduce Motion stops the flashing');
        await expect(welcome.getByRole('button', { name: 'Turn on Reduce Motion' })).toBeVisible();
        await expectDialogFits(page, welcome);
        await expect(welcome.getByRole('button', { name: 'Start playing' }), 'Start playing has the focus, not the switch').toBeFocused();
        await shot('01-welcome');
        await welcome.getByRole('button', { name: 'Start playing' }).click();
        await expect(welcome).toBeHidden();
        await expect(page.getByTestId('flashing-lights-notice')).toBeHidden();
        // Nor does the note on the helps for a weaker memory follow it this boot (`memoryHelpNote.ts`).
        await expect(page.getByTestId('memory-help-note')).toBeHidden();
        const tag = page.getByTestId('playtest-tag');
        await expect(tag).toBeVisible();
        await page.waitForTimeout(500);
        expect(await coveredByTag(page), 'the tag covers nothing on the menu').toEqual([]);
        await shot('02-menu');
        // The screens the menu opens keep something in every corner and along the top: the tag leaves them.
        for (const open of ['openModeSelect', 'openCollection', 'openProfile', 'openInventoryFromMenu', 'openCodexFromMenu'] as const) {
            await page.evaluate(async (action) => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                useAppStore.getState()[action]();
            }, open);
            await expect(tag, `no tag after ${open}`).toBeHidden();
            await page.evaluate(async () => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                useAppStore.getState().goToMenu();
            });
            await page.waitForTimeout(300);
        }

        // Settings > About > Move progress, the report copied: the tag clear of Back and Save, the box readable.
        await page.getByTestId('main-menu-secondary-actions').getByRole('button', { name: /Settings/ }).click();
        const categoryMenu = page.getByTestId('settings-category-menu');
        if (await categoryMenu.isVisible().catch(() => false)) await categoryMenu.selectOption('about');
        else await page.getByRole('button', { name: 'About', exact: true }).click();
        await page.waitForTimeout(300);
        expect(await coveredByTag(page), 'the tag covers nothing in About').toEqual([]);
        await shot('03-about');
        const subsections = page.getByTestId('settings-subsection-nav');
        if (await subsections.isVisible().catch(() => false)) await subsections.getByRole('button', { name: 'Move progress', exact: true }).click();
        const copy = page.getByTestId('settings-playtest-report-copy');
        await copy.scrollIntoViewIfNeeded();
        await copy.click();
        await expect(page.getByTestId('settings-playtest-report-status')).toBeInViewport();
        await page.waitForTimeout(500);
        const lineHeight = await page.getByTestId('settings-playtest-report-text').evaluate((box) => Number.parseFloat(getComputedStyle(box).lineHeight));
        expect(await reportShownHeight(page), 'at least six lines of the report show').toBeGreaterThanOrEqual(lineHeight * 6);
        expect(await coveredByTag(page), 'the tag covers nothing on Move progress').toEqual([]);
        await shot('04-report-copied');
    });
}

for (const size of FIT_SIZES) {
    test(`the Gambit hint keeps clear of the run bar (${size.name})`, async ({ page }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width: size.width, height: size.height });
        const dir = `test-results/playtest-self-guided/fit-${size.name}`;
        mkdirSync(dir, { recursive: true });
        await gotoWithSaveAndQuery(page, buildVisualSaveJson(true), 'hallRoom=gambit');
        await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 150_000 });
        await expect.poll(async () => (await snapshot(page)).status, { timeout: 30_000 }).toBe('playing');
        // Headless WebGL is slow: the miss is held long enough to look at.
        await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const run = useAppStore.getState().run!;
            useAppStore.setState({ run: { ...run, resolveDelayMultiplier: 20 } });
        });
        await press(page, ['a-1', 'b-1']);
        const hint = page.getByTestId('gambit-opportunity-hint');
        await expect(hint).toBeVisible({ timeout: 30_000 });
        const hintBox = (await hint.boundingBox())!;
        const hudBox = (await page.getByTestId('game-hud').boundingBox())!;
        await page.screenshot({ path: `${dir}/05-gambit-hint.png` });
        expect(hintBox.y, 'the hint starts below the run bar').toBeGreaterThanOrEqual(hudBox.y + hudBox.height - 1);
        expect(hintBox.y + hintBox.height, 'the hint ends on screen').toBeLessThanOrEqual(size.height);
    });
}

for (const size of FIT_SIZES) {
    test(`the report shows in Settings opened from the run's pause menu (${size.name})`, async ({ page, context }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width: size.width, height: size.height });
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        const dir = `test-results/playtest-self-guided/fit-${size.name}`;
        mkdirSync(dir, { recursive: true });
        await gotoWithSaveAndQuery(page, buildVisualSaveJson(true), 'playtest=1');
        const welcome = page.getByTestId('playtest-welcome');
        await skipIntroUntil(page, welcome);
        await welcome.getByRole('button', { name: 'Start playing' }).click();
        await mainMenuPlayButton(page).click({ force: true });
        await page.getByRole('button', { name: 'Start run', exact: true }).click();
        await expectGameplayReady(page);
        await openRunMenuItem(page, 'settings');
        const categoryMenu = page.getByTestId('settings-category-menu');
        if (await categoryMenu.isVisible().catch(() => false)) await categoryMenu.selectOption('about');
        else await page.getByRole('button', { name: 'About', exact: true }).click();
        const subsections = page.getByTestId('settings-subsection-nav');
        if (await subsections.isVisible().catch(() => false)) await subsections.getByRole('button', { name: 'Move progress', exact: true }).click();
        const copy = page.getByTestId('settings-playtest-report-copy');
        await copy.scrollIntoViewIfNeeded();
        await copy.click();
        await expect(page.getByTestId('settings-playtest-report-status')).toBeInViewport();
        await page.waitForTimeout(500);
        const lineHeight = await page.getByTestId('settings-playtest-report-text').evaluate((box) => Number.parseFloat(getComputedStyle(box).lineHeight));
        const shown = await reportShownHeight(page);
        await page.screenshot({ path: `${dir}/06-inrun-report-copied.png` });
        expect(shown, 'at least six lines of the report show in the in-run Settings').toBeGreaterThanOrEqual(lineHeight * 6);
    });
}
