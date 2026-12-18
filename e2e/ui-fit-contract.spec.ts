import { expect, test, type Page } from '@playwright/test';
import { choosePathLibraryModes } from '../src/shared/run-mode-catalog';
import { openModeDetail, openPlayablePathFixture, openRunMenuItem } from './playablePathHelpers';
import { describeFit } from './uiFit';
import { findUnreachableControls } from './uiReachability';
import { dismissStartupIntro } from './startupIntroHelpers';
import { dealEveryTraitFaceUp, measureTraitMarks, openTraitMarkBoard } from './traitMarkLegibility';
import { auditScreen, PAD } from './deckAudit';
import { installFakePad, pressPad } from './fakeGamepad';
import {
    buildPopulatedProfileSaveJson,
    buildVisualSaveJson,
    gotoWithSave,
    mainMenuPlayButton,
    openChooseYourPath,
    waitForMainMenuPlay,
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
 * Give the live run the heaviest inventory a build reaches: of every relic the inventory can list,
 * the four whose words as it shows them are longest (a relic that awakens counts awake, a ranked one
 * at rank 3), the evolution with the longest line, and the three mutators with the longest
 * descriptions. Chosen by measuring the copy, not by name, so a longer relic written later is the
 * one tested. Rules 116 retires evolutions, but a run begun under older rules still shows the one it
 * made, so the evolution stays in: the fixture is the heavier of the two. Returns the titles the
 * inventory must show somewhere.
 */
const seedHeavyInventoryBuild = async (page: Page): Promise<{ titles: string[] }> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const relicRules = await import('/src/shared/run-relic-rules.ts');
        const snowball = await import('/src/shared/snowball-relic-rules.ts');
        const evolutionRules = await import('/src/shared/relic-evolution-rules.ts');
        const evolutionCopy = await import('/src/renderer/copy/relicEvolutionCopy.ts');
        const { MUTATOR_CATALOG } = await import('/src/shared/game-catalog.ts');
        const run = useAppStore.getState().run;
        if (!run) throw new Error('no run to give a heavy build');
        const camp = new Set<string>(relicRules.campUpgradeIdsFor(run));
        const ids = [
            ...new Set<string>([
                ...camp,
                ...relicRules.CURIO_RELIC_IDS,
                ...snowball.SNOWBALL_RELIC_IDS,
                ...[...relicRules.DECIDING_RELICS, ...relicRules.STREAK_RELICS, ...relicRules.POOL_RELIC_DEFINITIONS].map((relic) => relic.id)
            ])
        ];
        type Id = Parameters<typeof relicRules.relicDefinition>[0];
        const shown = (id: string): { id: string; words: number; awake: boolean } => {
            const relic = id as Id;
            const title = relicRules.relicDefinition(relic).title;
            if (camp.has(id)) {
                return { id, words: title.length + relicRules.campUpgradeBenefit(relic as never, 3, run).length, awake: false };
            }
            if (snowball.isSnowballRelicId(id) && snowball.relicAwakens(run, id)) {
                const awakening = snowball.awakeningDefinition(id);
                return { id, words: awakening.title.length + awakening.body.length, awake: true };
            }
            return { id, words: title.length + relicRules.relicText(relic, run).body.length, awake: false };
        };
        const relics = ids.map(shown).sort((a, b) => b.words - a.words).slice(0, relicRules.RELIC_SLOTS);
        const lines = evolutionCopy.EVOLUTION_LINES as Record<string, string>;
        const evolution = [...evolutionRules.EVOLUTIONS].sort((a, b) => (lines[b.id] ?? '').length - (lines[a.id] ?? '').length)[0]!;
        const mutators = Object.values(MUTATOR_CATALOG)
            .filter((entry) => entry && typeof entry.description === 'string')
            .sort((a, b) => b.description.length - a.description.length)
            .slice(0, 3);
        useAppStore.setState({
            run: {
                ...run,
                relics: relics.map((relic) => relic.id) as never,
                storePurchases: { ...(run.storePurchases ?? {}), ...Object.fromEntries(relics.filter((relic) => camp.has(relic.id)).map((relic) => [relic.id, 3])) },
                awakened: relics.filter((relic) => relic.awake).map((relic) => relic.id) as never,
                evolutions: [evolution.id],
                activeMutators: mutators.map((entry) => entry.id) as never
            }
        });
        return {
            titles: [
                ...relics.map((relic) => (relic.awake ? snowball.awakeningDefinition(relic.id as never).title : relicRules.relicDefinition(relic.id as Id).title)),
                evolution.title,
                ...mutators.map((entry) => entry.title)
            ]
        };
    });

