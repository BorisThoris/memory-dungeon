import { expect, type Locator, type Page } from '@playwright/test';
import {
    completeLevel1Play,
    forceGameOverWithMismatches,
    mainMenuPlayButton,
    openChooseYourPath,
    openLevel1Play,
    openMainMenuFromSave,
    buildVisualSaveJson,
    expectHudFloor,
    gotoWithSave,
    waitLevel1PlayReady
} from './visualScreenHelpers';
import { readDevPairPositionsFromFrame } from './memorizeSnapshot';
import { flipTileAtGridCellViaDevHook, readFrameHiddenTileCount, waitForBoardPlayPhase } from './tileBoardGameFlow';
import { dismissStartupIntro } from './startupIntroHelpers';
import { withBootDiagnostics } from './bootMilestones';

export type PlayablePathFixtureId =
    | 'freshProfile'
    | 'activeRunWithPickupCashout'
    | 'cascadeClump'
    | 'floorClearWithRouteChoices'
    | 'gameOver';

export async function expectGameplayReady(page: Page): Promise<void> {
    await withBootDiagnostics(page, 'waiting for gameplay (run stats, HUD, board)', async () => {
        await expect(page.getByRole('group', { name: /run stats/i })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('tile-board-frame')).toBeVisible({ timeout: 30_000 });
    });
}

export async function openModeLibrary(page: Page): Promise<void> {
    await openMainMenuFromSave(page,true);await openChooseYourPath(page);
}

export async function openModeDetail(page: Page, modeTitle: string): Promise<Locator> {
    if (!(await page.getByRole('region', { name: /choose your path/i }).isVisible().catch(() => false))) {
        const play = mainMenuPlayButton(page);
        if (await play.isVisible().catch(() => false)) {
            await play.click({ force: true });
            await expect(page.getByRole('region', { name: /choose your path/i })).toBeVisible({ timeout: 15_000 });
        }
    }
    let modeTile = page.getByRole('button', {
        name: new RegExp(`^${escapeRegExp(modeTitle)}\\. Open details\\.$`, 'i')
    });
    if ((await modeTile.count()) === 0 || !(await modeTile.first().isVisible().catch(() => false))) {
        /*
         * The browse grid is paged, so most modes are not on screen when it opens; the filter is
         * how you ask for one by name. This used to hunt for a button named "Search modes" first
         * and give up silently when it found none — the field is an <input type="search"> labelled
         * "Filter modes" and always has been, so the fallback never ran and every mode past the
         * first page timed out here instead of failing.
         */
        const filter = page.getByLabel(/filter modes/i);
        /*
         * A library of one mode has no filter and no group chips - `hasLibrary` in
         * `ChooseYourPathScreen.tsx` is `browseModes.length > 1`, so the whole browse head is
         * absent by design. Before this check, asking for a mode that is not on the page timed out
         * here on a missing filter, which reads as the filter having been renamed rather than as
         * the mode not existing. Say which it is, and name what IS on the page.
         */
        if ((await filter.count()) === 0) {
            const offered = await page
                .getByRole('button', { name: /\. Open details\.$/i })
                .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label') ?? '').join(', '));
            throw new Error(
                `openModeDetail("${modeTitle}"): no tile for it and no filter to search with - the browse ` +
                    `library is too short for a filter. Modes on the page: ${offered || '(none)'}.`
            );
        }
        await expect(filter).toBeVisible();
        await filter.fill(modeTitle);
        modeTile = page.getByRole('button', {
            name: new RegExp(`^${escapeRegExp(modeTitle)}\\. Open details\\.$`, 'i')
        });
        /*
         * Wait for the filtered grid to settle before pressing anything. Filling the field
         * re-renders the grid, and a click resolved against the old tree lands on a node React has
         * already replaced: the press goes nowhere and the modal never opens. That raced roughly
         * one sweep in three, and read as the detail sheet having vanished.
         */
        await expect(modeTile).toHaveCount(1, { timeout: 10_000 });
        await expect(modeTile).toBeVisible();
    }
    const modal = page.getByTestId('library-mode-detail-modal');
    await modeTile.scrollIntoViewIfNeeded();
    await modeTile.click({ force: true });
    // One more press if the first landed mid-render. Opening the sheet twice is the same sheet.
    if (!(await modal.isVisible({ timeout: 4_000 }).catch(() => false))) {
        await modeTile.click({ force: true });
    }
    await expect(modal).toBeVisible();
    await expect(modal.getByRole('heading', { name: new RegExp(`^${escapeRegExp(modeTitle)}$`, 'i') })).toBeVisible();
    return modal;
}

