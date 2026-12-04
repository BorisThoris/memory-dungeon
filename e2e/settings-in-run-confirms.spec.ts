import { expect, test, type Locator } from '@playwright/test';
import { expectGameplayReady, openRunMenuItem } from './playablePathHelpers';
import { dismissStartupIntro } from './startupIntroHelpers';
import { buildVisualSaveJson, gotoWithSaveAndQuery, mainMenuPlayButton } from './visualScreenHelpers';

/*
 * Settings opened in a run is a fixed z-24 layer on <body>; its own confirms are OverlayModals whose backdrop is z-21.
 * Before `.confirmLayer` (2026-12-05) the unsaved-changes confirm opened unseen behind the shell: a player changed a
 * setting, pressed Back, and nothing seemed to happen (on a phone the tap went to the shell's own Back and Save).
 * Import and delete are hidden in a run, so this confirm is the one a player can reach there.
 */

test.beforeEach(async ({ page }) => {
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: 1, at: '2026-10-11T00:00:00Z' } } })
    );
});

/** Labels of the buttons in `root` that are not the topmost element at their own centre. */
const coveredButtons = (root: Locator): Promise<string[]> =>
    root.evaluate((node) =>
        Array.from(node.querySelectorAll('button')).flatMap((button) => {
            const r = button.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return hit && (hit === button || button.contains(hit)) ? [] : [(button.textContent ?? '').trim()];
        })
    );

const SIZES = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'phone', width: 390, height: 844 }
] as const;

for (const size of SIZES) {
    test(`the unsaved-settings confirm stands over the in-run settings (${size.name})`, async ({ page }) => {
        test.setTimeout(600_000);
        await page.setViewportSize({ width: size.width, height: size.height });
        await gotoWithSaveAndQuery(page, buildVisualSaveJson(true), '');
        await dismissStartupIntro(page);
        await mainMenuPlayButton(page).click({ force: true });
        await page.getByRole('button', { name: 'Start run', exact: true }).click();
        await expectGameplayReady(page);

        await openRunMenuItem(page, 'settings');
        const shell = page.getByTestId('settings-modal-shell');
        await expect(shell).toBeVisible();
        const categoryMenu = page.getByTestId('settings-category-menu');
        if (await categoryMenu.isVisible().catch(() => false)) await categoryMenu.selectOption('audio');
        else await shell.getByRole('button', { name: 'Audio', exact: true }).click();
        const range = shell.locator('input[type="range"]:visible').first();
        await range.focus();
        await range.press('ArrowLeft');
        const dock = page.getByTestId('settings-action-dock');
        await expect(dock.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
        await dock.getByRole('button', { name: 'Back', exact: true }).click();

        const unsaved = page.getByTestId('settings-unsaved-back-modal');
        await expect(unsaved).toBeVisible();
        await expect.poll(() => coveredButtons(unsaved), { timeout: 10_000 }).toEqual([]);
        // A real click reaches it, and Cancel leaves the page open with the change still unsaved.
        await unsaved.getByRole('button', { name: 'Cancel', exact: true }).click({ timeout: 10_000 });
        await expect(unsaved).toBeHidden();
        await expect(shell).toBeVisible();
        await expect(dock.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
    });
}
