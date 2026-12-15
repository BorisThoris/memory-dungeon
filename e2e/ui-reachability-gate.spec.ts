import { expect, test } from '@playwright/test';
import { buildPopulatedProfileSaveJson, buildVisualSaveJson, gotoWithSave, mainMenuPlayButton, waitForMainMenuPlay } from './visualScreenHelpers';
import { openPlayablePathFixture } from './playablePathHelpers';
import { openLevel1Play, waitLevel1PlayReady } from './visualScreenHelpers';
import { readFrameHiddenTileCount, waitForBoardPlayPhase } from './tileBoardGameFlow';
import { findUnreachableControls } from './uiReachability';
import { findAmbiguousControls } from './ambiguousControls';
import { CHROME_ANCHORED_BOARD_OVERLAYS, expectBoardOverlaysClearChrome } from './boardOverlayClearance';

/**
 * The fast half of the fit contract: does a click reach the thing it lands on.
 *
 * The full sweep asks this too, on every screen at six sizes — and takes half an hour, so nobody
 * runs it, which is how a browse grid nothing could click shipped on the Steam Deck's own panel.
 * This one reaches its screens from the menu rather than by playing runs, at the two sizes that
 * actually caught something, so it can sit in the routine path and answer in a couple of minutes.
 */

/*
 * The three that found real bugs: the Deck's panel, a phone held sideways, and a phone held
 * upright — where a browse card rendered at 44px inside a shorter frame, so its middle fell
 * outside the clip and the press landed on the wrapper instead.
 */
const VIEWPORTS = [
    { id: 'steamdeck', width: 1280, height: 800 },
    { id: 'landscape', width: 812, height: 375 },
    { id: 'phone', width: 390, height: 844 }
] as const;

const MENU_SCREENS = [
    ['collection', /^collection$/i],
    ['profile', /^profile$/i],
    ['inventory', /^inventory$/i],
    ['codex', /^codex$/i],
    ['settings', /^settings$/i]
] as const;

