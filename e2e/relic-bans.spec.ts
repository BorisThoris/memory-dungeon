import { expect, test } from '@playwright/test';
import { GAME_RULES_VERSION } from '../src/shared/contracts';
import { relicBanCap } from '../src/shared/relic-ban-rules';
import { expectGameplayReady } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * The ban list (`relic-ban-rules.ts`): banned in the Collection's Relics section, counted on the setup sheet, kept by the
 * run the sheet starts. Screenshots of each step in `test-results/relic-bans/`.
 */
/* The cap is the rules' (a third of the pool, never more than ten), as the Collection reads it: 9 before the Flint, 10 at rules 127. */
const BAN_CAP = relicBanCap(GAME_RULES_VERSION);

test.describe('relic ban list', () => {
    test('bans relics in the Collection and the run started next keeps the list', async ({ page }) => {
        test.setTimeout(240_000);
        const errors: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(message.text());
        });
        await gotoWithSave(page, buildVisualSaveJson(true));
        await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 120_000 });
        // Which GPU draws the page: logged for the record (the WSL GPU path should name the RTX 3090).
        const renderer = await page.evaluate(() => {
            const gl = document.createElement('canvas').getContext('webgl');
            const info = gl?.getExtension('WEBGL_debug_renderer_info');
            return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'no webgl';
        });
        test.info().annotations.push({ type: 'webgl-renderer', description: renderer });
        console.log(`webgl renderer: ${renderer}`);

        await page.getByRole('button', { name: /^collection$/i }).click();
        const collection = page.getByRole('region', { name: /collection/i });
        await expect(collection).toBeVisible();
        await page.getByTestId('collection-tab-relics').click();
        await expect(page.getByTestId('collection-tab-relics')).toHaveText(new RegExp(`0/${BAN_CAP} banned`, 'u'));
        await page.screenshot({ path: 'test-results/relic-bans/01-relics-none-banned.png' });

        for (const id of ['cinder_heart', 'frenzy_dial']) {
            const card = page.getByTestId(`collection-relic-${id}`);
            await card.click();
            await expect(card).toHaveAttribute('aria-pressed', 'true');
        }
        await expect(page.getByTestId('collection-tab-relics')).toHaveText(new RegExp(`2/${BAN_CAP} banned`, 'u'));
        await page.screenshot({ path: 'test-results/relic-bans/02-relics-two-banned.png' });
        await collection.getByRole('button', { name: /^back$/i }).click();

        await mainMenuPlayButton(page).click({ force: true });
        await page.getByRole('button', { name: 'Set up your run', exact: true }).click();
        const sheet = page.getByTestId('classic-setup-sheet');
        await expect(sheet.getByTestId('setup-relic-bans')).toContainText('2 relics are banned');
        await page.screenshot({ path: 'test-results/relic-bans/03-setup-sheet.png' });
        await sheet.getByRole('button', { name: 'Start run', exact: true }).click();
        await expectGameplayReady(page);
        const bans = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            return useAppStore.getState().run?.relicBans ?? [];
        });
        expect(bans).toEqual(['cinder_heart', 'frenzy_dial']);
        expect(errors).toEqual([]);
    });
});
