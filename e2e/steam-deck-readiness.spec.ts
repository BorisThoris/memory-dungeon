import { expect, test, type Page } from '@playwright/test';
import { installFakePad, pressPad } from './fakeGamepad';
import { arrowPath, playTurn, readRun, settle, type Arrow } from './boardArrowWalk';
import {
    auditScreen,
    deckFindings,
    dpadGaps,
    PAD,
    padPress,
    padTo,
    spyOnSteamKeyboard,
    steamKeyboardRequests,
    type ScreenFindings
} from './deckAudit';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * Steam Deck Verified, everything a headless browser can check (`docs/steam/steam-deck-verified.md` has the
 * checklist this backs). The whole game is walked with a fake pad as the only input - no click, no key, no store
 * action from `page.evaluate` - at the Deck's 1280x800 panel and again at 1280x720 (Valve accepts either):
 *
 * - a whole run from a fresh profile: the intro, the menu, Choose Your Path, the setup sheet, floors by d-pad and A,
 *   a dock tool armed with A and cancelled with B, the pause menu (Menu), the Controls list (Y), the store stop
 *   after floor three (buy, Descend), the travel doors, a floor thrown away to the results screen, back to the menu;
 * - every meta screen from a returning player's menu: Collection, Codex, Profile, Inventory and each Settings category, left the way
 *   a Deck leaves it, with B; a Settings slider and the setup sheet's camp list changed with left and right;
 * - every text field asks for Steam's floating keyboard when A presses it.
 *
 * On each screen (`auditScreen`): every control the screen offers is reachable from the pad's focus by the d-pad,
 * each one shows a focus ring, no text is under Valve's 9 px (the house bar of 12 is reported too), no clipped
 * text, and no keyboard words ("press Escape", "arrow keys") in front of a controller player. Screenshots go to
 * DECK_SHOTS (default `test-results/steam-deck-readiness/`); look at them.
 */

const SHOTS_ROOT = process.env.DECK_SHOTS ?? 'test-results/steam-deck-readiness';

test.beforeEach(async ({ page }) => {
    // The record board answers with a record no run beats, so the claim dialog does not stand in the way.
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: Number.MAX_SAFE_INTEGER, at: '2026-10-11T00:00:00Z' } } })
    );
    deckFindings.length = 0;
    dpadGaps.length = 0;
});

const ARROW_BUTTON: Record<Arrow, number> = { ArrowUp: PAD.up, ArrowDown: PAD.down, ArrowLeft: PAD.left, ArrowRight: PAD.right };

/** Put the pad's focus on the board, by the d-pad. */
const padToBoard = async (page: Page): Promise<void> => {
    if ((await readRun(page)).boardFocused) return;
    await padTo(page, { testId: '^tile-board-application$' }, 'the board');
};

/**
 * Walk the board's cursor to a card with the d-pad and press A on it. False when the board moved under the walk.
 * On a loaded machine a tap can be read as a hold (the cursor runs on a card) or fall between two reads (nothing
 * turns), as `fakeGamepad.ts` explains, so the walk is checked before A and A is tried again if nothing turned.
 */
const padTurnCard = async (page: Page, targetId: string): Promise<boolean> => {
    const turned = async (before: number): Promise<boolean> => {
        const now = await readRun(page);
        return now.flipped.includes(targetId) || now.flipped.length !== before || now.status !== 'playing'
            || now.tiles.find((tile) => tile.id === targetId)?.state !== 'hidden';
    };
    for (let tries = 0; tries < 3; tries += 1) {
        for (let attempt = 0; attempt < 4; attempt += 1) {
            await padToBoard(page);
            const run = await readRun(page);
            if (run.status !== 'playing' || !run.pickable.includes(targetId)) return false;
            if ((run.focusedTileId ?? run.pickable[0]) === targetId) break;
            const path = arrowPath(run, targetId);
            if (!path) throw new Error(`no d-pad path to ${targetId} on floor ${run.level}`);
            for (const key of path) await pressPad(page, ARROW_BUTTON[key]);
        }
        const run = await readRun(page);
        if (!run.boardFocused) continue;
        const before = run.flipped.length;
        await pressPad(page, PAD.a);
        const deadline = Date.now() + 10_000;
        while (Date.now() < deadline) {
            if (await turned(before)) return true;
            await page.waitForTimeout(250);
        }
    }
    throw new Error(`A on ${targetId} turned nothing, three times`);
};