/**
 * One page of the tabbed inventory, held to the contract the way a page that may scroll is held.
 *
 * A page that fits is held to the whole contract (`fitFailures`), scrollbar included. A page that
 * does not fit (`data-scrolls` on the tab panel: a heavy build's Upgrades sideways on a phone is
 * several times the ~180px page) may scroll, but only as a deliberate scroll:
 * - the tab panel is the one scroller on the screen (no nested scroller, no scrolling body around it);
 * - at the top the page says there is more (`data-more-below`, the chevron), and at the end it stops saying so;
 * - a real wheel over the page moves it;
 * - every chip and every line of text in it can be scrolled fully into the page, uncovered;
 * - everything else in the contract (text size, overlap, covered, clipped outside the page, reach) still holds.
 * Text the page's own edge cuts while scrolled is what a scroll is, so only that is excused.
 * `allowScroll` false holds a page that must fit (the Charges: the actions a player opens it for).
 */
const inventoryPageFailures = async (
    page: Page,
    label: string,
    viewport: string,
    shoot: (suffix: string) => Promise<unknown>,
    allowScroll: boolean
): Promise<string[]> => {
    const panel = page.getByTestId('inventory-tab-panel');
    const scrolls = (await panel.getAttribute('data-scrolls')) === 'true';
    const chevron = page.getByTestId('inventory-more-below');
    const summary = `${label} @ ${viewport}`;
    if (!scrolls || !allowScroll) {
        const failures = await fitFailures(page, label, viewport);
        if (!scrolls && (await chevron.count()) > 0) failures.push(`${summary}: a "more below" chevron on a page that fits`);
        if (scrolls && !allowScroll) failures.push(`${summary}: this page must fit and it scrolls`);
        await shoot('');
        return failures;
    }
    const failures: string[] = [];
    await panel.evaluate((el) => {
        el.scrollTop = 0;
    });
    await page.waitForTimeout(200);
    const inPage = await panel.evaluate((root) => {
        const name = (el: Element): string => {
            const testId = el.getAttribute('data-testid');
            const text = (el.textContent ?? '').trim().slice(0, 32);
            return testId ? `[${testId}] ${text}` : `${el.tagName.toLowerCase()} ${text}`;
        };
        return { self: name(root), within: Array.from(root.querySelectorAll('*')).map(name) };
    });
    const within = new Set(inPage.within);
    const report = { ...(await describeFit(page)), unreachable: await findUnreachableControls(page) };
    for (const [kind, rows] of Object.entries(report)) {
        const kept = rows.filter((row) => {
            if (kind === 'scrollers') return row !== inPage.self;
            // Cut by the page's edge, or laid out below the window inside the page: what scrolling is for.
            if (kind === 'clipped' || kind === 'belowFold') return !within.has(row);
            return true;
        });
        if (kept.length > 0) {
            console.log(`FIT ${summary} | ${kind}: ${kept.join(' | ')}`);
            failures.push(`${summary}: ${FAILURE_KIND[kind as keyof typeof FAILURE_KIND] ?? kind} - ${kept.join(' | ')}`);
        }
    }
    if ((await panel.getAttribute('data-more-below')) !== 'true' || !(await chevron.isVisible())) {
        failures.push(`${summary}: the page scrolls and nothing at its top says there is more below`);
    }
    await shoot('top');
    const box = await panel.boundingBox();
    if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, 120);
        await page.waitForTimeout(300);
        const moved = await panel.evaluate((el) => el.scrollTop);
        if (moved <= 0) failures.push(`${summary}: a wheel over the page does not scroll it`);
    }
    const unreachable = await panel.evaluate(async (root) => {
        const bad: string[] = [];
        // Each chip and each line of text, not the wrappers that hold a whole section.
        const targets = Array.from(root.querySelectorAll('li, h2, p, strong, span, dt, dd, button')).filter(
            (el) => (el.textContent ?? '').trim().length > 0 && el.getBoundingClientRect().height > 0 && !el.querySelector('li, h2, p, dl')
        );
        for (const el of targets) {
            el.scrollIntoView({ block: 'nearest' });
            await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
            const page = root.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            const label = `${el.tagName.toLowerCase()} ${(el.textContent ?? '').trim().slice(0, 40)}`;
            if (r.height > page.height + 1) {
                bad.push(`${label}: taller than the page (${Math.round(r.height)}px in ${Math.round(page.height)}px)`);
                continue;
            }
            if (r.top < page.top - 1 || r.bottom > page.bottom + 1 || r.bottom > window.innerHeight + 1) {
                bad.push(`${label}: never wholly inside the page`);
                continue;
            }
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 8));
            if (top && top !== el && !el.contains(top) && !top.contains(el)) bad.push(`${label}: covered when scrolled to`);
        }
        return bad;
    });
    if (unreachable.length > 0) failures.push(`${summary}: not reachable by scrolling - ${unreachable.join(' | ')}`);
    await panel.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(300);
    if ((await panel.getAttribute('data-more-below')) === 'true' || (await chevron.count()) > 0) {
        failures.push(`${summary}: at the end of the page it still says there is more below`);
    }
    await shoot('end');
    await panel.evaluate((el) => {
        el.scrollTop = 0;
    });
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
            await waitForMainMenuPlay(page);
        });
    });

    /*
     * The menu's first-boot notes (`MenuFirstBootNote.tsx`): owed to a new player, so the sweep above, on a save that
     * is owed none, never saw them. In the page the memory-help note scrolled the menu on every phone and left 7px at
     * 1280x720 (2026-12-14). Its own sizes: a 1280x720 desktop window (690 inside its title bar) and the small phones
     * besides the contract's. The note has to be on screen in full, with "Got it" in reach, and the menu still fit.
     */
    const NOTE_VIEWPORTS = [
        { id: 'desktop', width: 1440, height: 900 },
        { id: '1280x720', width: 1280, height: 720 },
        { id: '1280x720-window', width: 1280, height: 690 },
        { id: 'laptop', width: 1024, height: 768 },
        { id: 'phone-375', width: 375, height: 812 },
        { id: 'phone-360', width: 360, height: 640 },
        { id: 'landscape', width: 812, height: 375 }
    ] as const;
    const FIRST_BOOT_NOTES = [
        // Reduce Motion on: the flashing-light note is not owed, so the memory-help note shows straight away.
        { label: 'memory-help note', testId: 'memory-help-note', save: buildVisualSaveJson(false, true), dismiss: 'Got it' },
        { label: 'flashing-light note', testId: 'flashing-lights-notice', save: buildVisualSaveJson(false, false), dismiss: 'Got it' }
    ] as const;
    for (const note of FIRST_BOOT_NOTES) {
        test(`main menu with the ${note.label} fits every window`, async ({ page }) => {
            // Seven cold boots: a loaded VM takes up to a minute a boot.
            test.setTimeout(600_000);
            const failures: string[] = [];
            for (const viewport of NOTE_VIEWPORTS) {
                await page.setViewportSize({ width: viewport.width, height: viewport.height });
                await gotoWithSave(page, note.save);
                await dismissStartupIntro(page);
                const shown = page.getByTestId(note.testId);
                await expect(shown, `${note.label} @ ${viewport.id}: shown`).toBeVisible({ timeout: 60_000 });
                await page.waitForTimeout(700);
                failures.push(...(await fitFailures(page, `main menu with the ${note.label}`, viewport.id)));
                const box = await shown.boundingBox();
                const button = await shown.getByRole('button', { name: note.dismiss }).boundingBox();
                if (!box || box.y < 0 || box.y + box.height > viewport.height + 1 || box.x < 0 || box.x + box.width > viewport.width + 1) {
                    failures.push(`${note.label} @ ${viewport.id}: not all on screen (${JSON.stringify(box)})`);
                }
                if (!button || button.y + button.height > viewport.height + 1) {
                    failures.push(`${note.label} @ ${viewport.id}: "${note.dismiss}" out of reach`);
                }
            }
            expect(failures, `main menu with the ${note.label}: does not fit every window`).toEqual([]);
        });
    }

    for (const [label, button] of MENU_SCREENS) {
        test(`${label} fits every window`, async ({ page }) => {
            test.setTimeout(300_000);
            // Profile grows with play: a full run history and a record per mode. Checking it on a
            // save that has never finished a run only proves the empty state fits.
            const save = label === 'profile' ? buildPopulatedProfileSaveJson(true) : buildVisualSaveJson(true);
            await atEverySize(page, label, async () => {
                await gotoWithSave(page, save);
                await waitForMainMenuPlay(page);
                await page.getByRole('button', { name: button }).click();
                await page.waitForTimeout(500);
            });
        });
    }

    /*
     * Choose Your Path (`ChooseYourPathScreen`). The weekly trial and the Challenges (entries III and IV, bd918b75)
     * put entries V and VI below the fold of every phone, behind the page's own scroller: 221px at 390x844, 271 at
     * 375x667, 93 at 844x390 and 130 at 667x375 (2026-12-18). Nothing here measured the page, so nothing said so.
     * Its sizes: the contract's, the small upright phone, both sideways phones, and the 1280x720 and 1920x1080
     * desktops. The clock stands on the day of the next year whose daily and weekly modifiers are the longest
     * (`Today: Depth 1: Short study`, three weekly marks under September's date), so the entries are at their
     * tallest. The page is arrived at once and the window changes around it, as a phone turned in the hand.
     * At every size: the fit report, every entry wholly in the window, every control reached by Tab inside the
     * window, and by the d-pad (`auditScreen`, the Deck audit's breadth-first walk with the shipping navigation).
     */
    const CHOOSE_PATH_VIEWPORTS = [
        ...VIEWPORTS,
        { id: 'phone-375x667', width: 375, height: 667 },
        { id: 'sideways-844x390', width: 844, height: 390 },
        { id: 'sideways-667x375', width: 667, height: 375 },
        { id: '1280x720', width: 1280, height: 720 },
        { id: '1920x1080', width: 1920, height: 1080 }
    ] as const;
    const CHOOSE_PATH_NOW = new Date('2027-09-25T12:00:00Z');
    const CHOOSE_PATH_ENTRIES = [
        'choose-path-launcher',
        'choose-path-daily-seed',
        'choose-path-daily-seed-modifier',
        'choose-path-weekly-trial',
        'choose-path-challenges',
        'mode-pass-and-play',
        'choose-path-shared-run'
    ] as const;

    test('choose your path fits every window', async ({ page }) => {
        test.setTimeout(420_000);
        await installFakePad(page);
        await page.clock.setFixedTime(CHOOSE_PATH_NOW);
        await gotoWithSave(page, buildVisualSaveJson(true));
        await waitForMainMenuPlay(page, 180_000);
        await openChooseYourPath(page);
        const failures: string[] = [];
        for (const viewport of CHOOSE_PATH_VIEWPORTS) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            await page.waitForTimeout(700);
            const summary = `choose your path @ ${viewport.id}`;
            await page.screenshot({ path: `test-results/ui-fit/choose-path-${viewport.width}x${viewport.height}.png` });
            failures.push(...(await fitFailures(page, 'choose your path', viewport.id)));
            for (const testId of CHOOSE_PATH_ENTRIES) {
                const box = await page.getByTestId(testId).boundingBox();
                if (!box || box.y < -1 || box.y + box.height > viewport.height + 1 || box.x < -1 || box.x + box.width > viewport.width + 1) {
                    failures.push(`${summary}: ${testId} not wholly in the window (${JSON.stringify(box)})`);
                }
            }
            // Tab, from nothing focused, through every control of the page: each one focused, inside the window.
            const tabbed = await page.evaluate(() => {
                const screen = document.querySelector('[data-testid="choose-path-screen"]');
                const controls = Array.from(screen?.querySelectorAll<HTMLElement>('button, input, select, a[href]') ?? []).filter(
                    (el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0
                );
                return controls.length;
            });
            const reached = new Set<string>();
            const outside: string[] = [];
            for (let press = 0; press < tabbed * 2 + 8; press += 1) {
                await page.keyboard.press('Tab');
                const at = await page.evaluate(() => {
                    const el = document.activeElement as HTMLElement | null;
                    if (!el || !el.closest('[data-testid="choose-path-screen"]')) return null;
                    const r = el.getBoundingClientRect();
                    const key = `${el.tagName.toLowerCase()}#${el.getAttribute('data-testid') ?? ''}[${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 32)}]`;
                    return { key, inside: r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 };
                });
                if (!at) continue;
                reached.add(at.key);
                if (!at.inside) outside.push(at.key);
            }
            if (reached.size < tabbed) failures.push(`${summary}: Tab reached ${reached.size} of ${tabbed} controls`);
            if (outside.length > 0) failures.push(`${summary}: Tab focused outside the window - ${[...new Set(outside)].join(' | ')}`);
            // The d-pad: every control reachable from where the pad's focus lands.
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            await pressPad(page, PAD.down);
            const deck = await auditScreen(page, 'test-results/ui-fit/choose-path-pad', `choose-path-${viewport.id}`);
            if (deck.unreachable.length > 0) failures.push(`${summary}: the d-pad cannot reach - ${deck.unreachable.join(' | ')}`);
            if (deck.noRing.length > 0) failures.push(`${summary}: no focus ring on - ${deck.noRing.join(' | ')}`);
        }
        expect(failures, 'choose your path: does not fit every window').toEqual([]);
    });

    /*
     * Profile's runs over time (`run-trends.ts`): the fourth ledger tab, on a full history whose
     * rows carry the match counts and chains, so every card draws its line. The tab is chosen after
     * each resize; a screenshot per window goes to test-results/profile-trends/ to be looked at.
     */
    test('profile runs over time fit every window', async ({ page }) => {
        test.setTimeout(300_000);
        const save = buildPopulatedProfileSaveJson(true);
        await atEverySize(page, 'profile trends', async () => {
            await gotoWithSave(page, save);
            await waitForMainMenuPlay(page);
            await page.getByRole('button', { name: /^profile$/i }).click();
            await page.getByTestId('profile-ledger-trends').click();
            await expect(page.getByTestId('profile-run-trends')).toBeVisible();
            await expect(page.getByTestId('profile-run-trend-chart-floor')).toBeVisible();
            await page.waitForTimeout(500);
            const size = page.viewportSize();
            await page.screenshot({ path: `test-results/profile-trends/profile-trends-${size?.width}x${size?.height}.png` });
        });
    });

    test('optional play options fit every window', async ({ page }) => {
        // Six cold boots, like the mode detail and setup sheets beside it (420 s): on the VM at load 40-50 a boot took
        // 50-65 s (2026-12-15) and 300 s ran out at the sixth window's menu, before a single fit reading had failed.
        test.setTimeout(420_000);
        const save = buildVisualSaveJson(true);
        await atEverySize(page, 'play options', async () => {
            await gotoWithSave(page, save);
            await waitForMainMenuPlay(page);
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
     * The inventory of a build that has grown: four relics with the longest words the inventory
     * shows, an evolution and three mutators. The level-1 run above holds none of them, and a heavy
     * build scrolled at every desktop size while that test stayed green (757px of relics and
     * mutators in a 627px body at 1440x900, 2026-12-03). Every section is measured: where the
     * inventory splits into tabs, each tab is opened and measured, and every relic, the evolution
     * and every mutator has to be read on one of them.
     *
     * Held at every size. A desktop window fits outright, tabs or columns. A phone or a tablet held
     * upright gets the tabs, and there a page that cannot fit may scroll on purpose
     * (`inventoryPageFailures`): sideways on a phone the page is about 180px and this build's Upgrades
     * are several times that at the 12px floor, so splitting them further would only hide relics behind
     * more taps. The Charges page must fit at every size. Each tab's page height and scroll height is
     * printed (`HEAVY PAGE`).
     */
    test('in-run inventory of a heavy build fits every window, or scrolls one page on purpose', async ({ page }) => {
        test.setTimeout(600_000);
        await openLevel1Play(page);
        await waitLevel1PlayReady(page);
        // The other half of the switch: a light build keeps its two-column overview on a desktop window.
        // The tabs are for a build that would scroll, not a layout every desktop player is moved to.
        const lightTabs: string[] = [];
        for (const viewport of [{ id: 'fullhd', width: 1920, height: 1080 }, ...VIEWPORTS.slice(0, 3)]) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            if (!(await page.getByTestId('inventory-meta-frame-run').isVisible().catch(() => false))) {
                await openRunMenuItem(page, 'inventory');
            }
            await page.waitForTimeout(700);
            if ((await page.getByRole('tab').count()) > 0) lightTabs.push(viewport.id);
        }
        expect(lightTabs, 'a light build was moved to the tabs on a desktop window').toEqual([]);
        const expected = await seedHeavyInventoryBuild(page);
        console.log(`HEAVY BUILD ${JSON.stringify(expected)}`);
        const failures: string[] = [];
        const desktopIds: readonly string[] = ['fullhd', 'desktop', 'steamdeck', 'laptop'];
        for (const viewport of [{ id: 'fullhd', width: 1920, height: 1080 }, ...VIEWPORTS]) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            const compactWindow = !desktopIds.includes(viewport.id);
            const surface = page.getByTestId('inventory-meta-frame-run');
            if (!(await surface.isVisible().catch(() => false))) {
                await openRunMenuItem(page, 'inventory');
            }
            await page.waitForTimeout(700);
            const region = page.getByRole('region', { name: /^inventory$/i });
            const tabs = page.getByRole('tab');
            const tabCount = await tabs.count();
            const read = new Set<string>();
            const readNow = async (): Promise<void> => {
                const text = await region.innerText();
                for (const title of expected.titles) if (text.includes(title)) read.add(title);
            };
            const shoot = (name: string) =>
                page.screenshot({ path: `test-results/ui-fit/heavy-inventory-${viewport.width}x${viewport.height}-${name}.png` });
            if (tabCount === 0) {
                failures.push(...(await fitFailures(page, 'in-run inventory (heavy)', viewport.id)));
                await readNow();
                await shoot('columns');
            } else {
                for (let index = 0; index < tabCount; index += 1) {
                    const tab = tabs.nth(index);
                    const name = (await tab.innerText()).trim().toLowerCase();
                    await tab.click();
                    await expect(tab).toHaveAttribute('aria-selected', 'true');
                    await page.waitForTimeout(300);
                    const size = await page.getByTestId('inventory-tab-panel').evaluate((el) => `${el.clientHeight}/${el.scrollHeight}px`);
                    console.log(`HEAVY PAGE ${viewport.id} ${name}: page/content ${size}`);
                    await readNow();
                    failures.push(
                        ...(await inventoryPageFailures(
                            page,
                            `in-run inventory (heavy, ${name} tab)`,
                            viewport.id,
                            (suffix) => shoot(suffix ? `${name}-${suffix}` : name),
                            compactWindow && name !== 'charges'
                        ))
                    );
                }
                await tabs.first().click();
            }
            const unread = expected.titles.filter((title) => !read.has(title));
            if (unread.length > 0) failures.push(`in-run inventory (heavy) @ ${viewport.id}: never shown - ${unread.join(' | ')}`);
        }
        expect(failures, 'in-run inventory of a heavy build: neither fits nor scrolls a page on purpose').toEqual([]);
    });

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
                await waitForMainMenuPlay(page);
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
            await waitForMainMenuPlay(page);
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
            // These two reach their screen by playing a run, once per viewport: six boots and six
            // run loading screens in one test. A fixed cap timed out mid-sweep, which reads as a
            // failure with no report of what did not fit: 420s first, then 720s, which ran out at
            // the fifth window of six on the VM at load 50 (2026-12-15, about 2.5 min an arrival,
            // the loading screen alone up to its own 120s cap in `openPlayablePathFixture`). The
            // budget is per window.
            test.setTimeout(VIEWPORTS.length * 180_000);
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