/** Clears floor one and returns once the run is on floor two: the floor-clear beat advances on its own. */
export async function completeClassicLevelOne(page: Page): Promise<void> {
    await openLevel1Play(page);
    const pairs = await waitLevel1PlayReady(page);
    await completeLevel1Play(page, pairs);
    await expectHudFloor(page, 2, 30_000);
    await expectGameplayReady(page);
}

export async function forceClassicGameOver(page: Page): Promise<void> {
    await openLevel1Play(page);
    const pairs = await waitLevel1PlayReady(page);
    const usablePairs = pairs && Object.keys(pairs).length >= 2 ? pairs : await readDevPairPositionsFromFrame(page);
    if (usablePairs && Object.keys(usablePairs).length >= 2) {
        const keys = Object.keys(usablePairs);
        const a = usablePairs[keys[0]]![0]!;
        const b = usablePairs[keys[1]]![0]!;
        for (let i = 0; i < 12; i += 1) {
            if (await page.getByText(/Expedition Over/i).isVisible().catch(() => false)) {
                break;
            }
            await waitForBoardPlayPhase(page);
            await expect
                .poll(async () => readFrameHiddenTileCount(page), { timeout: 20_000 })
                .toBeGreaterThanOrEqual(2);
            await flipTileAtGridCellViaDevHook(page, a.row, a.col);
            await flipTileAtGridCellViaDevHook(page, b.row, b.col);
            await expect
                .poll(
                    async () => {
                        if (await page.getByText(/Expedition Over/i).isVisible().catch(() => false)) {
                            return 'over';
                        }
                        const hidden = await readFrameHiddenTileCount(page);
                        return hidden >= 2 ? 'ready' : 'settling';
                    },
                    { timeout: 25_000 }
                )
                .toMatch(/^(over|ready)$/);
        }
    } else {
        await forceGameOverWithMismatches(page, pairs);
    }
    await expect(page.getByText(/Expedition Over/i)).toBeVisible({ timeout: 30_000 });
}

export async function forceGameOverViaE2eHook(page: Page): Promise<void> {
    await gotoWithSave(page, buildVisualSaveJson(true));
    await dismissStartupIntro(page);
    await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
        const w = window as Window & { __memoryDungeonE2e?: { startClassicGameOver: () => void } };
        if (!w.__memoryDungeonE2e) {
            throw new Error('window.__memoryDungeonE2e missing; post-run E2E helper requires Vite dev mode.');
        }
        w.__memoryDungeonE2e.startClassicGameOver();
    });
    await expect(page.getByText(/Expedition Over/i)).toBeVisible({ timeout: 30_000 });
}

export async function forceCurrentRunGameOverViaE2eHook(page: Page): Promise<void> {
    await page.evaluate(() => {
        const w = window as Window & { __memoryDungeonE2e?: { forceGameOver: () => void } };
        if (!w.__memoryDungeonE2e) {
            throw new Error('window.__memoryDungeonE2e missing; current-run E2E helper requires Vite dev mode.');
        }
        w.__memoryDungeonE2e.forceGameOver();
    });
    await expect(page.getByText(/Expedition Over/i)).toBeVisible({ timeout: 30_000 });
}

export async function openPlayablePathFixture(page: Page, id: PlayablePathFixtureId): Promise<void> {
    await gotoWithSave(page, buildVisualSaveJson(true));
    await dismissStartupIntro(page);
    await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 30_000 });
    await expect
        .poll(
            async () =>
                page.evaluate(() => {
                    const w = window as Window & { __memoryDungeonE2e?: { startFixture?: unknown } };
                    return typeof w.__memoryDungeonE2e?.startFixture === 'function';
                }),
            { timeout: 30_000 }
        )
        .toBe(true);
    await page.evaluate(async (fixtureId) => {
        const w = window as Window & {
            __memoryDungeonE2e?: {
                startFixture?: (id: PlayablePathFixtureId) => Promise<void>;
            };
        };
        if (!w.__memoryDungeonE2e?.startFixture) {
            throw new Error('window.__memoryDungeonE2e.startFixture missing; playable-path fixtures require Vite dev mode.');
        }
        await w.__memoryDungeonE2e.startFixture(fixtureId);
    }, id);

    if (id === 'gameOver') {
        await expect(page.getByText(/Expedition Over/i)).toBeVisible({ timeout: 30_000 });
        return;
    }
    if (id === 'freshProfile') {
        await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 30_000 });
        return;
    }
    if (id === 'floorClearWithRouteChoices') {
        // Arrived when the beat is up (held, in the fit contract) or the run has already moved on.
        await waitPastRunLoadingScreen(page, `fixture ${id}`, page.getByTestId('floor-clear-beat').or(page.getByTestId('game-hud')).first());
        return;
    }
    await waitPastRunLoadingScreen(page, `fixture ${id}`, page.getByTestId('game-hud'));
}

