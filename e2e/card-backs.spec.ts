import { expect, test } from '@playwright/test';
import { CARD_BACK_IDS } from '../src/shared/cosmetic-ids';
import { COSMETIC_CATALOG } from '../src/shared/cosmetics';
import { expectGameplayReady } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * The earned card backs (`cosmetics.ts`, `cardBackArt.ts`): owned through achievements, picked in the Collection's
 * Cosmetics section, drawn on the board. A save holding every back's achievement picks one in the Collection, starts a
 * run with it, then puts each other back on the same board and photographs it, with half the cards turned to the
 * element backs so both kinds of back are seen side by side. Screenshots in `test-results/card-backs/`.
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
        await gotoWithSave(page, saveWithEveryBack());
        await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 120_000 });

        await page.getByRole('button', { name: /^collection$/i }).click();
        const collection = page.getByRole('region', { name: /collection/i });
        await expect(collection).toBeVisible();
        await page.getByTestId('collection-tab-cosmetics').click();
        const classic = page.getByTestId('collection-cosmetic-card_back_classic');
        await expect(classic).toHaveAttribute('aria-pressed', 'true');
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

        // Half the board's pairs take an element, so its backs sit beside the picked one.
        await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const state = useAppStore.getState();
            const board = state.run?.board;
            if (!state.run || !board) return;
            const suits = ['ember', 'tide', 'moss', 'bone'] as const;
            const keys = [...new Set(board.tiles.map((tile) => tile.pairKey))];
            const suitOf = new Map(keys.filter((_key, index) => index % 2 === 0).map((key, index) => [key, suits[index % suits.length]]));
            const tiles = board.tiles.map((tile) => (suitOf.has(tile.pairKey) ? { ...tile, suit: suitOf.get(tile.pairKey) } : tile));
            useAppStore.setState({ run: { ...state.run, board: { ...board, tiles } } });
        });

        const frame = page.getByTestId('tile-board-frame');
        for (const id of ['card_back_warden_seal', ...CARD_BACK_IDS.filter((back) => back !== 'card_back_warden_seal')]) {
            await page.evaluate(async (back) => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                useAppStore.getState().equipCosmetic(back as never);
            }, id);
            // The new back's plate is decoded and drawn: wait for its request to finish, then a few slow headless frames.
            const plate = `${id.replace(/^card_back_/u, 'card-back-').replaceAll('_', '-')}`;
            await expect
                .poll(
                    async () =>
                        page.evaluate(
                            (name) =>
                                performance
                                    .getEntriesByType('resource')
                                    .some((entry) => entry.name.includes(name === 'card-back-classic' ? 'card-back-painted' : `${name}.webp`)),
                            plate
                        ),
                    { timeout: 30_000 }
                )
                .toBe(true);
            await page.waitForTimeout(2_500);
            await frame.screenshot({ path: `test-results/card-backs/board-${id}.png` });
        }
        expect(errors).toEqual([]);
    });
});
