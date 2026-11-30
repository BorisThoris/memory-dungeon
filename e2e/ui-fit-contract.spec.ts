import { expect, test, type Page } from '@playwright/test';
import { choosePathLibraryModes } from '../src/shared/run-mode-catalog';
import { openModeDetail, openPlayablePathFixture, openRunMenuItem } from './playablePathHelpers';
import { describeFit } from './uiFit';
import { findUnreachableControls } from './uiReachability';
import { dismissStartupIntro } from './startupIntroHelpers';
import { dealEveryTraitFaceUp, measureTraitMarks, openTraitMarkBoard } from './traitMarkLegibility';
import {
    buildPopulatedProfileSaveJson,
    buildVisualSaveJson,
    gotoWithSave,
    mainMenuPlayButton,
    openLevel1Play,
    waitLevel1PlayReady
} from './visualScreenHelpers';

/**
 * The fit contract: every screen states what it has to say inside the window it is given.
 *
 * Three ways a screen can break that, all of them things this project has shipped before:
 * a scrollbar (the page grew instead of adapting), text below the 12px floor (it shrank
 * instead of adapting), and text cut off behind an ellipsis or a clamp (it hid what it had
 * to say). A panel laid out past the bottom edge is the fourth: content that exists but
 * cannot be reached, which is worse than a scrollbar rather than better than one.
 */

const VIEWPORTS = [
    { id: 'desktop', width: 1440, height: 900 },
    // The Steam Deck's native panel. Every screen has to fit it for Deck Verified, and it is the
    // one size in this list that a launch checklist names outright.
    { id: 'steamdeck', width: 1280, height: 800 },
    { id: 'laptop', width: 1024, height: 768 },
    { id: 'tablet', width: 834, height: 1112 },
    { id: 'phone', width: 390, height: 844 },
    { id: 'landscape', width: 812, height: 375 }
] as const;

/** What each report key means when it is not empty, so a failure names the defect and not a field. */
const FAILURE_KIND = {
    belowFold: 'panels past the bottom edge',
    clipped: 'text cut off instead of laid out',
    covered: 'text another element paints over',
    overlapping: 'text leaves that share pixels',
    scrollers: 'scrollbars',
    undersized: 'text below the 12px floor',
    unreachable: 'controls a click cannot reach'
} as const;

/**
 * Collect what does not fit at ONE viewport. It returns rather than asserts, and that is the point.
 *
 * It used to assert per viewport, so the sweep stopped at the first window that failed and the
 * later ones were never measured. That cost four generations in a row: a desktop clip on the floor
 * clear hid a phone defect, a tablet overflow on game over hid a phone one, and a stale locator on
 * the mode sheet hid a landscape clip - each "fixed, and now a new failure appeared" was really one
 * of a queue that had been there all along, invisible because nothing looked past the head of it.
 * Collecting every viewport and asserting once at the end turns one run into the whole list.
 */
const fitFailures = async (page: Page, label: string, viewport: string): Promise<string[]> => {
    const report = { ...(await describeFit(page)), unreachable: await findUnreachableControls(page) };
    const summary = `${label} @ ${viewport}`;
    const failures: string[] = [];
    // Name what broke as it is found, so a CI log says which element on which screen.
    for (const [kind, rows] of Object.entries(report)) {
        if (rows.length > 0) {
            console.log(`FIT ${summary} | ${kind}: ${rows.join(' | ')}`);
            const what = FAILURE_KIND[kind as keyof typeof FAILURE_KIND] ?? kind;
            failures.push(`${summary}: ${what} - ${rows.join(' | ')}`);
        }
    }
    return failures;
};

/**
 * `arrive` runs once per viewport for screens a navigation can reach cheaply. `settle` runs
 * after each resize for surfaces that cost a whole 3D run to reach: the run starts once and
 * the window changes around it, which is also closer to what a player does when they turn
 * their phone mid-run.
 */
const atEverySize = async (
    page: Page,
    label: string,
    arrive: () => Promise<void>,
    settle?: () => Promise<void>,
    /**
     * For a MOMENT rather than a screen (the floor clear plays its beat and moves on): a reading
     * counts only if this still holds when it is finished, and the window is arrived at again if
     * not. Read once, the route choices were reported as covering the board when the run had
     * already gone on to the next floor's study intro (2026-10-16).
     */
    stillThere?: () => Promise<boolean>
): Promise<void> => {
    if (settle) {
        await arrive();
    }
    const failures: string[] = [];
    for (const viewport of VIEWPORTS) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        let reading: string[] | null = null;
        for (let attempt = 0; attempt < (stillThere ? 3 : 1) && reading === null; attempt += 1) {
            if (settle) {
                await settle();
            } else {
                await arrive();
            }
            await page.waitForTimeout(700);
            const rows = await fitFailures(page, label, viewport.id);
            if (!stillThere || (await stillThere())) reading = rows;
        }
        if (reading === null) throw new Error(`${label} @ ${viewport.id}: the moment never held still long enough to measure`);
        failures.push(...reading);
    }
    // One assertion for the whole sweep: every window that failed, not just the first.
    expect(failures, `${label}: does not fit every window`).toEqual([]);
};