/** How long the run's loading screen may take to give way to the board: the gameplay chunk, then the first floor's textures. */
const RUN_LOADING_SCREEN_CAP_MS = 120_000;

/*
 * A fixture puts a run straight into the store, so the board is the first thing in the page that
 * needs the gameplay chunk (`GameScreen`, lazy in `App.tsx`): the run's loading screen covers it
 * while that chunk and the first floor's card textures load. Measured on the VM (2026-12-15, load
 * averages from 22 climbing past 40): the chunk took 16s to 38s (`run-load-start` to `run-chunk`)
 * and the loading screen stayed up 25s to 69s, rising with the load and the same for a fixture that
 * mounts mid-floor (`activeRunWithPickupCashout`) as for the floor clear. One 30s wait on the
 * board was spent on the loading screen, and the floor-clear fit sweep timed out at its first
 * window with the beat arriving after the wait gave up. The loading screen is waited out on its
 * own, generous cap; the board then gets the same 30s it always had. A failure names the last
 * boot milestone (`withBootDiagnostics`), so a load stall and a board that never comes read
 * differently.
 */
async function waitPastRunLoadingScreen(page: Page, step: string, arrived: Locator): Promise<void> {
    const loading = page.getByTestId('run-loading-screen');
    await withBootDiagnostics(page, `${step}: waiting for the run loading screen or the board`, async () => {
        await expect(loading.or(arrived).first()).toBeVisible({ timeout: 30_000 });
    });
    await withBootDiagnostics(page, `${step}: waiting out the run loading screen`, async () => {
        await expect(loading).toHaveCount(0, { timeout: RUN_LOADING_SCREEN_CAP_MS });
    });
    await withBootDiagnostics(page, `${step}: waiting for the board`, async () => {
        await expect(arrived).toBeVisible({ timeout: 30_000 });
    });
}

/** `query` opens the menu at `/?{query}`, for a switch the address carries (`?pace=fast`, the test pace). */
export async function startClassicFromMenu(page: Page, query = ''): Promise<void> {
    await openMainMenuFromSave(page, true, query);
    await mainMenuPlayButton(page).click({ force: true });
    await page.getByRole('button', { name: 'Start run', exact: true }).click();

    await expectGameplayReady(page);
}

export async function closeVisibleModalByButton(page: Page, buttonName: RegExp): Promise<void> {
    const dialog = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: buttonName }) }).first();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: buttonName }).click();
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Which run this is reads from the pause menu, not the bar: the bar carries numbers only. Opens
 * the menu, checks the identity row, and resumes so the caller's run is where it left it.
 */
export async function expectRunIdentity(page: Page, pattern: RegExp): Promise<void> {
    await page.getByRole('button', { name: /pause and open the run menu/i }).click({ force: true });
    const overlay = page.getByTestId('game-pause-overlay');
    await expect(overlay).toBeVisible({ timeout: 20_000 });
    await expect(overlay.getByTestId('pause-run-identity')).toContainText(pattern);
    await overlay.getByRole('button', { name: /^resume$/i }).click({ force: true });
    await expect(overlay).toBeHidden();
}

/** The in-run shell has one menu button; Inventory, Codex and Settings open from the pause dialog. */
export async function openRunMenuItem(page: Page, item: 'inventory' | 'codex' | 'settings'): Promise<void> {
    await page.getByRole('button', { name: /pause and open the run menu/i }).click({ force: true });
    await expect(page.getByTestId('game-pause-overlay')).toBeVisible({ timeout: 20_000 });
    await page
        .getByTestId('game-pause-overlay')
        .getByRole('button', { name: new RegExp(`^${item}$`, 'i') })
        .click({ force: true });
}
