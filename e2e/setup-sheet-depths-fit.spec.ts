import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { MAX_DEPTH } from '../src/shared/depth-rules';
import { describeFit } from './uiFit';
import { findUnreachableControls } from './uiReachability';
import { dismissStartupIntro } from './startupIntroHelpers';
import { installFakePad, pressPad } from './fakeGamepad';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * The run setup sheet with the Depths open (the Warden has fallen, `setup-depth-ladder` shows).
 *
 * `ui-fit-contract.spec.ts` measures the sheet on a profile that has never beaten the Warden, so the
 * Depths group never joined it there; with the Depths open the sheet scrolled on phones, upright
 * and sideways (2026-12-15). This sweep opens them, bans two relics (the shelf line under the
 * groups) and asks at each phone size and a tablet: no scrollbar, nothing past the fold, every
 * control reachable, and Start run in the window. Screenshots in
 * `test-results/setup-sheet-depths-fit/` (or `SETUP_FIT_SHOTS`).
 */

const FOLDS = ['kits', 'depth', 'vows', 'pacing'] as const;
type Fold = (typeof FOLDS)[number];

/** Which groups fold at each size: upright phones fold all but the camp picker, sideways only the kits and the Depth, the rest none. */
const VIEWPORTS: ReadonlyArray<{ id: string; width: number; height: number; folds: readonly Fold[] }> = [
    { id: 'phone-390x844', width: 390, height: 844, folds: FOLDS },
    { id: 'phone-375x667', width: 375, height: 667, folds: FOLDS },
    { id: 'landscape-844x390', width: 844, height: 390, folds: ['kits', 'depth'] },
    { id: 'landscape-667x375', width: 667, height: 375, folds: ['kits', 'depth'] },
    { id: 'tablet-834x1112', width: 834, height: 1112, folds: [] },
    { id: 'steamdeck-1280x800', width: 1280, height: 800, folds: [] },
    { id: 'desktop-1440x900', width: 1440, height: 900, folds: [] }
];

const SHOTS = process.env.SETUP_FIT_SHOTS?.trim() || 'test-results/setup-sheet-depths-fit';

/** The heavy profile: every Depth open and two relics banned, so every optional line is on the sheet. */
const depthsOpenSave = (): string => {
    const save = JSON.parse(buildVisualSaveJson(true)) as Record<string, unknown>;
    return JSON.stringify({
        ...save,
        relicBans: ['cinder_heart', 'frenzy_dial'],
        playerStats: {
            bestFloorNoPowers: 0,
            encorePairKeysLastRun: [],
            descent: { wardenClears: 3, deepestFloor: 60, deepestActId: 'abyss', deepestDreadTierId: 'coming', bestDepth: MAX_DEPTH }
        },
        unlocks: ['descent:endless']
    });
};

/** Boot once on the heavy profile and go to Choose Your Path. */
const arrive = async (page: Page): Promise<void> => {
    await gotoWithSave(page, depthsOpenSave());
    await dismissStartupIntro(page);
    await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 180_000 });
    await mainMenuPlayButton(page).click({ force: true });
};

/** Open the sheet afresh (closing it first if it is open), so it lays out at the window it has now with every fold shut. */
const openSheet = async (page: Page): Promise<void> => {
    const sheet = page.getByTestId('classic-setup-sheet');
    if (await sheet.isVisible()) {
        await sheet.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(sheet).toBeHidden({ timeout: 15_000 });
    }
    const launch = page.getByRole('region', { name: /recommended run/i });
    await expect(launch).toBeVisible({ timeout: 30_000 });
    await launch.getByRole('button', { name: /^set up your run$/i }).click({ force: true });
    await expect(page.getByRole('dialog', { name: /set up your run/i })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('setup-depth-ladder')).toBeAttached();
    await page.waitForTimeout(600);
};

/**
 * What does not fit at the window the page has now: the fit contract's report on the sheet, and Start run outside
 * the window. Only the sheet is judged: Choose Your Path behind it is a page of its own, and at 375x667 it scrolls
 * with or without the sheet (its library list is the fit contract's to judge). Its Challenges row (2026-12-18)
 * put the page's lower sections past the fold behind the sheet at every phone size, which is that page's report,
 * not this one's.
 */
const failuresHere = async (page: Page, label: string): Promise<string[]> => {
    const fit = await describeFit(page, '[data-testid="classic-setup-sheet"]');
    const report = {
        ...fit,
        scrollers: fit.scrollers.filter((row) => row.startsWith('[overlay-modal-body]')),
        unreachable: await findUnreachableControls(page)
    };
    const failures = Object.entries(report)
        .filter(([, rows]) => rows.length > 0)
        .map(([kind, rows]) => `${label}: ${kind} - ${rows.join(' | ')}`);
    const start = page.getByTestId('classic-setup-sheet').getByRole('button', { name: 'Start run', exact: true });
    const box = await start.boundingBox();
    const size = page.viewportSize();
    if (!box || !size || box.y < 0 || box.y + box.height > size.height || box.x < 0 || box.x + box.width > size.width) {
        failures.push(`${label}: Start run is not in the window (${JSON.stringify(box)})`);
    }
    // The shelf line (two relics banned) under the groups it shares columns with, never in a row a folded group left free.
    const misplaced = await page.getByTestId('setup-relic-bans').evaluate((line) => {
        const shelf = line.getBoundingClientRect();
        if (shelf.height === 0) return [];
        return Array.from(line.closest('[role="dialog"]')?.querySelectorAll('fieldset') ?? [])
            .map((group) => ({ group, box: group.getBoundingClientRect() }))
            .filter(({ box }) => box.height > 0 && box.left < shelf.right && box.right > shelf.left && box.bottom > shelf.top + 1)
            .map(({ group }) => group.getAttribute('data-group') ?? '?');
    });
    if (misplaced.length > 0) failures.push(`${label}: the shelf line is above ${misplaced.join(', ')}`);
    return failures;
};

