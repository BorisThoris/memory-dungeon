import { expect, test } from '@playwright/test';
import { GLOBAL_RECORD_API_URL } from '../src/shared/global-record-config';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/**
 * The endgame surfaces (`docs/product/ENDGAME_HOOKS_2026-12-17.md`): each start's kit mark on the setup sheet, and after a
 * felled Warden the results screen's epilogue and "What waits below". Screenshots in `test-results/endgame-chase/`.
 */
const OUT = 'test-results/endgame-chase';

/** A profile that has felled the Warden: Depth 5 open, the plain start marked at Depth 4 and the Seer's Satchel at 2. */
const deepSave = (): string => {
    const save = JSON.parse(buildVisualSaveJson(true)) as Record<string, unknown>;
    return JSON.stringify({
        ...save,
        unlocks: ['descent:endless'],
        playerStats: {
            bestFloorNoPowers: 0,
            encorePairKeysLastRun: [],
            descent: { wardenClears: 3, deepestFloor: 52, deepestActId: 'abyss', deepestDreadTierId: null, bestDepth: 5 },
            kitMarks: { plain: 4, seer: 2 }
        }
    });
};

test('kit marks on the setup sheet, and the epilogue and chase list after the Warden falls', async ({ page }) => {
    test.setTimeout(600_000);
    const errors: string[] = [];
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    // The global record (`globalRecord.ts`) answers from here, out of this run's reach: no claim dialog, nothing sent out.
    await page.route(`${GLOBAL_RECORD_API_URL}/record`, async (route) => {
        await route.fulfill({ json: { record: { name: 'Keeper', score: 999_999_999, at: '2026-12-01T00:00:00Z' } } });
    });
    await gotoWithSave(page, deepSave());
    await expect(mainMenuPlayButton(page)).toBeVisible({ timeout: 360_000 });

    // The setup sheet: the Depths open, so the kits are a row of tiles; the plain start and the Seer carry their marks.
    await mainMenuPlayButton(page).click({ force: true });
    await page.getByRole('button', { name: 'Set up your run', exact: true }).click();
    const sheet = page.getByTestId('classic-setup-sheet');
    await expect(sheet.getByTestId('setup-kit-mark-none')).toHaveText('4');
    await expect(sheet.getByTestId('setup-kit-mark-seer')).toHaveText('2');
    await expect(sheet.getByTestId('setup-kit-mark-sapper')).toHaveCount(0);
    await expect(sheet.getByTestId('setup-kit-chosen-mark')).toHaveText('Marked: the Warden fell to this start at Depth 4.');
    await page.screenshot({ path: `${OUT}/01-setup-sheet-1280x720.png` });

    // A Sapper's Pouch run felled the Warden at Depth 4, went on into Endless, and the rent collected.
    await page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { createNewRun, createRunSummary, finishMemorizePhase } = await import('/src/shared/game-core.ts');
        const base = finishMemorizePhase(createNewRun(0, { runSeed: 424242 }));
        const run = createRunSummary(
            { ...base, status: 'gameOver', runEndReason: 'rent_unpaid', endless: true, wardenOutcome: 'cleared', depth: 4, startingKit: 'sapper', stats: { ...base.stats, highestLevel: 46, totalScore: 1_234_567 } },
            []
        );
        useAppStore.setState({ run, view: 'gameOver', runStartSaveData: useAppStore.getState().saveData });
    });
    // The run-end cinematic first, as a player meets it; its record button opens the results.
    await page.getByTestId('run-end-cinematic-record').click();
    const epilogue = page.getByTestId('game-over-epilogue');
    await expect(epilogue).toContainText('Then you went on, until the depths collected.');
    const chase = page.getByTestId('game-over-chase');
    await expect(chase).toBeVisible();
    await expect(chase.locator('[data-chase-row="next_depth"]')).toContainText('Depth 5');
    await expect(chase.locator('[data-chase-row="kit_marks"]')).toContainText('Sapper');
    await expect(chase.locator('[data-chase-row="endless"]')).toContainText('floor 52');
    for (const [width, height] of [[1280, 720], [390, 844], [844, 390]] as const) {
        await page.setViewportSize({ width, height });
        await epilogue.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${OUT}/02-results-epilogue-${width}x${height}.png` });
        await chase.scrollIntoViewIfNeeded();
        const box = await chase.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(-1);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
        await page.screenshot({ path: `${OUT}/03-results-chase-${width}x${height}.png` });
    }
    expect(errors).toEqual([]);
});
