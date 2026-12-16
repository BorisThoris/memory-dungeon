import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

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

interface TileTruth {
    readonly id: string;
    readonly k: string;
    readonly state: string;
    readonly q?: number;
    readonly stuck: boolean;
}

interface RunTruth {
    readonly view: string;
    readonly status: string | null;
    readonly level: number;
    readonly rows: number;
    readonly columns: number;
    readonly tiles: TileTruth[];
    readonly flipped: string[];
    readonly pickable: string[];
    readonly blocked: string | null;
    readonly focusedTileId: string | null;
    readonly boardFocused: boolean;
    readonly guided: readonly string[];
}

/** The run as it stands: read only. */
const readRun = (page: Page): Promise<RunTruth> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { getPickableTileIds } = await import('/src/renderer/components/tileBoardDomAccessibility.ts');
        const { getPlayableOnboardingStep } = await import('/src/shared/playable-onboarding.ts');
        const { view, run, saveData } = useAppStore.getState();
        const board = run?.board ?? null;
        const app = document.querySelector('[data-testid="tile-board-application"]');
        const pickable =
            board && run && run.status === 'playing'
                ? getPickableTileIds(board, true, Boolean(run.gambitAvailableThisFloor && !run.gambitThirdFlipUsed))
                : [];
        return {
            view,
            status: run?.status ?? null,
            level: board?.level ?? 0,
            rows: board?.rows ?? 0,
            columns: board?.columns ?? 0,
            tiles: (board?.tiles ?? []).map((tile) => ({
                id: tile.id,
                k: tile.pairKey,
                state: tile.state,
                q: tile.seq,
                // A frozen or bound card cannot be turned (`realm-weather-rules.ts`); a player passes it over.
                stuck: (tile.frost ?? 0) > 0 || tile.vined === true || tile.pairKey.startsWith('__')
            })),
            flipped: board?.flippedTileIds ?? [],
            pickable,
            blocked: run?.stickyBlockIndex != null ? board?.tiles[run.stickyBlockIndex]?.id ?? null : null,
            focusedTileId: app?.getAttribute('data-focused-tile-id') ?? null,
            boardFocused: app != null && (document.activeElement === app || app.contains(document.activeElement)),
            // A new player's first floor marks the cards to flip; the keyboard turns only those, as the marks say.
            guided: run ? getPlayableOnboardingStep(run, saveData)?.targetTileIds ?? [] : []
        };
    });

type Arrow = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
const ARROWS: readonly [Arrow, number, number][] = [
    ['ArrowUp', -1, 0],
    ['ArrowDown', 1, 0],
    ['ArrowLeft', 0, -1],
    ['ArrowRight', 0, 1]
];

/** Where an arrow from `from` lands, as `moveFocusInGrid` decides it. */
const arrowFrom = (run: RunTruth, pickable: ReadonlySet<string>, from: number, dr: number, dc: number): number => {
    let r = Math.floor(from / run.columns) + dr;
    let c = (from % run.columns) + dc;
    while (r >= 0 && r < run.rows && c >= 0 && c < run.columns) {
        const tile = run.tiles[r * run.columns + c]!;
        if (tile.state !== 'removed' && pickable.has(tile.id)) return r * run.columns + c;
        r += dr;
        c += dc;
    }
    // Nothing on the line: the nearest playable card on that side, fewest steps along, then least across.
    const r0 = Math.floor(from / run.columns);
    const c0 = from % run.columns;
    let best = from;
    let bestKey: [number, number] | null = null;
    run.tiles.forEach((tile, index) => {
        if (tile.state === 'removed' || !pickable.has(tile.id)) return;
        const tr = Math.floor(index / run.columns);
        const tc = index % run.columns;
        const along = dr !== 0 ? (tr - r0) * dr : (tc - c0) * dc;
        if (along <= 0) return;
        const across = dr !== 0 ? Math.abs(tc - c0) : Math.abs(tr - r0);
        if (!bestKey || along < bestKey[0] || (along === bestKey[0] && across < bestKey[1])) {
            best = index;
            bestKey = [along, across];
        }
    });
    return best;
};

