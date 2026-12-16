import type { Page } from '@playwright/test';

/**
 * The slim run bar (2026-10-06) moved the realm chip, the resonance strip hung under it and the cast
 * guide into the collapsed run-details disclosure: a player opens the details (···) to see them.
 * Open the details the way a player does, unless they are already open.
 */
export const openRunDetails = async (page: Page, timeout?: number): Promise<void> => {
    const details = page.getByTestId('run-details');
    if (!(await details.evaluate((node) => (node as HTMLDetailsElement).open, undefined, { timeout }))) {
        await details.locator(':scope > summary').click({ timeout });
    }
};

/** Open the run details, then press Casts. */
export const openCastGuide = async (page: Page, timeout?: number): Promise<void> => {
    await openRunDetails(page, timeout);
    await page.getByTestId('element-cast-guide').click({ timeout });
};
