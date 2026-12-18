import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { buildPopulatedProfileSaveJson, gotoWithSave, waitForMainMenuPlay } from './visualScreenHelpers';
import { installFakePad, pressPad } from './fakeGamepad';

/**
 * The trials' calendar on the Profile (`TrialCalendarSheet.tsx`, `trial-calendar.ts`): a seeded save with days and a week
 * played, the clock fixed at 2026-12-24 12:00 UTC. The sheet opens by keyboard and by pad (a fake controller), walks day to
 * day on the arrows and the d-pad, and fits at 1280x720, 1280x800, 390x844 and 844x390 with no text under 12px.
 * Screenshots in `test-results/trial-calendar/`.
 */

const DIR = 'test-results/trial-calendar';
const NOW = new Date('2026-12-24T12:00:00Z');
const PAD_A = 0;
const PAD_B = 1;
const DPAD_UP = 12;
const DPAD_LEFT = 14;
const SIZES = [
    [1280, 720],
    [1280, 800],
    [390, 844],
    [844, 390]
] as const;

const day = (dateKey: string, extra: Record<string, unknown> = {}) => ({ dateKey, rulesVersion: 130, score: 4_210, floor: 23, ended: true, ...extra });

const calendarSave = (): string => {
    const save = JSON.parse(buildPopulatedProfileSaveJson(true)) as Record<string, unknown> & { playerStats: Record<string, unknown> };
    return JSON.stringify({
        ...save,
        playerStats: {
            ...save.playerStats,
            dailySeed: {
                daysPlayed: 9,
                days: [
                    day('20261030', { score: 1_200, floor: 9 }),
                    day('20261114', { rank: 220 }),
                    day('20261201', { rank: 88 }),
                    day('20261202', { score: 5_030, floor: 27 }),
                    day('20261218', { score: 9_900, floor: 44 }),
                    day('20261220', { score: 12_400, floor: 60, wardenFelled: true, rank: 3 }),
                    day('20261222', { ended: false, score: 0, floor: 0 }),
                    day('20261223', { score: 980, floor: 7 }),
                    day('20261224', { score: 2_100, floor: 14, rank: 41 })
                ]
            },
            weeklyTrial: { daysPlayed: 1, days: [day('2026W51', { score: 7_700, floor: 31, rank: 12 })] }
        }
    });
};

const focusedTestId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? null);

