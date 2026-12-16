import type { Page } from '@playwright/test';

/**
 * The cast guide hangs under the realm chip, which the slim run bar (2026-10-06) moved into the
 * run-details disclosure: a player opens the details (···) and then presses Casts. Open the details
 * the way a player does, unless they are already open.
 */
export const openCastGuide = async (page: Page, timeout?: number): Promise<void> => {
    const details = page.getByTestId('run-details');
    if (!(await details.evaluate((node) => (node as HTMLDetailsElement).open, undefined, { timeout }))) {
        await details.locator(':scope > summary').click({ timeout });
    }
    await page.getByTestId('element-cast-guide').click({ timeout });
};
