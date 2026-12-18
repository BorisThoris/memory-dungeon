import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { arrowPath, playTurn, readRun, settle } from './boardArrowWalk';

/**
 * Keyboard only (Steam's "Keyboard Only Option", `docs/steam/steam-store-page.md`): a whole run from a
 * fresh profile with nothing but keys. Tab and Shift+Tab walk to a control, Enter presses it, the
 * arrows walk the board and Enter turns the card under them, a digit plays a dock tool, Escape skips
 * the intro. No click, no mouse, no store action from `page.evaluate`.
 *
 * What the test reads (never writes): the run's truth from the store, so the player is a deliberate
 * matcher who knows where every partner lies, and which element holds focus and which card the arrows
 * stand on (`data-focused-tile-id`), the two things a sighted keyboard player sees as the focus ring.
 *
 * The route: the intro, the menu's Play, Choose Your Path, the setup sheet, Start run; floors one to
 * three matched by keyboard with a tool played on floor one; the store stop after floor three, where
 * the player buys something and presses Descend; the travel doors; then floor four is thrown away
 * miss by miss until the bank is empty, and the results screen is reached by keyboard.
 * Screenshots: `test-results/keyboard-only/`.
 */

const SHOTS = 'test-results/keyboard-only';

test.beforeEach(async ({ page }) => {
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: Number.MAX_SAFE_INTEGER, at: '2026-10-11T00:00:00Z' } } })
    );
});

interface Focus {
    readonly tag: string;
    readonly testId: string;
    readonly name: string;
    readonly disabled: boolean;
}

const readFocus = (page: Page): Promise<Focus> =>
    page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        return {
            tag: active?.tagName ?? '',
            testId: active?.getAttribute('data-testid') ?? '',
            name: (active?.getAttribute('aria-label') ?? active?.textContent ?? '').replace(/\s+/gu, ' ').trim().slice(0, 80),
            disabled: active instanceof HTMLButtonElement ? active.disabled : false
        };
    });

/**
 * Press Tab (or Shift+Tab) until the focused element is the one wanted, as a keyboard player walks a
 * screen. Fails naming every stop it passed, which is the bug report when a control cannot be reached.
 */
