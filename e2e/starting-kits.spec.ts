import { expect, test } from '@playwright/test';
import { expectGameplayReady } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSave, gotoWithSaveAndQuery, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * Starting kits (`starting-kit-rules.ts`): the setup sheet lists them, a kit picked there reaches the run, and each kit's hall
 * room boots in the browser. Screenshots of every step in `test-results/starting-kits/`.
 */
test.describe('starting kits', () => {
    test('the setup sheet lists the kits and the run started keeps the one picked', async ({ page }) => {
        test.setTimeout(240_000);
        const errors: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(message.text());
        });
        await gotoWithSave(page, buildVisualSaveJson(true));
        await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 120_000 });
        await mainMenuPlayButton(page).click({ force: true });
        await page.getByRole('button', { name: 'Set up your run', exact: true }).click();
        const sheet = page.getByTestId('classic-setup-sheet');
        const kits = sheet.getByTestId('setup-kits');
        await expect(kits).toBeVisible();
        await expect(kits.getByTestId('setup-kit-none').getByRole('radio')).toBeChecked();
        await kits.scrollIntoViewIfNeeded();
        await page.screenshot({ path: 'test-results/starting-kits/01-setup-sheet.png' });
        await kits.getByTestId('setup-kit-purse').click();
        await expect(kits.getByTestId('setup-kit-purse').getByRole('radio')).toBeChecked();
        await page.screenshot({ path: 'test-results/starting-kits/02-coin-purse-picked.png' });
        await sheet.getByRole('button', { name: 'Start run', exact: true }).click();
        await expectGameplayReady(page);
        const run = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const state = useAppStore.getState().run;
            return { kit: state?.startingKit ?? null, peeks: state?.peekCharges, bombs: state?.bombCharges, gold: state?.gold };
        });
        expect(run).toEqual({ kit: 'purse', peeks: 0, bombs: 0, gold: 30 });
        await page.screenshot({ path: 'test-results/starting-kits/03-run-with-purse.png' });
        expect(errors).toEqual([]);
    });

    for (const kit of ['seer', 'sapper', 'purse', 'gilded', 'spare']) {
        test('the ' + kit + ' kit room boots', async ({ page }) => {
            test.setTimeout(180_000);
            await gotoWithSaveAndQuery(page, buildVisualSaveJson(true), 'hallRoom=starting-kit-' + kit);
            await expect(page.getByTestId('tile-board-frame')).toBeVisible({ timeout: 120_000 });
            const held = await page.evaluate(async () => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                return useAppStore.getState().run?.startingKit ?? null;
            });
            expect(held).toBe(kit);
            await page.screenshot({ path: 'test-results/starting-kits/hall-' + kit + '.png' });
        });
    }
});
