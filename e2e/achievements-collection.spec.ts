import { expect, test } from '@playwright/test';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * The achievements in the Collection with all 49 (eight added 2026-12-12, `docs/product/ACHIEVEMENTS_VARIETY_2026-12-12.md`;
 * ten 2026-12-16, `docs/product/ACHIEVEMENTS_MASTERY_2026-12-16.md`):
 * the tally counts them, every page of the grid shows whole cards inside the window, and the pager reaches the last one.
 * At desktop and phone sizes; screenshots of every page in `test-results/achievements-collection/`.
 */
const EARNED = ['ACH_FIRST_CLEAR', 'ACH_LEVEL_FIVE', 'ACH_KIT_KEEPER', 'ACH_DAILY_CLEAR', 'ACH_FULL_HANDS', 'ACH_PENDULUM_FULL', 'ACH_WARDEN_NO_MISS', 'ACH_ZONE_FOUR_PERFECT'];

const saveWithEarned = (): string => {
    const save = JSON.parse(buildVisualSaveJson(true)) as { achievements: Record<string, boolean> };
    save.achievements = { ...save.achievements, ...Object.fromEntries(EARNED.map((id) => [id, true])) };
    return JSON.stringify(save);
};

for (const viewport of [
    { name: 'desktop', width: 1280, height: 720 },
    { name: 'phone', width: 390, height: 844 },
    { name: 'phone-landscape', width: 844, height: 390 }
]) {
    test(`the achievements fit and page through at ${viewport.name}`, async ({ page }) => {
        test.setTimeout(240_000);
        const errors: string[] = [];
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(message.text());
        });
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await gotoWithSave(page, saveWithEarned());
        await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 120_000 });
        await page.getByRole('button', { name: /^collection$/i }).click();
        await expect(page.getByTestId('collection-screen')).toBeVisible();
        await expect(page.getByTestId('collection-tab-achievements')).toContainText(`${EARNED.length}/49`);

        const seen = new Set<string>();
        for (let pageIndex = 0; pageIndex < 40; pageIndex += 1) {
            const cards = page.getByTestId('collection-entries').locator('article[data-section="achievements"]');
            await expect(cards.first()).toBeVisible();
            for (const box of await cards.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON() as DOMRect))) {
                expect(box.left).toBeGreaterThanOrEqual(-1);
                expect(box.top).toBeGreaterThanOrEqual(-1);
                expect(box.right).toBeLessThanOrEqual(viewport.width + 1);
                expect(box.bottom).toBeLessThanOrEqual(viewport.height + 1);
            }
            for (const title of await cards.locator('strong').allTextContents()) seen.add(title);
            await page.screenshot({ path: `test-results/achievements-collection/${viewport.name}-${String(pageIndex + 1).padStart(2, '0')}.png` });
            const next = page.getByTestId('collection-screen').getByRole('button', { name: /^next$/i });
            if ((await next.count()) === 0 || (await next.isDisabled())) break;
            await next.click();
        }
        expect(seen.size).toBe(49);
        for (const title of ['Packed for the Halls', 'Every Satchel', "Today's Mark", "The Day's Warden", 'Barred Path', 'Full Hands', 'Three Voices', 'Fourth Swing',
            'Clean Halls', 'True Chart', 'Unblinking', 'Thirty Links', 'Unshaken', 'Fifteen Under', 'Whole Zone', 'Two Skies', 'Ten Deep', 'Hundredfold Clear']) {
            expect(seen.has(title), title).toBe(true);
        }
        expect(errors).toEqual([]);
    });
}