const tabTo = async (page: Page, wanted: (focus: Focus) => boolean, what: string, { max = 80, backwards = false } = {}): Promise<Focus> => {
    const passed: string[] = [];
    let focus = await readFocus(page);
    for (let i = 0; i <= max; i += 1) {
        if (wanted(focus)) return focus;
        await page.keyboard.press(backwards ? 'Shift+Tab' : 'Tab');
        focus = await readFocus(page);
        passed.push(`${focus.tag}${focus.testId ? `#${focus.testId}` : ''}[${focus.name.slice(0, 32)}]`);
    }
    throw new Error(`Tab never reached ${what}. Stops passed: ${passed.join(' > ')}`);
};

const byName = (pattern: RegExp) => (focus: Focus) => pattern.test(focus.name) && !focus.disabled;
const byTestId = (pattern: RegExp) => (focus: Focus) => pattern.test(focus.testId) && !focus.disabled;

/** Put focus on the board by Tab, as a player does after a dialog or the dock. */
const focusBoard = async (page: Page): Promise<void> => {
    if ((await readRun(page)).boardFocused) return;
    await tabTo(page, byTestId(/^tile-board-application$/u), 'the board');
};

/** Walk the arrows until they stand on a card. False when the card stopped being playable on the way. */
const steerTo = async (page: Page, targetId: string): Promise<boolean> => {
    await focusBoard(page);
    for (let attempt = 0; attempt < 4; attempt += 1) {
        const run = await readRun(page);
        if (run.status !== 'playing' || !run.pickable.includes(targetId)) return false;
        const path = arrowPath(run, targetId);
        if (!path) throw new Error(`no arrow path to ${targetId} on floor ${run.level}`);
        for (const key of path) await page.keyboard.press(key);
        const after = await readRun(page);
        if ((after.focusedTileId ?? after.pickable[0]) === targetId) return true;
    }
    throw new Error(`the arrows never stood on ${targetId}`);
};

/** Walk the arrows to a card and press Enter on it. Returns false when the board moved under the walk. */
const turnCard = async (page: Page, targetId: string): Promise<boolean> => {
    if (!(await steerTo(page, targetId))) return false;
    const before = (await readRun(page)).flipped.length;
    await page.keyboard.press('Enter');
    let reads = 0;
    try {
        await expect
            .poll(async () => {
                const now = await readRun(page);
                reads += 1;
                return now.flipped.includes(targetId) || now.flipped.length !== before || now.status !== 'playing'
                    || now.tiles.find((tile) => tile.id === targetId)?.state !== 'hidden';
            }, { timeout: 15_000, message: `Enter on ${targetId} turned nothing` })
            .toBe(true);
    } catch (error) {
        /*
         * Two failures that are not a dropped key, both seen on a loaded VM (2026-12-18): the page answered no
         * read at all in the window (the renderer starved through a floor clear, and the snapshot showed the
         * next floor), and the board's WebGL context was lost, when the board rightly takes no key. Say which.
         */
        const gpuLost = await page.getByTestId('tile-board-gpu-lost').isVisible().catch(() => false);
        const why = reads === 0 ? 'the page answered no read in the window (a starved renderer, not a dropped key)'
            : gpuLost ? 'the board lost its WebGL context and takes no key until it is restored' : null;
        if (why) throw new Error(`Enter on ${targetId}: ${why}`, { cause: error });
        throw error;
    }
    return true;
};

test.describe('Keyboard only', () => {
    test('a whole run from a fresh profile: menu, setup, floors, a tool, the store stop, and the results', async ({ page }) => {
        test.setTimeout(1_200_000);
        mkdirSync(SHOTS, { recursive: true });
        let shots = 0;
        const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${String(++shots).padStart(2, '0')}-${name}.png` });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

        // A fresh profile: no save at all.
        await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 180_000 });
        const intro = page.getByRole('dialog', { name: /startup relic intro/i });
        const play = page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i });
        await expect
            .poll(async () => {
                if (await intro.isVisible().catch(() => false)) await page.keyboard.press('Escape');
                return play.isVisible().catch(() => false);
            }, { timeout: 180_000, intervals: [500, 1000, 2000] })
            .toBe(true);
        await expect(page.locator('[data-e2e-menu-pointer="interactive"]')).toBeAttached({ timeout: 30_000 });
        await shot('menu');

        await tabTo(page, byName(/^play$/iu), 'Play');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('region', { name: /choose your path/i })).toBeVisible({ timeout: 30_000 });
        await shot('choose-your-path');

        await tabTo(page, byName(/^set up your run$/iu), 'Set up your run');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(800);
        await shot('setup-sheet');
        await tabTo(page, byName(/^start run$/iu), 'Start run');
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 180_000 });
        await expect(page.getByTestId('tile-board-frame')).toBeVisible({ timeout: 60_000 });
        await shot('floor-1');

        let toolUsed = false;
        let bought = false;
        let descended = false;
        let level = 1;
        for (let step = 0; step < 400; step += 1) {
            const run = await settle(page);
            if (run.view === 'gameOver' || run.status === 'gameOver') {
                if (!descended) throw new Error(`the run ended on floor ${run.level} before the store stop: the careful player missed`);
                break;
            }
            if (run.level !== level) {
                level = run.level;
                await shot(`floor-${level}`);
            }
            if (run.status === 'levelComplete') {
                const store = page.getByTestId('store-sheet');
                const doors = page.getByTestId('realm-travel');
                if (await store.isVisible().catch(() => false)) {
                    if (!bought) {
                        await shot('store');
                        const gold = await readGold(page);
                        // Not a keyboard gap if nothing is affordable: say which it is.
                        expect(await store.locator('[data-testid^="store-buy-"]:enabled').count(), `something to buy with ${gold} gold`).toBeGreaterThan(0);
                        await tabTo(page, byTestId(/^store-buy-/u), 'a store item to buy');
                        await page.keyboard.press('Enter');
                        await expect.poll(() => readGold(page), { timeout: 15_000, message: 'the purchase by Enter spent gold' }).toBeLessThan(gold);
                        bought = true;
                        await shot('store-bought');
                    }
                    await tabTo(page, byName(/descend/iu), 'Descend');
                    await page.keyboard.press('Enter');
                    await expect(store, 'Descend by Enter closes the store').toBeHidden({ timeout: 15_000 });
                    descended = true;
                    continue;
                }
                if (await doors.isVisible().catch(() => false)) {
                    await shot(`travel-after-${level}`);
                    await tabTo(page, byTestId(/^realm-door-\d$/u), 'a travel door');
                    await page.keyboard.press('Enter');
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
            if (!toolUsed && run.flipped.length === 0 && run.level === 1) {
                toolUsed = await usePeek(page);
                if (toolUsed) await shot('tool-used');
                continue;
            }
            // Floors one to three are cleared; past the store stop the player misses until the bank runs dry.
            await playTurn(page, descended && level > 3, turnCard);
        }

        // The run ends on its cinematic; the results are one key press on.
        await expect.poll(async () => (await readRun(page)).status ?? (await readRun(page)).view, { timeout: 60_000 }).toMatch(/gameOver/u);
        await shot('run-end');
        await expect(page.getByRole('button', { name: /^results/i })).toBeVisible({ timeout: 60_000 });
        await tabTo(page, byName(/^results/iu), 'Results');
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('game-over-end-reason')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('game-over-end-reason')).toHaveText(/ran out of misses/);
        await shot('results');

        expect(toolUsed, 'Peek was played by its key and aimed by the arrows').toBe(true);
        expect(bought, 'something was bought at the store stop').toBe(true);
        expect(descended, 'Descend was pressed').toBe(true);
        expect(errors).toEqual([]);
    });
});

/**
 * Play Peek by its key (the dock's `aria-keyshortcuts`), aim it with the arrows and play it with Enter,
 * then check the card arrowed to is the one peeked. Peek asks for a target, so it proves a tool's aim
 * by keyboard as well as its key. Returns false while Peek is not in the dock.
 */
const usePeek = async (page: Page): Promise<boolean> => {
    const peek = page.getByTestId('tool-peek');
    if (!(await peek.isEnabled().catch(() => false))) return false;
    const key = await peek.getAttribute('aria-keyshortcuts');
    expect(key, 'Peek names its key').toBeTruthy();
    const charges = await readPeek(page);
    await page.keyboard.press(key!);
    await expect(peek, 'Peek armed by its key').toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    const run = await readRun(page);
    const target = run.tiles.filter((tile) => tile.state === 'hidden' && !tile.stuck && run.pickable.includes(tile.id)).at(-1);
    expect(target, 'a card to peek at').toBeTruthy();
    expect(await steerTo(page, target!.id)).toBe(true);
    await page.keyboard.press('Enter');
    await expect
        .poll(async () => (await readPeek(page)).revealed.includes(target!.id), { timeout: 15_000, message: `Peek by keyboard on ${target!.id}` })
        .toBe(true);
    expect((await readPeek(page)).charges).toBe(charges.charges - 1);
    return true;
};

const readPeek = (page: Page): Promise<{ charges: number; revealed: string[] }> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const run = useAppStore.getState().run!;
        return { charges: run.peekCharges, revealed: run.peekRevealedTileIds };
    });

const readGold = (page: Page): Promise<number> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { runGold } = await import('/src/shared/run-store-rules.ts');
        return runGold(useAppStore.getState().run!);
    });
