import { expect, type Page } from '@playwright/test';
import { withBootDiagnostics } from './bootMilestones';

export async function dismissStartupIntro(page: Page): Promise<void> {
    const intro = page.getByRole('dialog', { name: /startup relic intro/i });
    const playButton = page
        .getByRole('group', { name: /primary actions/i })
        .getByRole('button', { name: /^play$/i });
    const firstBootSheet = page.locator('[role="dialog"][data-testid="memory-help-note"], [role="dialog"][data-testid="flashing-lights-notice"]');
    /*
     * Skip the intro whenever it is up, not only if it already was when this was called: on a cold or
     * loaded dev server the app shell mounts seconds after `domcontentloaded`, and an intro that appeared
     * after one early look was left to run out on its own timers, which on a starved page took past
     * the 30 s below (2026-12-04, WSL VM at load 27). Pressed again if it is still up a few seconds later.
     */
    let lastSkipAt = 0;
    const skipIntroIfUp = async (): Promise<boolean> => {
        const introVisible = await intro.isVisible().catch(() => false);
        if (introVisible && Date.now() - lastSkipAt > 3_000) {
            lastSkipAt = Date.now();
            // Use the shipped keyboard skip path; a synthetic click does not fire pointerdown.
            await intro.press('Escape', { timeout: 2_000 }).catch(() => {});
        }
        return introVisible;
    };

    await withBootDiagnostics(page, 'waiting for the main menu (intro gone, Play visible)', () =>
        expect
        .poll(
            async () => ({
                introVisible: await skipIntroIfUp(),
                // On a phone a new player's first-boot note is a sheet over the menu (`MenuFirstBootNote.tsx`): the
                // menu behind it is inert and hidden from the accessibility tree, so Play is not found by role until
                // the note is put away. The menu is there all the same.
                playVisible: (await playButton.isVisible().catch(() => false)) || (await firstBootSheet.isVisible().catch(() => false))
            }),
            // 60 s, like the run HUD's wait: under load the boot's run assets reach their caps near 29 s
            // (`run-asset-capped:*` in the boot state), and a 30 s wait lost that race (2026-12-05, VM load 15-20).
            { timeout: 60_000, intervals: [80, 150, 300, 500] }
        )
        .toEqual({
            introVisible: false,
            playVisible: true
        })
    );

    // Main menu keeps `pointer-events: none` while the intro blur layer is applied; the a11y poll
    // above can pass before React removes that state, so Play clicks would be dropped (flaky under load).
    await withBootDiagnostics(page, 'waiting for the main menu to take clicks', () =>
        expect(page.locator('[data-e2e-menu-pointer="interactive"]')).toBeAttached({ timeout: 25_000 })
    );
}

/**
 * Puts away the menu's first-boot notes while they lie over it as a sheet (`MenuFirstBootNote.tsx`: below 601px wide
 * or 451px tall). A new player's menu on a phone opens under the flashing-light note and then the memory-help note; the
 * menu behind a sheet is inert, so Play is not there to see or press until "Got it" is. On a larger window the notes read
 * in the page beside the menu and are left alone. The notes' own fit is checked in `ui-fit-contract.spec.ts`.
 */
export async function putAwayFirstBootSheets(page: Page): Promise<void> {
    const sheet = page.locator('[role="dialog"][data-testid="memory-help-note"], [role="dialog"][data-testid="flashing-lights-notice"]');
    const playButton = page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i });
    // At most the two notes, one after the other; a third look only confirms the menu is clear.
    for (let i = 0; i < 3; i += 1) {
        // The next note (or the menu) takes a moment to come up after "Got it": wait for one of them, not a fixed time.
        await expect
            .poll(async () => (await sheet.first().isVisible().catch(() => false)) || (await playButton.isVisible().catch(() => false)), {
                timeout: 15_000
            })
            .toBe(true);
        if (!(await sheet.first().isVisible().catch(() => false))) return;
        await sheet.first().getByRole('button', { name: 'Got it' }).click();
        await expect(sheet.first()).toBeHidden({ timeout: 5_000 }).catch(() => {});
    }
}