test.describe('every control a screen shows can be clicked', () => {
    test.describe.configure({ retries: 0 });

    for (const viewport of VIEWPORTS) {
        test(`the menu and its screens at ${viewport.id}`, async ({ page }) => {
            /*
             * Five cold boots, one per screen. A loaded VM takes up to about a minute a boot (2026-12-15, load 50-60:
             * the menu at 36 s, its run assets at 53 s), so 240 s ran out on the fourth or fifth; the budget is per boot.
             */
            test.setTimeout(MENU_SCREENS.length * 90_000);
            await page.setViewportSize({ width: viewport.width, height: viewport.height });

            // Profile is checked against a save with a full run history: it is the version of that
            // screen that can fail, and an empty one only proves the empty state is reachable.
            for (const [label, button] of MENU_SCREENS) {
                const save = label === 'profile' ? buildPopulatedProfileSaveJson(true) : buildVisualSaveJson(true);
                await gotoWithSave(page, save);
                // 60 s with the boot's milestones named on a timeout; a bare 30 s wait lost the race on a loaded machine.
                await waitForMainMenuPlay(page);
                expect(await findUnreachableControls(page), `main menu @ ${viewport.id}`).toEqual([]);

                await page.getByRole('button', { name: button }).click();
                await page.waitForTimeout(600);
                expect(await findUnreachableControls(page), `${label} @ ${viewport.id}`).toEqual([]);
                expect(await findAmbiguousControls(page), `${label} reads twice @ ${viewport.id}`).toEqual([]);
            }
        });

        test(`choose your path at ${viewport.id}`, async ({ page }) => {
            test.setTimeout(180_000);
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await gotoWithSave(page, buildVisualSaveJson(true));
            await waitForMainMenuPlay(page);
            await mainMenuPlayButton(page).click();
            await page.waitForTimeout(900);

            // The browse grid is the one that shipped broken: cards under the pager, on the panel
            // the release checklist names by name.
            expect(await findUnreachableControls(page), `choose your path @ ${viewport.id}`).toEqual([]);
        });
    }

    for (const viewport of VIEWPORTS) {
        test(`the board and its chrome at ${viewport.id}`, async ({ page }) => {
            // This one plays a floor to get there, which is the slowest arrival in the gate and the
            // first thing to time out when the machine is busy — a timeout says nothing about
            // whether a control was reachable, so the budget matches the run-driven fit tests.
            test.setTimeout(600_000);
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await openLevel1Play(page);
            await waitLevel1PlayReady(page);
            await page.waitForTimeout(1500);

            expect(await findUnreachableControls(page), `board @ ${viewport.id}`).toEqual([]);

            /*
             * The board's floating overlays position against measured chrome. The hook that
             * measures it named two CSS-module classes, the bar and the dock moved to another
             * module, and it published a clearance of zero every frame with nothing to say so —
             * so the trap toast went back to sitting on the score. A clearance of zero, or none
             * at all, means the measurement found no chrome.
             */
            const clearance = await page.evaluate(() => {
                const hud = document.querySelector('[data-testid="game-hud"]');
                const dock = document.querySelector('[data-testid="game-action-dock"]');
                const carrier = document.querySelector('[style*="--gameplay-hud-top-clearance"]');
                const read = (name: string): number =>
                    carrier ? Number.parseFloat(getComputedStyle(carrier).getPropertyValue(name)) || 0 : 0;
                return {
                    publishedTop: read('--gameplay-hud-top-clearance'),
                    publishedBottom: read('--gameplay-dock-bottom-clearance'),
                    hudBottom: hud ? Math.round(hud.getBoundingClientRect().bottom) : 0,
                    dockHeight: dock ? Math.round(dock.getBoundingClientRect().height) : 0
                };
            });

            /*
             * Whatever overlays this board happens to be showing sit below the chrome and only one
             * clearance below it. Measuring what is published is not the same as checking what it
             * moved: the stage inset made three overlays offset twice and every existing check
             * stayed green.
             */
            await expectBoardOverlaysClearChrome(page, CHROME_ANCHORED_BOARD_OVERLAYS, `board @ ${viewport.id}`);

            expect(clearance.hudBottom, `the HUD bar is on screen @ ${viewport.id}`).toBeGreaterThan(0);
            expect(clearance.publishedTop, `HUD clearance measured @ ${viewport.id}`).toBeGreaterThan(0);
            // Within a pixel of the chrome it is supposed to describe, not merely non-zero.
            expect(Math.abs(clearance.publishedTop - clearance.hudBottom)).toBeLessThanOrEqual(1);
            expect(Math.abs(clearance.publishedBottom - clearance.dockHeight)).toBeLessThanOrEqual(1);
        });
    }

    test('a pointer click on the board flips a tile', async ({ page }) => {
        test.setTimeout(600_000);
        await page.setViewportSize({ width: 1280, height: 800 });
        await openLevel1Play(page);
        await waitLevel1PlayReady(page);
        await waitForBoardPlayPhase(page);

        /*
         * The tiles are drawn by WebGL, so there is no element per tile to press and none of the
         * checks here can see one. The suite's own tile helper flips with the keyboard, so nothing
         * end to end proved that a mouse click picks a tile at all — the whole pointer path was
         * covered by unit tests over the picking maths and by nothing that clicks.
         *
         * So click real points across the board until one lands on a tile. Every point missing is
         * itself the failure: it means a press anywhere on the board picks nothing.
         */
        const frame = page.getByTestId('tile-board-frame');
        await expect(frame).toBeVisible();
        const box = await frame.boundingBox();
        expect(box, 'the board frame is on screen').not.toBeNull();

        const before = await readFrameHiddenTileCount(page);
        expect(before, 'the board starts with hidden tiles').toBeGreaterThan(0);

        const columns = [0.22, 0.5, 0.78];
        const rows = [0.3, 0.7];
        let flipped = false;
        for (const yFraction of rows) {
            for (const xFraction of columns) {
                await page.mouse.click(
                    Math.round((box?.x ?? 0) + (box?.width ?? 0) * xFraction),
                    Math.round((box?.y ?? 0) + (box?.height ?? 0) * yFraction)
                );
                await page.waitForTimeout(500);
                if ((await readFrameHiddenTileCount(page)) !== before) {
                    flipped = true;
                    break;
                }
            }
            if (flipped) {
                break;
            }
        }

        expect(flipped, 'a click somewhere on the board picks a tile').toBe(true);
    });

    test('the board tools answer a press', async ({ page }) => {
        // Same reason the board test carries a long budget: it plays a floor to get there.
        test.setTimeout(600_000);
        await page.setViewportSize({ width: 1280, height: 800 });
        await openLevel1Play(page);
        await waitLevel1PlayReady(page);
        await page.waitForTimeout(1500);

        /*
         * Hit-testing says a press can land on the control. It does not say the control does
         * anything, and those came apart twice this week in opposite directions: a browse card
         * that hit-tested fine and did nothing, and settings buttons that hit-tested as covered
         * and worked. The dock is the game's primary control surface and the only test that
         * pressed one of its tools wrapped its single assertion in `if (line.isVisible())`, so it
         * asserted nothing whenever the line was absent — which is the state it was guarding for.
         */
        const readBoard = () =>
            page.evaluate(() => {
                const dock = document.querySelector('[data-testid="game-action-dock"]');
                const line = document.querySelector('[data-testid="run-shell-line"]');
                return {
                    line: line ? (line.textContent ?? '').trim() : null,
                    tools: Array.from(dock?.querySelectorAll('button') ?? [])
                        .map((button) => ({
                            id: button.getAttribute('data-testid') ?? '',
                            disabled: button.hasAttribute('disabled'),
                            pressed: button.getAttribute('aria-pressed'),
                            text: (button.textContent ?? '').trim()
                        }))
                        .filter((tool) => tool.id.startsWith('tool-'))
                };
            });

        const opening = await readBoard();
        expect(opening.tools.length, 'the dock offers tools to press').toBeGreaterThan(0);

        const answered: string[] = [];
        const silent: string[] = [];
        for (const tool of opening.tools) {
            const before = await readBoard();
            const was = before.tools.find((candidate) => candidate.id === tool.id);
            if (!was || was.disabled) {
                // A tool with nothing to spend is not expected to answer; it is not silent either.
                continue;
            }
            /*
             * Say hello sits inside the floor resident's conversation, a closed <details> until the
             * player opens it: open it the way a player does, by its summary, then press.
             */
            const closedSummary = page.locator('details:not([open])', { has: page.getByTestId(tool.id) }).locator('summary');
            if ((await closedSummary.count()) > 0) {
                await closedSummary.first().click();
            }
            await page.getByTestId(tool.id).click({ force: true });
            await page.waitForTimeout(600);
            const after = await readBoard();
            const now = after.tools.find((candidate) => candidate.id === tool.id);

            /*
             * Three ways a press shows: the tool arms, it spends its charge and leaves the dock or
             * changes its count, or the run line says what happened.
             */
            const armed = now !== undefined && now.pressed !== was.pressed;
            const spent = now === undefined || now.text !== was.text;
            const said = after.line !== before.line;
            (armed || spent || said ? answered : silent).push(tool.id);
            const openResident = page.locator('details[open][data-testid="floor-resident"]');
            if ((await openResident.count()) > 0) {
                await openResident.getByRole('button', { name: 'Back to cards' }).click();
            }

            /*
             * Disarm by pressing the same tool again, not with Escape. Escape opens the run menu,
             * and every one of these actions is guarded on the view still being the board — so an
             * Escape between presses quietly made every later tool look dead, which is how this
             * loop first accused three working tools.
             */
            if (armed && now?.pressed === 'true') {
                await page.getByTestId(tool.id).click({ force: true });
                await page.waitForTimeout(300);
            }
        }

        expect(silent, 'every dock tool answers a press').toEqual([]);
        expect(answered.length, 'at least one tool was pressable').toBeGreaterThan(0);
    });

    /*
     * The screens a run actually passes through. The vendor's cards were clipped away entirely on
     * a phone held sideways — there was no way to buy anything — and only the half-hour sweep saw
     * it, because the fast checks all stop at the main menu. The fixtures reach these directly
     * instead of playing a floor to get to each one.
     */
    const RUN_FIXTURES = [
        'floorClearWithRouteChoices',
        'gameOver',
        // The board a chain is built on: suits on every back, the chain stat with its momentum
        // hint, and the stage that pulses on a break. Nothing here may sit where a click cannot reach.
        'cascadeClump'
    ] as const;

    for (const viewport of VIEWPORTS) {
        for (const fixture of RUN_FIXTURES) {
            test(`${fixture} at ${viewport.id}`, async ({ page }) => {
                /*
                 * A boot, then the run's loading screen (up to its own 120 s cap in `openPlayablePathFixture`; 42 s
                 * measured at load 50 on 2026-12-15), then the screen: 180 s left a slow loading screen no room.
                 */
                test.setTimeout(300_000);
                await page.setViewportSize({ width: viewport.width, height: viewport.height });
                /*
                 * The floor clear is a moment: it plays its beat and the run goes on. Hold the beat with the dev seam
                 * `GameScreen` keeps for this (as the fit contract does), so the reading is of the beat and not a race
                 * with it: on a loaded machine the beat ended during the run's loading-screen wait and the title was
                 * never seen (2026-12-15).
                 */
                if (fixture === 'floorClearWithRouteChoices') {
                    await page.addInitScript(() => {
                        (window as Window & { __e2eHoldFloorClearBeat?: boolean }).__e2eHoldFloorClearBeat = true;
                    });
                }
                // The dev-only fixture hook can miss a beat right after a navigation.
                const open = async (): Promise<void> => {
                    try {
                        await openPlayablePathFixture(page, fixture);
                    } catch {
                        await page.waitForTimeout(1500);
                        await openPlayablePathFixture(page, fixture);
                    }
                };
                await open();
                /*
                 * The floor clear continues by itself, into a deal whose board hit-tests as covered
                 * while it deals. Waiting for its title was not enough: on a loaded machine the beat
                 * ended between that wait and the reading (2026-11-04). A reading counts only if the
                 * screen is still up after it was taken.
                 */
                let unreachable: string[] = [];
                if (fixture === 'floorClearWithRouteChoices') {
                    const title = page.getByTestId('floor-clear-title');
                    for (let attempt = 0, measured = false; !measured; attempt += 1) {
                        if (attempt > 0) await open();
                        await title.waitFor({ state: 'visible', timeout: 30_000 });
                        unreachable = await findUnreachableControls(page);
                        measured = await title.isVisible();
                        expect(measured || attempt < 3, 'the floor clear outlasted a reading').toBe(true);
                    }
                } else {
                    await page.waitForTimeout(800);
                    unreachable = await findUnreachableControls(page);
                }
                expect(unreachable, `${fixture} @ ${viewport.id}`).toEqual([]);
                expect(await findAmbiguousControls(page), `${fixture} reads twice @ ${viewport.id}`).toEqual([]);

            });
        }
    }
});