test.describe('run setup sheet with the Depths open', () => {
    test.describe.configure({ retries: 0 });

    test('fits every phone, sideways phone and tablet without scrolling', async ({ page }) => {
        test.setTimeout(600_000);
        const failures: string[] = [];
        await arrive(page);
        for (const viewport of VIEWPORTS) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await openSheet(page);
            // Where the groups fold, every state a player can leave it in: all shut, then each one open in turn.
            const folds: Fold[] = [];
            for (const fold of FOLDS) if ((await page.getByTestId(`setup-fold-${fold}`).count()) > 0) folds.push(fold);
            expect(folds, `${viewport.id}: the groups that fold`).toEqual(viewport.folds);
            for (const state of ['shut', ...folds] as const) {
                const fold = state === 'shut' ? null : page.getByTestId(`setup-fold-${state}`);
                if (fold && state !== 'shut') {
                    // By keyboard, as a pad's confirm presses it: focus the line and press Enter.
                    await fold.focus();
                    await page.keyboard.press('Enter');
                    await expect(fold).toHaveAttribute('aria-expanded', 'true');
                    // One open at a time, and the others step aside until it shuts.
                    for (const other of folds.filter((held) => held !== state)) {
                        await expect(page.getByTestId(`setup-fold-${other}`)).toHaveAttribute('aria-expanded', 'false');
                        await expect(page.getByTestId(`setup-fold-${other}`)).toBeHidden();
                    }
                    await expect(page.locator(`#${await fold.getAttribute('aria-controls')}`).locator('input, select').first()).toBeVisible();
                    await page.waitForTimeout(300);
                }
                const label = state === 'shut' ? viewport.id : `${viewport.id} (${state} open)`;
                const rows = await failuresHere(page, label);
                // The fold lines are buttons in the groups' legends: axe has its say on each state, serious and critical only.
                const { violations } = await new AxeBuilder({ page }).include('[data-testid="classic-setup-sheet"]').analyze();
                for (const violation of violations.filter((held) => held.impact === 'serious' || held.impact === 'critical')) {
                    rows.push(`${label}: axe ${violation.id} - ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
                }
                for (const row of rows) console.log(`FIT ${row}`);
                failures.push(...rows);
                await page.screenshot({ path: `${SHOTS}/${viewport.id}${state === 'shut' ? '' : `-${state}-open`}.png` });
                if (fold) {
                    // Shut it again from the same line: every fold is back.
                    await page.keyboard.press('Enter');
                    await expect(fold).toHaveAttribute('aria-expanded', 'false');
                    for (const other of folds) await expect(page.getByTestId(`setup-fold-${other}`)).toBeVisible();
                }
            }
        }
        expect(failures, 'the setup sheet with the Depths open does not fit').toEqual([]);
    });

    /*
     * A pad walks the folded sheet: the D-pad reaches a fold line, A opens it, the D-pad goes on into what it
     * opened and on to Start run. The pad's A presses the focused element (`gamepadNavigation.ts`), so a fold
     * is a real button for it as it is for a keyboard.
     */
    test('a pad opens a fold, reaches what it opened and reaches Start run', async ({ page }) => {
        test.setTimeout(300_000);
        const DPAD_DOWN = 13;
        const BUTTON_A = 0;
        await installFakePad(page);
        await page.setViewportSize({ width: 375, height: 667 });
        await arrive(page);
        await openSheet(page);
        const focusedTestId = (): Promise<string> =>
            page.evaluate(() => document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? '');
        const walkTo = async (want: (id: string, name: string) => boolean, what: string): Promise<void> => {
            for (let step = 0; step < 12; step += 1) {
                const id = await focusedTestId();
                const name = await page.evaluate(() => (document.activeElement?.textContent ?? '').trim());
                if (want(id, name)) return;
                await pressPad(page, DPAD_DOWN);
            }
            throw new Error(`the pad never reached ${what} (on ${await focusedTestId()})`);
        };
        await pressPad(page, DPAD_DOWN);
        await walkTo((id) => id === 'setup-fold-vows', 'the Vows line');
        await pressPad(page, BUTTON_A);
        await expect(page.getByTestId('setup-fold-vows')).toHaveAttribute('aria-expanded', 'true');
        // On into the vows it opened: A takes the first.
        await pressPad(page, DPAD_DOWN);
        await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type ?? '')).toBe('checkbox');
        await pressPad(page, BUTTON_A);
        await expect(page.getByTestId('setup-fold-vows')).toContainText('Scholar');
        await page.screenshot({ path: `${SHOTS}/pad-phone-375x667-vows-open.png` });
        await walkTo((_id, name) => name === 'Start run', 'Start run');
    });
});