const readGold = (page: Page): Promise<number> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { runGold } = await import('/src/shared/run-store-rules.ts');
        return runGold(useAppStore.getState().run!);
    });

const readView = (page: Page): Promise<string> =>
    page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().view);

/** B until the main menu is back (an in-run meta screen, a dialog, the results). */
const backToMenu = async (page: Page): Promise<void> => {
    for (let press = 0; press < 4 && !(await mainMenuPlayButton(page).isVisible().catch(() => false)); press += 1) {
        await pressPad(page, PAD.b);
        await page.waitForTimeout(400);
    }
    await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 20_000 });
};

/** The menu's entry for a meta screen, by its name. */
const openFromMenu = async (page: Page, name: string): Promise<void> => {
    await padPress(page, { name: `^(?:[IVX]+)?${name}\\b` }, `the menu's ${name}`);
};

/** Every meta screen from the menu, audited, each left with B. */
const walkMetaScreens = async (page: Page, shots: string): Promise<void> => {
    for (const [name, region] of [
        ['Collection', 'Collection'],
        ['Codex', 'Codex'],
        ['Profile', 'Profile'],
        ['Inventory', 'Inventory']
    ] as const) {
        await openFromMenu(page, name);
        await expect(page.locator(`[role="region"][aria-label="${region}"]`)).toBeVisible({ timeout: 20_000 });
        await pressPad(page, PAD.down);
        await auditScreen(page, shots, name.toLowerCase());
        if (name === 'Codex') {
            // Its filter is a text field: A on it asks Steam for the floating keyboard.
            const asked = await steamKeyboardRequests(page);
            await padPress(page, { selector: '#codex-filter-query' }, 'the Codex filter');
            await expect.poll(() => steamKeyboardRequests(page), { message: 'A on the Codex filter asks for Steam\'s keyboard' }).toBeGreaterThan(asked);
        }
        await backToMenu(page);
    }

    await openFromMenu(page, 'Settings');
    const panel = page.getByTestId('settings-shell-panel');
    await expect(panel).toBeVisible({ timeout: 20_000 });
    await pressPad(page, PAD.down);
    // The label alone: each entry also carries a roman numeral, and "IV" + "Video" reads as "IVVideo".
    const categories = await panel.locator('nav button [class*="categoryLabel"]').allTextContents();
    expect(categories.length, 'Settings lists its categories').toBeGreaterThan(1);
    for (const raw of categories) {
        const category = raw.trim();
        await padPress(page, { name: `^(?:[IVX]+)?${category}$` }, `Settings' ${category}`);
        await page.waitForTimeout(300);
        await auditScreen(page, shots, `settings-${category.toLowerCase().replace(/\W+/gu, '-')}`);
        // A pane longer than the window is read to its end with the pad: down scrolls it before the focus leaves.
        const pane = panel.locator('[class*="contentScroll"]').first();
        const overflows = await pane.evaluate((el) => el.scrollHeight > el.clientHeight + 1).catch(() => false);
        if (overflows) {
            await pressPad(page, PAD.right);
            const atEnd = () => pane.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
            for (let push = 0; push < 30 && !(await atEnd()); push += 1) await pressPad(page, PAD.down);
            expect(await atEnd(), `the pad reads Settings' ${category} to its end`).toBe(true);
            await padTo(page, { name: `^(?:[IVX]+)?${category}$` }, `Settings' ${category}`);
        }
        const slider = panel.locator('input[type="range"]:enabled').first();
        if (await slider.count()) {
            // Left and right change a slider: a pad cannot drag one.
            const label = (await slider.getAttribute('aria-label')) ?? '';
            await padTo(page, { name: `^${label.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$` }, `the ${label} slider`);
            const before = await slider.inputValue();
            await pressPad(page, Number(before) > Number((await slider.getAttribute('min')) ?? 0) ? PAD.left : PAD.right);
            await expect.poll(() => slider.inputValue(), { message: `left/right changed ${label}` }).not.toBe(before);
        }
    }
    // The sliders left a draft: Save with A (B over a draft asks whether to drop it, and B again keeps it).
    await padPress(page, { name: '^Save$' }, 'Save');
    await expect(panel.getByRole('button', { name: 'Save', exact: true })).toBeDisabled({ timeout: 10_000 });
    await backToMenu(page);
};