const tabTo = async (page: Page, testId: string): Promise<void> => {
    for (let step = 0; step < 80; step += 1) {
        if ((await focusedTestId(page)) === testId) return;
        await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reached ${testId}`);
};

const padUntil = async (page: Page, button: number, done: (id: string | null) => boolean, what: string): Promise<void> => {
    for (let step = 0; step < 30; step += 1) {
        if (done(await focusedTestId(page))) return;
        await pressPad(page, button);
    }
    throw new Error(`the pad never reached ${what}`);
};

const openProfile = async (page: Page): Promise<void> => {
    await page.clock.setFixedTime(NOW);
    await gotoWithSave(page, calendarSave());
    await waitForMainMenuPlay(page, 180_000);
    await page.getByRole('button', { name: /^profile$/i }).click();
    await expect(page.getByTestId('profile-screen')).toBeVisible();
};

/** The sheet inside the window, and every line of text in it at or above the 12px floor. */
const expectSheetFits = async (page: Page, width: number, height: number): Promise<void> => {
    const sheet = page.getByTestId('trial-calendar-sheet');
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height + 1);
    const small = await sheet.evaluate((root) =>
        [...root.querySelectorAll<HTMLElement>('*')]
            .filter((element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== ''))
            .filter((element) => element.getClientRects().length > 0)
            .map((element) => ({ text: (element.textContent ?? '').trim().slice(0, 40), px: Number.parseFloat(getComputedStyle(element).fontSize) }))
            .filter((entry) => entry.px < 12)
    );
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
};

test.describe('The trials calendar on the Profile', () => {
    test('opens by keyboard, walks the days on the arrows, shows the weeks, and fits at every size', async ({ page }) => {
        test.setTimeout(600_000);
        mkdirSync(DIR, { recursive: true });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(`console: ${message.text().slice(0, 200)}`);
        });
        await page.setViewportSize({ width: 1280, height: 720 });
        await openProfile(page);

        await tabTo(page, 'profile-ledger-runs');
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('profile-daily-seed-record')).toContainText('9 days played');
        await tabTo(page, 'profile-trial-calendar-open');
        await page.screenshot({ path: `${DIR}/01-profile-calendar-link-1280x720.png` });
        await page.keyboard.press('Enter');
        const sheet = page.getByTestId('trial-calendar-sheet');
        await expect(sheet).toBeVisible();
        await expect(sheet.getByTestId('trial-calendar-streak')).toHaveText('9 of the last 60 days played · 3 days in a row');
        await expect(sheet.getByTestId('trial-calendar-detail-place')).toHaveText('Place 41, provisional until December 25, 00:00 UTC');

        // The sheet opens on the one day that holds the tab stop, today; the arrows walk from it.
        await expect.poll(() => focusedTestId(page)).toBe('trial-calendar-day-20261224');
        await page.keyboard.press('ArrowLeft');
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261223');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261221');
        await page.keyboard.press('ArrowLeft');
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261220');
        await expect(sheet.getByTestId('trial-calendar-detail-result')).toHaveText('floor 60, 12,400 score, the Warden fell');
        await expect(sheet.getByTestId('trial-calendar-detail-place')).toHaveText('Place 3 when posted');
        await expect(sheet.getByTestId('trial-calendar-day-20261220')).toHaveAttribute('aria-label', /Sunday, December 20, 2026\. floor 60, 12,400 score, the Warden fell\. modifier: .+\. Place 3 when posted/);
        await page.screenshot({ path: `${DIR}/02-days-warden-day-1280x720.png` });
        // Up a week twice: into the days before the modifiers began.
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowUp');
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261206');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowUp');
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261130');
        await expect(sheet.getByTestId('trial-calendar-detail-modifier')).toHaveText('No modifier: a plain Classic board');

        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await page.getByTestId('trial-calendar-day-20261130').scrollIntoViewIfNeeded();
            await expectSheetFits(page, width, height);
            // Wide, and sideways on a phone, the three months stand side by side; upright on a phone they stack.
            const tops = await sheet.locator('[role="grid"]').evaluateAll((grids) => grids.map((grid) => Math.round(grid.getBoundingClientRect().top)));
            expect(tops).toHaveLength(3);
            expect(new Set(tops).size).toBe(width >= 800 ? 1 : 3);
            await page.screenshot({ path: `${DIR}/03-days-${width}x${height}.png` });
        }

        await page.setViewportSize({ width: 1280, height: 720 });
        await page.keyboard.press('Shift+Tab');
        await tabTo(page, 'trial-calendar-tab-weeks');
        await page.keyboard.press('Enter');
        await expect(sheet.getByTestId('trial-calendar-week-2026W52')).toContainText('Not played yet');
        await expect(sheet.getByTestId('trial-calendar-week-2026W51')).toContainText('Place 12 when posted');
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await expectSheetFits(page, width, height);
            await page.screenshot({ path: `${DIR}/04-weeks-${width}x${height}.png` });
        }

        await page.keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
        expect(await focusedTestId(page)).toBe('profile-trial-calendar-open');
        expect(errors).toEqual([]);
    });

    test('opens by pad and walks the days on the d-pad (390x844 and 844x390)', async ({ page }) => {
        test.setTimeout(600_000);
        mkdirSync(DIR, { recursive: true });
        await installFakePad(page);
        await page.setViewportSize({ width: 390, height: 844 });
        await openProfile(page);

        await page.getByTestId('profile-ledger-runs').focus();
        await pressPad(page, PAD_A);
        await page.getByTestId('profile-trial-calendar-open').focus();
        await pressPad(page, PAD_A);
        const sheet = page.getByTestId('trial-calendar-sheet');
        await expect(sheet).toBeVisible();
        // The sheet opens on today, the grid's one stop.
        await expect.poll(() => focusedTestId(page)).toBe('trial-calendar-day-20261224');
        await pressPad(page, DPAD_LEFT);
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261223');
        await pressPad(page, DPAD_UP);
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261216');
        await page.screenshot({ path: `${DIR}/05-pad-390x844.png` });

        await page.setViewportSize({ width: 844, height: 390 });
        await pressPad(page, DPAD_LEFT);
        expect(await focusedTestId(page)).toBe('trial-calendar-day-20261215');
        await expectSheetFits(page, 844, 390);
        await page.screenshot({ path: `${DIR}/06-pad-844x390.png` });

        // Up off the window's first week, the grid hands the d-pad back and the ring walks out to the sheet's tabs.
        await padUntil(page, DPAD_UP, (id) => id?.startsWith('trial-calendar-tab-') === true, "the sheet's tabs");
        await pressPad(page, PAD_B);
        await expect(sheet).toHaveCount(0);
    });
});
