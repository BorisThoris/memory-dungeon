import { expect, test } from '@playwright/test';
import { forceCoarsePointerMedia } from './mobileTouchHelpers';
import {
    expectAppScrollportHasNoVerticalOverflow,
    expectLocatorFullyInWindowViewport,
    expectNoHorizontalOverflow,
    mainMenuPlayButton,
    openMainMenuFromSave
} from './visualScreenHelpers';

test.describe.configure({ mode: 'serial' });

const stressSizes: ReadonlyArray<{ height: number; name: string; width: number }> = [
    { height: 700, name: '900x700 short non-touch width', width: 900 },
    { height: 600, name: '800x600 short window', width: 800 }
];

for (const slot of stressSizes) {
    test.describe(slot.name, () => {
        test.beforeEach(async ({ page }) => {
            await page.setViewportSize({ height: slot.height, width: slot.width });
        });

        test('main menu: no scrollport overflow, primary CTA frame fully in viewport', async ({ page }) => {
            await openMainMenuFromSave(page, true);
            await expectNoHorizontalOverflow(page);
            await expectAppScrollportHasNoVerticalOverflow(page);
            const primary = page.getByTestId('main-menu-primary-meta-frame');
            await expect(primary).toBeVisible({ timeout: 20_000 });
            await expectLocatorFullyInWindowViewport(page, primary);
        });

        test('choose your path: launcher fully in viewport', async ({ page }) => {
            await openMainMenuFromSave(page, true);
            await mainMenuPlayButton(page).click();
            await expect(page.getByRole('region', { name: /choose your path/i })).toBeVisible();
            await expectNoHorizontalOverflow(page);
            await expectAppScrollportHasNoVerticalOverflow(page);
            const launcher = page.getByTestId('choose-path-launcher');
            await expect(launcher).toBeVisible();
            await expectLocatorFullyInWindowViewport(page, launcher);
        });

        test('profile: heading fully in viewport', async ({ page }) => {
            await openMainMenuFromSave(page, true);
            await page.getByRole('button', { name: /^profile$/i }).click();
            await expect(page.getByRole('region', { name: /profile/i })).toBeVisible();
            await expectNoHorizontalOverflow(page);
            await expectAppScrollportHasNoVerticalOverflow(page);
            const heading = page.getByRole('heading', { name: /^profile$/i });
            await expect(heading).toBeVisible();
            await expectLocatorFullyInWindowViewport(page, heading);
        });
    });
}

test.describe('iphone-se portrait with How To Play (onboarding)', () => {
    test.beforeEach(async ({ page }) => {
        await forceCoarsePointerMedia(page);
        await page.setViewportSize({ height: 667, width: 375 });
    });

    test('main menu Play control fully in viewport', async ({ page }) => {
        await openMainMenuFromSave(page, false);
        // The How To Play panel gave way to the Tutorial Hall entry (2026-10-06); a first run's help is that button.
        await expect(page.getByRole('button', { name: 'Tutorial Hall' })).toBeVisible();
        await expectAppScrollportHasNoVerticalOverflow(page);
        const play = mainMenuPlayButton(page);
        await expect(play).toBeVisible({ timeout: 20_000 });
        await expectLocatorFullyInWindowViewport(page, play);
    });
});