test.describe('UI fit contract', () => {
    test.describe.configure({ retries: 0 });

    // One test per screen: each gets its own page, so a long sweep cannot pile five
    // viewports' worth of 3D board contexts into a single browser session.
    const MENU_SCREENS = [
        ['collection', /^collection$/i],
        ['profile', /^profile$/i],
        ['inventory', /^inventory$/i],
        ['codex', /^codex$/i],
        ['settings', /^settings$/i]
    ] as const;

    test('main menu fits every window', async ({ page }) => {
        test.setTimeout(300_000);
        const save = buildVisualSaveJson(true);
        await atEverySize(page, 'main menu', async () => {
            await gotoWithSave(page, save);
            await mainMenuPlayButton(page).waitFor({ state: 'visible', timeout: 30_000 });
        });
    });

    for (const [label, button] of MENU_SCREENS) {
        test(`${label} fits every window`, async ({ page }) => {
            test.setTimeout(300_000);
            // Profile grows with play: a full run history and a record per mode. Checking it on a
            // save that has never finished a run only proves the empty state fits.
            const save = label === 'profile' ? buildPopulatedProfileSaveJson(true) : buildVisualSaveJson(true);
            await atEverySize(page, label, async () => {
                await gotoWithSave(page, save);
                await mainMenuPlayButton(page).waitFor({ state: 'visible', timeout: 30_000 });
                await page.getByRole('button', { name: button }).click();
                await page.waitForTimeout(500);
            });
        });
    }

    test('optional play options fit every window', async ({ page }) => {
        test.setTimeout(300_000);
        const save = buildVisualSaveJson(true);
        await atEverySize(page, 'play options', async () => {
            await gotoWithSave(page, save);
            await mainMenuPlayButton(page).waitFor({ state: 'visible', timeout: 30_000 });
            await page.getByRole('button', { name: 'Play', exact: true }).click();
            await page.waitForTimeout(800);
        });
    });

    /*
     * ST-5: the trait marks read on the Deck. Fitting is not enough for a mark - it has to be big
     * enough to count on a 7-inch screen - so the Deck's window measures each face-up trait card's
     * mark on the floor where traits arrive (4) and on the Descent's densest board (60).
     */
    test('trait marks read at 7 inches on the Deck', async ({ page }) => {
        test.setTimeout(420_000);
        const deck = VIEWPORTS.find((viewport) => viewport.id === 'steamdeck')!;
        await page.setViewportSize({ width: deck.width, height: deck.height });
        await openTraitMarkBoard(page);
        const failures: string[] = [];
        for (const floor of [4, 60]) {
            const faceUp = await dealEveryTraitFaceUp(page, floor);
            const report = await measureTraitMarks(page, faceUp, `floor ${floor} @ ${deck.id}`);
            for (const row of report.rows) console.log(`TRAIT MARK ${row}`);
            failures.push(...report.failures);
        }
        expect(failures, failures.join('\n')).toEqual([]);
    });

    test('the board fits every window', async ({ page }) => {
        test.setTimeout(420_000);
        await atEverySize(
            page,
            'gameplay',
            async () => {
                await openLevel1Play(page);
                await waitLevel1PlayReady(page);
            },
            async () => {
                await page.waitForTimeout(600);
            }
        );
    });

    for (const [label, arrive] of [
        ['pause', async (page: Page) => {
            await page.keyboard.press('p');
        }],
        ['shortcuts', async (page: Page) => {
            await page.keyboard.press('F1');
        }]
    ] as const) {
        test(`${label} fits every window`, async ({ page }) => {
            test.setTimeout(420_000);
            await atEverySize(
                page,
                label,
                async () => {
                    await openLevel1Play(page);
                    await waitLevel1PlayReady(page);
                },
                async () => {
                    await arrive(page);
                    await page.waitForTimeout(400);
                }
            );
        });
    }

    for (const item of ['inventory', 'codex', 'settings'] as const) {
        test(`in-run ${item} fits every window`, async ({ page }) => {
            test.setTimeout(420_000);
            await atEverySize(
                page,
                `in-run ${item}`,
                async () => {
                    await openLevel1Play(page);
                    await waitLevel1PlayReady(page);
                },
                async () => {
                    const surfaceTestId =
                        item === 'settings' ? 'settings-shell-panel' : item === 'inventory' ? 'inventory-meta-frame-run' : 'codex-screen';
                    const surface = page.getByTestId(surfaceTestId);
                    if (!(await surface.isVisible().catch(() => false))) {
                        await openRunMenuItem(page, item);
                    }
                    await page.waitForTimeout(500);
                }
            );
        });
    }

    /*
     * Four seats is the crowded case for the run bar: it is the widest the HUD ever gets, and it
     * broke at 812x375 the first time it was measured — the full seat names pushed the stat row
     * past the right edge and took the mutator chip with them. Held to the contract at every size,
     * because a shared game is played on whatever is on the table.
     */
    test('a four-seat run bar fits every window', async ({ page }) => {
        test.setTimeout(420_000);
        const save = buildVisualSaveJson(true);
        await atEverySize(
            page,
            'pass and play',
            async () => {
                await gotoWithSave(page, save);
                await mainMenuPlayButton(page).waitFor({ state: 'visible', timeout: 30_000 });
                await mainMenuPlayButton(page).click();
                await page.waitForTimeout(800);
                // Filter rather than hunt: the browse grid is paged to fit, and on a phone that is
                // one card per page out of thirteen.

                await page.waitForTimeout(500);
                await page.getByRole('button', { name: /pass and play/i }).first().click();
                const detail = page.getByRole('dialog', { name: /pass and play/i });
                await detail.waitFor({ state: 'visible', timeout: 20_000 });
                await detail.getByRole('button', { name: /^4 players$/i }).click();
                await page.getByTestId('run-shell').waitFor({ state: 'visible', timeout: 30_000 });
                await page.waitForTimeout(1200);
            },
            async () => {
                await page.waitForTimeout(700);
            }
        );
    });

    /*
     * The sheet belongs to the library cards: Classic is the recommended run and sits on the launch
     * panel, which has a setup door rather than a detail sheet. Which library mode is asked for is
     * read off the catalog rather than written here, because the last name written here was
     * 'Puzzle' - a mode the catalog has not held since it collapsed to two (task #208) - and the
     * spec failed for many generations on a mode that did not exist. A name in a test is a claim
     * about the game, and this one had stopped being true without anything saying so.
     */
    test('the mode detail sheet fits every window', async ({ page }) => {
        test.setTimeout(420_000);
        const save = buildVisualSaveJson(true);
        const libraryMode = choosePathLibraryModes()[0];
        if (!libraryMode) {
            throw new Error('the mode detail sheet has no library mode to open: the catalog is down to the hero row');
        }
        await atEverySize(page, `mode detail (${libraryMode.title})`, async () => {
            await gotoWithSave(page, save);
            await mainMenuPlayButton(page).waitFor({ state: 'visible', timeout: 30_000 });
            await openModeDetail(page, libraryMode.title);
            await page.waitForTimeout(500);
        });
    });

    /*
     * Gen 111 retired the Dungeon Showcase card: it was Classic on a staged board with records off,
     * and that became the setup sheet's "do not record" option. This case used to click a
     * main-menu button of that name, which no longer exists, and timed out at every size reading
     * as a load problem rather than a stale locator. The sheet is the surface that replaced it,
     * and it is a real dialog with two vows, a clock, a pace, a joker and a record toggle, so it
     * is the one that has to fit.
     */
    test('the run setup sheet fits every window', async ({ page }) => {
        test.setTimeout(420_000);
        const save = buildVisualSaveJson(true);
        await atEverySize(page, 'run setup sheet', async () => {
            await gotoWithSave(page, save);
            await dismissStartupIntro(page);
            await mainMenuPlayButton(page).click({ force: true });
            const launch = page.getByRole('region', { name: /recommended run/i });
            await expect(launch).toBeVisible({ timeout: 15_000 });
            await launch.getByRole('button', { name: /^set up your run$/i }).click({ force: true });
            await expect(page.getByRole('dialog', { name: /set up your run/i })).toBeVisible({ timeout: 15_000 });
            await page.waitForTimeout(600);
        });
    });

    for (const fixture of [
        'floorClearWithRouteChoices',
        'gameOver'
    ] as const) {
        test(`${fixture} fits every window`, async ({ page }) => {
            // These two reach their screen by playing a run, once per viewport. On a slow machine
            // that is two runs in one test, and a 420s cap was timing out mid-sweep — which reads
            // as a failure with no report of what did not fit.
            test.setTimeout(720_000);
            await atEverySize(page, fixture, async () => {
                // The floor clear is a moment: hold its beat (a dev-only seam in `GameScreen`) so
                // every window measures the beat rather than whatever the run has moved on to.
                if (fixture === 'floorClearWithRouteChoices') {
                    await page.addInitScript(() => {
                        (window as Window & { __e2eHoldFloorClearBeat?: boolean }).__e2eHoldFloorClearBeat = true;
                    });
                }
                // The dev-only fixture hook can miss a beat right after a navigation.
                try {
                    await openPlayablePathFixture(page, fixture);
                } catch {
                    await page.waitForTimeout(1500);
                    await openPlayablePathFixture(page, fixture);
                }
                if (fixture === 'floorClearWithRouteChoices') {
                    await page.evaluate(() => {
                        (window as Window & { __e2eHoldFloorClearBeat?: boolean }).__e2eHoldFloorClearBeat = true;
                    });
                }
                if (fixture === 'gameOver') {
                    // The run-end cinematic slams its verdict in with an overshoot and moves on; the
                    // screen a player reads is the held one with the choices. Read mid-slam, "JOURNEY
                    // OVER" on the Deck was a frame of animation past the bottom edge (2026-10-16).
                    await page
                        .getByTestId('run-end-cinematic-choices')
                        .waitFor({ state: 'visible', timeout: 15_000 });
                }
                await page.waitForTimeout(700);
            }, undefined, fixture === 'floorClearWithRouteChoices'
                ? async () => (await page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run?.status)) === 'levelComplete'
                : undefined);
        });
    }
});
