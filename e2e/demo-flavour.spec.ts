import { expect, test, type Page } from '@playwright/test';
import { DEMO_HELD_BACK_RELIC_IDS, DEMO_STARTING_KIT_IDS } from '../src/shared/content-lock';
import { STARTING_KITS } from '../src/shared/starting-kit-rules';
import { expectGameplayReady } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton, openChooseYourPath } from './visualScreenHelpers';

/**
 * The demo flavour (`content-lock.ts`, `docs/STEAM_DEMO_CYCLE.md` §7) as a player sees it: no record badge on the menu,
 * the Collection's Relics section closed with the held-back relics named for the full game, Today's descent and Pass and
 * Play on Choose Your Path labelled "In the full game", one kit open on the setup sheet, the run started on the demo's
 * shelf, and the results screen's ledger. Runs on its own demo-flavoured dev server: `yarn test:e2e:demo-flavour`
 * (`playwright.demo.config.ts`). Screenshots in `test-results/demo-flavour/`.
 */

const DIR = 'test-results/demo-flavour';

/** The page's own lock: a screenshot only counts when the page is the demo. */
const pageFlavour = (page: Page) =>
    page.evaluate(async () => {
        const { getActiveContentLock } = await import('/src/shared/content-lock-state.ts');
        return getActiveContentLock().flavour;
    });

/** Turns two cards of different pictures until the bank is empty: the quickest honest way to reach the results. */
const missUntilTheRunEnds = async (page: Page): Promise<void> => {
    for (let step = 0; step < 200; step += 1) {
        const state = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const { run, view } = useAppStore.getState();
            const tiles = run?.board?.tiles ?? [];
            const hidden = tiles.filter((tile) => tile.state === 'hidden' && !tile.pairKey.startsWith('__') && !((tile.frost ?? 0) > 0) && tile.vined !== true);
            const first = hidden[0];
            const second = first ? hidden.find((tile) => tile.pairKey !== first.pairKey) : undefined;
            return { view, status: run?.status ?? null, flipped: run?.board?.flippedTileIds.length ?? 0, pick: first && second ? [first.id, second.id] : null };
        });
        if (state.view === 'gameOver' || state.status === 'gameOver') return;
        if (state.status === 'playing' && state.flipped === 0 && state.pick) {
            await page.evaluate(async (ids) => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                for (const id of ids) useAppStore.getState().pressTile(id);
            }, state.pick);
        }
        await page.waitForTimeout(500);
    }
    throw new Error('the run did not end after 200 steps of misses');
};