/** The arrow presses from the focused card to `targetId`, shortest first. */
const arrowPath = (run: RunTruth, targetId: string): Arrow[] | null => {
    const pickable = new Set(run.pickable);
    const index = (id: string) => run.tiles.findIndex((tile) => tile.id === id);
    // No card under the arrows yet: the board starts them on its first pickable card.
    const startId = run.focusedTileId && pickable.has(run.focusedTileId) ? run.focusedTileId : run.pickable[0];
    if (!startId) return null;
    const start = index(startId);
    const goal = index(targetId);
    const seen = new Map<number, Arrow[]>([[start, []]]);
    const queue = [start];
    while (queue.length > 0) {
        const at = queue.shift()!;
        const path = seen.get(at)!;
        if (at === goal) return path;
        for (const [key, dr, dc] of ARROWS) {
            const next = arrowFrom(run, pickable, at, dr, dc);
            if (!seen.has(next)) {
                seen.set(next, [...path, key]);
                queue.push(next);
            }
        }
    }
    return null;
};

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
    await expect
        .poll(async () => {
            const now = await readRun(page);
            return now.flipped.includes(targetId) || now.flipped.length !== before || now.status !== 'playing'
                || now.tiles.find((tile) => tile.id === targetId)?.state !== 'hidden';
        }, { timeout: 15_000, message: `Enter on ${targetId} turned nothing` })
        .toBe(true);
    return true;
};

/** Wait for the run to be ready for a turn, or for something else (a floor clear, the end). */
const settle = async (page: Page): Promise<RunTruth> => {
    let run = await readRun(page);
    for (let i = 0; i < 120 && (run.status === 'resolving' || run.status === 'memorize' || (run.status === 'playing' && run.pickable.length === 0)); i += 1) {
        await page.waitForTimeout(250);
        run = await readRun(page);
    }
    return run;
};

/** One deliberate turn: a card and its partner (or, with `miss`, a card and a stranger). */
const playTurn = async (page: Page, miss: boolean): Promise<void> => {
    const run = await settle(page);
    if (run.status !== 'playing') return;
    const turnable = run.tiles.filter((tile) => tile.state === 'hidden' && !tile.stuck && run.pickable.includes(tile.id));
    const guided = turnable.filter((tile) => run.guided.includes(tile.id));
    const hidden = guided.length > 0 ? guided : turnable;
    const open = run.flipped.length === 1 ? run.tiles.find((tile) => tile.id === run.flipped[0]) : undefined;
    if (open) {
        const partner = hidden.find((tile) => tile.k === open.k && (open.q == null || tile.q === open.q + 1));
        const stranger = hidden.find((tile) => tile.k !== open.k);
        const second = miss ? stranger ?? partner : partner ?? stranger;
        if (second) await turnCard(page, second.id);
        return;
    }
    const openers = hidden.filter((tile) => tile.id !== run.blocked && (tile.q == null || tile.q === 1));
    // A careful player opens a card whose partner can be turned too, unless it means to miss.
    const first = miss ? openers[0] : openers.find((tile) => hidden.some((other) => other.id !== tile.id && other.k === tile.k)) ?? openers[0];
    if (!first) return;
    if (!(await turnCard(page, first.id))) return;
    const now = await readRun(page);
    if (now.status !== 'playing') return;
    const leftAll = now.tiles.filter((tile) => tile.state === 'hidden' && !tile.stuck && now.pickable.includes(tile.id));
    const leftGuided = leftAll.filter((tile) => now.guided.includes(tile.id));
    const left = leftGuided.length > 0 ? leftGuided : leftAll;
    const partner = left.find((tile) => tile.k === first.k && tile.id !== first.id && (first.q == null || tile.q === first.q + 1));
    const stranger = left.find((tile) => tile.k !== first.k);
    const second = miss ? stranger ?? partner : partner ?? stranger;
    if (second) await turnCard(page, second.id);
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
            await playTurn(page, descended && level > 3);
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