const reportFindings = (findings: readonly ScreenFindings[]): void => {
    const lines = findings.map((f) =>
        [
            `${f.screen}:`,
            f.unreachable.length ? ` unreachable ${JSON.stringify(f.unreachable)}` : '',
            f.noRing.length ? ` no ring ${JSON.stringify(f.noRing)}` : '',
            f.underValve.length ? ` under 9px ${JSON.stringify(f.underValve)}` : '',
            f.underHouse.length ? ` under 12px ${f.underHouse.length}` : '',
            f.keyWords.length ? ` key words ${JSON.stringify(f.keyWords)}` : '',
            f.clipped.length ? ` clipped ${JSON.stringify(f.clipped)}` : '',
            f.overlapping.length ? ` overlapping ${JSON.stringify(f.overlapping)}` : '',
            f.stuckPanes.length ? ` panes a pad cannot scroll ${JSON.stringify(f.stuckPanes)}` : '',
            f.capped ? ' (walk capped)' : ''
        ].join('')
    );
    console.log(`[deck] findings\n${lines.join('\n')}\n[deck] d-pad gaps ${JSON.stringify(dpadGaps)}`);
    test.info().annotations.push({ type: 'deck-findings', description: lines.join('\n') });
};

/** The hard bar, checked at the end so one run reports every screen at once. */
const expectDeckClean = (findings: readonly ScreenFindings[]): void => {
    reportFindings(findings);
    for (const f of findings) {
        expect.soft(f.unreachable, `${f.screen}: controls the d-pad cannot reach`).toEqual([]);
        expect.soft(f.noRing, `${f.screen}: controls with no visible focus`).toEqual([]);
        expect.soft(f.underValve, `${f.screen}: text under Valve's 9 px`).toEqual([]);
        expect.soft(f.keyWords, `${f.screen}: keyboard words in front of a pad player`).toEqual([]);
        expect.soft(f.clipped, `${f.screen}: clipped text`).toEqual([]);
        expect.soft(f.overlapping, `${f.screen}: text run over or covered`).toEqual([]);
        expect.soft(f.stuckPanes, `${f.screen}: scrolling panes a pad cannot scroll`).toEqual([]);
    }
};

