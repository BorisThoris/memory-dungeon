import { expect, test } from '@playwright/test';
import { CARD_BACK_IDS } from '../src/shared/cosmetic-ids';
import { COSMETIC_CATALOG } from '../src/shared/cosmetics';
import { expectGameplayReady } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * The earned card backs (`cosmetics.ts`, `cardBackArt.ts`): owned through achievements, picked in the Collection's
 * Cosmetics section, drawn on the board. A save holding every back's achievement picks one in the Collection, starts a
 * run with it, then puts each other back on the same board and photographs it, with half the pairs stripped of their
 * element so the picked back and the element backs are seen side by side. Screenshots in `test-results/card-backs/`.
 */
const EARNED = CARD_BACK_IDS.filter((id) => id !== 'card_back_classic');

const saveWithEveryBack = (): string => {
    const save = JSON.parse(buildVisualSaveJson(true)) as { achievements: Record<string, boolean> };
    for (const id of EARNED) {
        const achievement = COSMETIC_CATALOG[id].earnedByAchievement;
        if (achievement) save.achievements[achievement] = true;
    }
    return JSON.stringify(save);
};

test.describe('earned card backs', () => {
    test('a back picked in the Collection is the board back, and every back reads beside the element backs', async ({ page }) => {
        test.setTimeout(420_000);
        const errors: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(message.text());
        });
        // performance's resource buffer fills on a run's boot, so the board's requests are counted here instead.
        const finished: string[] = [];
        page.on('requestfinished', (request) => finished.push(request.url()));
        await gotoWithSave(page, saveWithEveryBack());
        await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 120_000 });

        await page.getByRole('button', { name: /^collection$/i }).click();
        const collection = page.getByRole('region', { name: /collection/i });
        await expect(collection).toBeVisible();
        await page.getByTestId('collection-tab-cosmetics').click();
        // With no pick yet, the newest earned back (last in catalog order) is on.
        const classic = page.getByTestId('collection-cosmetic-card_back_classic');
        await expect(classic).toHaveAttribute('aria-pressed', 'false');
        await expect(page.getByTestId(`collection-cosmetic-${EARNED[EARNED.length - 1]}`)).toHaveAttribute('aria-pressed', 'true');
        await page.screenshot({ path: 'test-results/card-backs/01-collection-cosmetics.png' });

        const picked = page.getByTestId('collection-cosmetic-card_back_warden_seal');
        await picked.scrollIntoViewIfNeeded();
        await picked.click();
        await expect(picked).toHaveAttribute('aria-pressed', 'true');
        await expect(classic).toHaveAttribute('aria-pressed', 'false');
        await page.screenshot({ path: 'test-results/card-backs/02-collection-picked.png' });
        const saved = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            return useAppStore.getState().saveData.equippedCosmetics ?? null;
        });
        expect(saved).toEqual({ card_back: 'card_back_warden_seal' });
        await collection.getByRole('button', { name: /^back$/i }).click();

        await mainMenuPlayButton(page).click({ force: true });
        await page.getByRole('button', { name: 'Set up your run', exact: true }).click();
        await page.getByTestId('classic-setup-sheet').getByRole('button', { name: 'Start run', exact: true }).click();
        await expectGameplayReady(page);

        /*
         * Every pair of a shipped floor carries an element (`tile-suit-rules.ts`), and a suited card wears its element's
         * back; the picked back is the back of an unsuited card (an authored board, a snowed card). Half the pairs are
         * stripped of their element here, so the picked back sits beside the element backs on one board.
         */
        await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const state = useAppStore.getState();
            const board = state.run?.board;
            if (!state.run || !board) return;
            const keys = [...new Set(board.tiles.map((tile) => tile.pairKey))];
            const plain = new Set(keys.filter((_key, index) => index % 2 === 0));
            const tiles = board.tiles.map((tile) => (plain.has(tile.pairKey) ? { ...tile, suit: undefined } : tile));
            useAppStore.setState({ run: { ...state.run, board: { ...board, tiles } } });
        });

        const frame = page.getByTestId('tile-board-frame');
        for (const id of ['card_back_warden_seal', ...CARD_BACK_IDS.filter((back) => back !== 'card_back_warden_seal')]) {
            await page.evaluate(async (back) => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                useAppStore.getState().equipCosmetic(back as never);
            }, id);
            // The new back's plate has arrived (the classic's was in the boot preload), then a few slow headless frames.
            const plate = id === 'card_back_classic' ? 'card-back-painted.webp' : `${id.replace(/^card_back_/u, 'card-back-').replaceAll('_', '-')}.webp`;
            await expect.poll(() => finished.some((url) => url.includes(plate)), { timeout: 30_000 }).toBe(true);
            await page.waitForTimeout(2_500);
            await frame.screenshot({ path: `test-results/card-backs/board-${id}.png` });
        }
        expect(errors).toEqual([]);
    });
});
