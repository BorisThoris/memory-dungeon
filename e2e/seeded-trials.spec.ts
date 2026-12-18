import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { weeklySeedForWeekKey, weeklyWeekKeyUtc } from '../src/shared/daily-seed';
import { trialModifierName, weeklyTrialModifiers } from '../src/shared/trial-modifiers';
import { expectGameplayReady, openModeLibrary } from './playablePathHelpers';
import { installFakePad, pressPad } from './fakeGamepad';
import { openChooseYourPath } from './visualScreenHelpers';

/**
 * The weekly trial and the authored challenges (`daily-seed.ts`, `authored-challenges.ts`) from the menu: entry III names the
 * week and its modifiers and starts the week's run by keyboard; entry IV opens the Challenges sheet, whose list starts a
 * challenge by keyboard, and by pad (a fake controller, `fakeGamepad.ts`). Screenshots at 1280x720 and 390x844 in
 * `test-results/seeded-trials/`.
 */

const DIR = 'test-results/seeded-trials';
const PAD_A = 0;
const DPAD_DOWN = 13;

test.beforeEach(async ({ page }) => {
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: Number.MAX_SAFE_INTEGER, at: '2026-10-11T00:00:00Z' } } })
    );
});

const runState = (page: Page) =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { run, saveData } = useAppStore.getState();
        return {
            seed: run?.runSeed ?? null,
            mark: run?.dailySeed ?? null,
            challengeId: run?.challengeId ?? null,
            kit: run?.startingKit ?? null,
            depth: run?.depth ?? 0,
            wild: run?.wildMenuRun === true,
            contract: run?.activeContract ?? null,
            weeks: saveData.playerStats?.weeklyTrial?.days ?? []
        };
    });

const toMenu = (page: Page) =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        useAppStore.getState().goToMenu();
    });

/** Tab until `target` holds the focus: the keyboard's own way down the page. */
const tabTo = async (page: Page, testId: string): Promise<void> => {
    for (let step = 0; step < 80; step += 1) {
        if (await page.evaluate((id) => document.activeElement?.getAttribute('data-testid') === id, testId)) return;
        await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reached ${testId}`);
};

/** Press the pad's down until `target` holds the focus. */
const padTo = async (page: Page, testId: string): Promise<void> => {
    for (let step = 0; step < 40; step += 1) {
        if (await page.evaluate((id) => document.activeElement?.getAttribute('data-testid') === id, testId)) return;
        await pressPad(page, DPAD_DOWN);
    }
    throw new Error(`the pad never reached ${testId}`);
};

test.describe('Seeded trials and challenges', () => {
    test('the week’s trial and a challenge start from the menu by keyboard (1280x720)', async ({ page }) => {
        test.setTimeout(600_000);
        mkdirSync(DIR, { recursive: true });
        await page.setViewportSize({ width: 1280, height: 720 });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(`console: ${message.text().slice(0, 200)}`);
        });

        await openModeLibrary(page);
        const week = weeklyWeekKeyUtc(Date.now());
        const entry = page.getByTestId('choose-path-weekly-trial');
        await expect(entry).toBeVisible();
        await expect(entry.getByTestId('choose-path-weekly-trial-note')).toContainText('UTC');
        await expect(entry.getByTestId('choose-path-weekly-trial-modifiers').locator('li')).toHaveText(weeklyTrialModifiers(week).map(trialModifierName));
        await expect(page.getByTestId('choose-path-challenges-note')).toContainText('0 of 10 completed');
        await entry.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${DIR}/desktop-01-entries.png` });

        await tabTo(page, 'choose-path-weekly-trial-start');
        await page.keyboard.press('Enter');
        await expectGameplayReady(page);
        const started = await runState(page);
        expect(started.mark).toEqual({ dateKey: week, counted: true });
        expect(started.seed).toBe(weeklySeedForWeekKey(week));
        const kit = weeklyTrialModifiers(week).find((modifier) => modifier.kind === 'kit');
        expect(started.kit).toBe(kit?.kind === 'kit' ? kit.kit : null);
        expect(started.weeks).toEqual([expect.objectContaining({ dateKey: week, ended: false })]);
        // The run details name the trial and its modifiers.
        await page.getByTestId('run-details').locator('summary').click();
        await expect(page.getByTestId('hud-trial')).toContainText("This week's trial");
        await page.screenshot({ path: `${DIR}/desktop-02-week-run-details.png` });

        // Back to the menu in the same session (a fresh load would read the boot save, not this one).
        await toMenu(page);
        await openChooseYourPath(page);
        await expect(page.getByTestId('choose-path-weekly-trial-note')).toContainText('Counted');
        await tabTo(page, 'choose-path-challenges-open');
        await page.keyboard.press('Enter');
        const sheet = page.getByTestId('challenges-sheet');
        await expect(sheet).toBeVisible();
        await expect(sheet.getByTestId('challenge-list').locator('li')).toHaveCount(10);
        await page.screenshot({ path: `${DIR}/desktop-03-challenges.png` });
        await tabTo(page, 'challenge-twin_vows-start');
        await page.keyboard.press('Enter');
        await expectGameplayReady(page);
        const challenge = await runState(page);
        expect(challenge.challengeId).toBe('twin_vows');
        expect(challenge.mark).toBeNull();
        expect(challenge.contract).toMatchObject({ noShuffle: true, maxPinsTotalRun: 10 });
        await page.getByTestId('run-details').locator('summary').click();
        await expect(page.getByTestId('hud-challenge')).toContainText('Twin Vows');
        await page.screenshot({ path: `${DIR}/desktop-04-challenge-run.png` });
        expect(errors).toEqual([]);
    });

    test('a challenge starts by pad, and the entries and the sheet fit a phone (390x844)', async ({ page }) => {
        test.setTimeout(600_000);
        mkdirSync(DIR, { recursive: true });
        await installFakePad(page);
        await page.setViewportSize({ width: 390, height: 844 });
        await openModeLibrary(page);
        const entry = page.getByTestId('choose-path-weekly-trial');
        await entry.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${DIR}/phone-01-entries.png` });
        await page.getByTestId('choose-path-challenges').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${DIR}/phone-02-challenges-entry.png` });
        // Nothing on the page is wider than the phone.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);

        await page.getByTestId('choose-path-challenges-open').focus();
        await pressPad(page, PAD_A);
        const sheet = page.getByTestId('challenges-sheet');
        await expect(sheet).toBeVisible();
        await page.screenshot({ path: `${DIR}/phone-03-challenges-sheet.png` });
        await padTo(page, 'challenge-sappers_oath-start');
        await page.screenshot({ path: `${DIR}/phone-04-challenges-sheet-focus.png` });
        await pressPad(page, PAD_A);
        await expectGameplayReady(page);
        expect((await runState(page)).challengeId).toBe('sappers_oath');
        await page.screenshot({ path: `${DIR}/phone-05-challenge-run.png` });
    });
});