for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1280, height: 720 }
]) {
    const size = `${viewport.width}x${viewport.height}`;
    const shots = `${SHOTS_ROOT}/${size}`;

    test.describe(`Steam Deck readiness at ${size}, pad only`, () => {
        test.describe.configure({ retries: 0 });

        test('a whole run from a fresh profile', async ({ page }) => {
            test.setTimeout(3_600_000);
            await page.setViewportSize(viewport);
            await installFakePad(page);
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

            // A fresh profile: no save. The intro and the first-boot notes are put away with B.
            await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 180_000 });
            const play = mainMenuPlayButton(page);
            await expect
                .poll(
                    async () => {
                        if (await play.isVisible().catch(() => false)) {
                            // A first-boot note sheet holds the focus until it is put away.
                            if ((await page.locator('[aria-modal="true"]').count()) === 0) return true;
                        }
                        await pressPad(page, PAD.b);
                        return false;
                    },
                    { timeout: 180_000, intervals: [500, 1000, 2000] }
                )
                .toBe(true);
            await expect(page.locator('[data-e2e-menu-pointer="interactive"]')).toBeAttached({ timeout: 30_000 });
            await spyOnSteamKeyboard(page);
            await pressPad(page, PAD.down);
            await auditScreen(page, shots, 'menu');

            await padPress(page, { name: '^(?:[IVX]+)?Play' }, 'Play');
            await expect(page.getByRole('region', { name: /choose your path/i })).toBeVisible({ timeout: 30_000 });
            await pressPad(page, PAD.down);
            await auditScreen(page, shots, 'choose-your-path');

            // The shared-run key is a text field: A on it asks Steam for the floating keyboard.
            const sharedKey = page.getByTestId('choose-path-shared-run-key');
            if (await sharedKey.isVisible().catch(() => false)) {
                const asked = await steamKeyboardRequests(page);
                await padPress(page, { testId: '^choose-path-shared-run-key$' }, 'the shared-run key');
                await expect.poll(() => steamKeyboardRequests(page), { message: 'A on the shared-run key asks for Steam\'s keyboard' }).toBeGreaterThan(asked);
            }

            await padPress(page, { name: '^set up your run$' }, 'Set up your run');
            await page.waitForTimeout(800);
            await auditScreen(page, shots, 'setup-sheet');
            const camp = page.locator('select').filter({ has: page.locator('option') }).first();
            if (await camp.isVisible().catch(() => false)) {
                const label = (await camp.getAttribute('aria-label')) ?? '';
                await padTo(page, { name: `^${label}` }, 'the camp list');
                const before = await camp.inputValue();
                await pressPad(page, PAD.right);
                if ((await camp.inputValue()) === before) await pressPad(page, PAD.left);
                expect(await camp.inputValue(), 'left/right changed the camp list').not.toBe(before);
            }
            await padPress(page, { name: '^start run$' }, 'Start run');
            await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 180_000 });
            await expect(page.getByTestId('tile-board-frame')).toBeVisible({ timeout: 60_000 });
            await settle(page);
            await padToBoard(page);
            await auditScreen(page, shots, 'floor-1');

            // Menu pauses; the pause menu is audited and B resumes. Y opens Controls; B closes it.
            await pressPad(page, PAD.menu);
            await expect(page.getByTestId('game-pause-overlay')).toBeVisible({ timeout: 15_000 });
            await expect(page.getByTestId('game-pause-overlay').locator('[data-testid^="gamepad-glyph-"]').first()).toBeVisible();
            // It opens on Resume, so A straight away plays on (not on its scrolling body, which takes the focus at 720).
            await expect(page.getByTestId('game-pause-overlay').getByRole('button', { name: 'Resume', exact: true })).toBeFocused();
            await auditScreen(page, shots, 'pause');
            await pressPad(page, PAD.b);
            await expect(page.getByTestId('game-pause-overlay')).toHaveCount(0, { timeout: 15_000 });
            await pressPad(page, PAD.y);
            const controls = page.getByTestId('game-shortcuts-help-overlay');
            await expect(controls).toBeVisible({ timeout: 15_000 });
            await expect(controls.getByRole('heading', { name: 'Controller shortcuts' })).toBeVisible();
            await auditScreen(page, shots, 'controls');
            await pressPad(page, PAD.b);
            await expect(controls).toHaveCount(0, { timeout: 15_000 });
            // Controls opens from the pause menu: B there goes back to it, and B again resumes.
            if (await page.getByTestId('game-pause-overlay').isVisible().catch(() => false)) await pressPad(page, PAD.b);

            let toolArmed = false;
            let bought = false;
            let descended = false;
            let level = 1;
            let lastState = '';
            let sameState = 0;
            for (let step = 0; step < 400; step += 1) {
                const run = await settle(page);
                // A walk that stops moving says where it stands instead of running out the clock.
                const state = `${run.view}/${run.status} floor ${run.level} flipped ${run.flipped.join(',')} hidden ${run.tiles.filter((tile) => tile.state === 'hidden').length}`;
                sameState = state === lastState ? sameState + 1 : 0;
                if (state !== lastState) console.log(`[deck] run ${state}`);
                lastState = state;
                if (sameState >= 12) {
                    await page.screenshot({ path: `${shots}/stuck.png` });
                    throw new Error(`the pad walk stopped moving at ${state}`);
                }
                if (run.view === 'gameOver' || run.status === 'gameOver') {
                    if (!descended) throw new Error(`the run ended on floor ${run.level} before the store stop`);
                    break;
                }
                if (run.level !== level) level = run.level;
                if (run.status === 'levelComplete') {
                    const store = page.getByTestId('store-sheet');
                    const doors = page.getByTestId('realm-travel');
                    if (await store.isVisible().catch(() => false)) {
                        if (!bought) {
                            await pressPad(page, PAD.down);
                            await auditScreen(page, shots, 'store');
                            const gold = await readGold(page);
                            expect(await store.locator('[data-testid^="store-buy-"]:enabled').count(), `something to buy with ${gold} gold`).toBeGreaterThan(0);
                            await padPress(page, { testId: '^store-buy-' }, 'a store item');
                            // A minute: at a load of 35 the buy landed (its status line said so) after 15 s had passed.
                            await expect.poll(() => readGold(page), { timeout: 60_000, message: 'A on Buy spent gold' }).toBeLessThan(gold);
                            bought = true;
                        }
                        await padPress(page, { name: 'descend' }, 'Descend');
                        await expect(store, 'A on Descend closes the store').toBeHidden({ timeout: 15_000 });
                        descended = true;
                        continue;
                    }
                    if (await doors.isVisible().catch(() => false)) {
                        if (!deckFindings.some((f) => f.screen === 'travel-doors')) {
                            await pressPad(page, PAD.down);
                            await auditScreen(page, shots, 'travel-doors');
                        }
                        await padPress(page, { testId: '^realm-door-\\d$' }, 'a travel door');
                        await page.waitForTimeout(600);
                        continue;
                    }
                    await page.waitForTimeout(400);
                    continue;
                }
                if (run.status !== 'playing') {
                    await page.waitForTimeout(300);
                    continue;
                }
                // A tool armed on the dock with A, its line read with the pad in hand, and B cancels it.
                if (!toolArmed && run.flipped.length === 0) {
                    const armable = page.locator('[data-testid^="tool-"][aria-pressed]:enabled').first();
                    if (await armable.count()) {
                        const testId = (await armable.getAttribute('data-testid'))!;
                        await padPress(page, { testId: `^${testId}$` }, testId);
                        await expect(page.getByTestId(testId)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
                        await auditScreen(page, shots, `armed-${testId}`);
                        await pressPad(page, PAD.b);
                        await expect(page.getByTestId(testId), 'B cancels an armed tool').toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });
                        toolArmed = true;
                        continue;
                    }
                }
                await playTurn(page, descended && level > 3, padTurnCard);
            }

            await expect.poll(async () => (await readRun(page)).status ?? (await readRun(page)).view, { timeout: 60_000 }).toMatch(/gameOver/u);
            await expect(page.getByRole('button', { name: /^results/i })).toBeVisible({ timeout: 60_000 });
            await padPress(page, { name: '^results' }, 'Results');
            await expect(page.getByTestId('game-over-end-reason')).toBeVisible({ timeout: 30_000 });
            await pressPad(page, PAD.down);
            await auditScreen(page, shots, 'results');
            await backToMenu(page);
            expect(await readView(page)).toBe('menu');

            expect(bought, 'something was bought at the store stop with A').toBe(true);
            expect(descended, 'Descend was pressed with A').toBe(true);
            expect(errors).toEqual([]);
            expectDeckClean(deckFindings);
        });

        test('every meta screen from the menu, a returning player', async ({ page }) => {
            test.setTimeout(900_000);
            await page.setViewportSize(viewport);
            await installFakePad(page);
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
            await gotoWithSave(page, buildVisualSaveJson(true));
            await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 60_000 });
            await spyOnSteamKeyboard(page);
            await pressPad(page, PAD.down);
            await walkMetaScreens(page, `${shots}/meta`);
            expect(errors).toEqual([]);
            expectDeckClean(deckFindings);
        });
    });
}