test('the demo shows its locked entries and teasers, and its runs keep to the demo', async ({ page }) => {
    test.setTimeout(420_000);
    const errors: string[] = [];
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    // The web's one record is never asked for by the demo; any request to it fails the test.
    const recordRequests: string[] = [];
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/**', (route) => {
        recordRequests.push(route.request().url());
        return route.fulfill({ json: { record: null } });
    });

    await gotoWithSave(page, buildVisualSaveJson(true));
    await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 180_000 });
    expect(await pageFlavour(page)).toBe('demo');
    const renderer = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'no webgl';
    });
    console.log(`webgl renderer: ${renderer}`);
    // No record badge: the demo keeps no records, on Steam or on the web.
    await expect(page.getByRole('region', { name: 'Global high score' })).toHaveCount(0);
    await page.screenshot({ path: `${DIR}/01-menu.png` });

    // The Collection's Relics: the list closed, the held-back relics named for the full game.
    await page.getByRole('button', { name: /^collection$/i }).click();
    const collection = page.getByRole('region', { name: /collection/i });
    await expect(collection).toBeVisible();
    await page.getByTestId('collection-tab-relics').click();
    await expect(page.getByTestId('collection-tab-relics')).toHaveText(/in the demo/u);
    await expect(collection).toContainText(`The demo holds back ${DEMO_HELD_BACK_RELIC_IDS.length} relics from the shelf. The ban list opens in the full game.`);
    // A relic the demo shelves, on the first page.
    await expect(page.getByTestId('collection-relic-deep_pockets')).toHaveAttribute('data-held-back', 'false');
    // A relic card is no ban toggle in the demo.
    await expect(collection.locator('button[data-testid^="collection-relic-"]')).toHaveCount(0);
    await page.screenshot({ path: `${DIR}/02-collection-relics.png` });
    // The list is paged: turn pages until a held-back relic shows.
    const held = page.getByTestId(`collection-relic-${DEMO_HELD_BACK_RELIC_IDS[0]}`);
    for (let turn = 0; turn < 5 && !(await held.isVisible().catch(() => false)); turn += 1) {
        await collection.getByRole('button', { name: /^next$/i }).click();
    }
    await expect(held).toHaveAttribute('data-held-back', 'true');
    await expect(held).toContainText('In the full game');
    await page.screenshot({ path: `${DIR}/03-collection-relic-held-back.png` });
    await collection.getByRole('button', { name: /^back$/i }).click();

    // Choose Your Path: Today's descent is on the page, labelled and with nothing to start.
    await openChooseYourPath(page);
    const daily = page.getByTestId('choose-path-daily-seed');
    await expect(daily).toHaveAttribute('data-locked', 'true');
    await expect(daily.getByTestId('choose-path-daily-seed-note')).toHaveText('In the full game');
    await expect(daily.getByTestId('choose-path-daily-seed-start')).toHaveCount(0);
    // No board on the demo's entry, and no leaderboard read behind it (`DailyBoard.tsx`, `readDailyBoard`).
    await expect(page.getByTestId('choose-path-daily-board')).toHaveCount(0);
    // Pass and Play: on the page, locked and labelled (behind Browse modes when the library is folded).
    const browse = page.getByRole('button', { name: /browse modes/i });
    if (await browse.isVisible().catch(() => false)) await browse.click();
    await expect(page.getByTestId('mode-pass-and-play')).toContainText('In the full game');
    await page.screenshot({ path: `${DIR}/04-choose-your-path.png` });

    // The setup sheet: one kit open beside No kit, the others on the sheet and labelled; the held-back shelf said.
    await page.getByRole('button', { name: 'Set up your run', exact: true }).click();
    const sheet = page.getByTestId('classic-setup-sheet');
    const kits = sheet.getByTestId('setup-kits');
    await expect(kits).toBeVisible();
    await expect(kits.getByTestId('setup-kits-demo')).toBeVisible();
    for (const kit of STARTING_KITS) {
        const open = DEMO_STARTING_KIT_IDS.includes(kit.id);
        const row = kits.getByTestId(`setup-kit-${kit.id}`);
        await expect(row.getByRole('radio')).toBeEnabled({ enabled: open });
        if (!open) await expect(row).toContainText('In the full game');
    }
    await kits.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${DIR}/06-setup-sheet-kits.png` });
    await expect(sheet.getByTestId('setup-relics-held-back')).toContainText(`holds back ${DEMO_HELD_BACK_RELIC_IDS.length} relics`);
    await expect(sheet.getByTestId('setup-relic-bans')).toHaveCount(0);
    await sheet.getByTestId('setup-relics-held-back').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${DIR}/07-setup-sheet-shelf.png` });
    await kits.getByTestId(`setup-kit-${DEMO_STARTING_KIT_IDS[0]}`).click();
    await sheet.getByRole('button', { name: 'Start run', exact: true }).click();
    await expectGameplayReady(page);
    const run = await page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const state = useAppStore.getState().run;
        return { kit: state?.startingKit ?? null, bans: state?.relicBans ?? [] };
    });
    expect(run.kit).toBe(DEMO_STARTING_KIT_IDS[0]);
    expect([...run.bans].sort()).toEqual([...DEMO_HELD_BACK_RELIC_IDS].sort());
    await page.screenshot({ path: `${DIR}/08-run.png` });

    // The results screen: the ledger of what the full game adds.
    await missUntilTheRunEnds(page);
    await page.screenshot({ path: `${DIR}/09-run-end.png` });
    await page.getByTestId('run-end-cinematic-record').click({ timeout: 60_000 });
    await expect(page.getByTestId('game-over-run-details')).toBeVisible({ timeout: 60_000 });
    await page.getByTestId('game-over-run-details').locator('summary').click();
    const ledger = page.getByTestId('game-over-demo-ledger');
    await ledger.scrollIntoViewIfNeeded();
    for (const line of ['Every starting kit', 'The whole relic shelf', 'The ban list', "Today's descent", 'Pass and Play']) {
        await expect(ledger).toContainText(line);
    }
    await page.screenshot({ path: `${DIR}/10-results-ledger.png` });
    expect(recordRequests).toEqual([]);
    expect(errors).toEqual([]);
});
