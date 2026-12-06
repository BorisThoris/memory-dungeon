import { expect, test, type Page } from '@playwright/test';
import { openLevel1Play, waitLevel1PlayReady } from './visualScreenHelpers';

/**
 * SR-A4: leaving the window - alt-tab, a click on another app, the Steam overlay taking focus -
 * pauses the run, not only hiding or closing the tab (`installRunPutDownTriggers` in useAppStore.ts).
 * Headless Chromium keeps every page focused, so the window's blur is dispatched as the browser
 * would send it.
 */
const runStatus = (page: Page): Promise<string | null> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        return useAppStore.getState().run?.status ?? null;
    });

test.describe('the run pauses when the window loses focus', () => {
    test.describe.configure({ timeout: 300_000 });

    test('a window blur mid-floor pauses the run and offers Resume', async ({ page }) => {
        await openLevel1Play(page);
        await waitLevel1PlayReady(page);
        await expect.poll(() => runStatus(page), { timeout: 60_000 }).toBe('playing');

        await page.evaluate(() => window.dispatchEvent(new FocusEvent('blur')));

        await expect.poll(() => runStatus(page), { timeout: 30_000 }).toBe('paused');
        await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible({ timeout: 30_000 });

        await page.getByRole('button', { name: 'Resume', exact: true }).click();
        await expect.poll(() => runStatus(page), { timeout: 30_000 }).toBe('playing');
    });
});
