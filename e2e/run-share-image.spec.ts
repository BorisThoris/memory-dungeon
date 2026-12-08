import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { forceCurrentRunGameOverViaE2eHook, startClassicFromMenu } from './playablePathHelpers';

/**
 * "Save image" on the results screen (`RunShareImageButton`, `src/renderer/share/`): a run played from
 * the menu to its end, the button pressed, and the download checked to be a 1200x630 PNG. The card
 * is kept in `test-results/run-share-image/` to look at, beside a worst-case card (every relic slot,
 * the Warden fallen, TEST and assisted tags) drawn through the same function.
 */

const OUT = 'test-results/run-share-image';

test.beforeEach(async ({ page }) => {
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: Number.MAX_SAFE_INTEGER, at: '2026-10-11T00:00:00Z' } } })
    );
});

const pngSize = (bytes: Buffer): { width: number; height: number; signature: string; chunk: string } => ({
    signature: bytes.subarray(1, 4).toString('latin1'),
    chunk: bytes.subarray(12, 16).toString('latin1'),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20)
});

test('the results screen saves the run as a 1200x630 PNG card', async ({ page }) => {
    test.setTimeout(300_000);
    mkdirSync(OUT, { recursive: true });
    await startClassicFromMenu(page);
    await forceCurrentRunGameOverViaE2eHook(page);

    await page.getByTestId('run-end-cinematic-record').click();
    await page.getByTestId('game-over-run-details').locator('summary').click();
    const button = page.getByTestId('game-over-save-image');
    await expect(button).toBeVisible();
    await expect(page.getByTestId('game-over-copy-result')).toBeVisible();

    const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
    expect(download.suggestedFilename()).toMatch(/^memory-dungeon-floor-\d+-\d+\.png$/u);
    const path = `${OUT}/run-card.png`;
    await download.saveAs(path);
    expect(pngSize(readFileSync(path))).toEqual({ signature: 'PNG', chunk: 'IHDR', width: 1200, height: 630 });
    await expect(button).toHaveAttribute('data-share-image-state', /^(saved|copied)$/u);

    // The share area on a phone held upright.
    await page.setViewportSize({ width: 390, height: 844 });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    await page.getByTestId('game-over-run-details').screenshot({ path: `${OUT}/share-area-390x844.png` });

    // The fullest card a run can make, through the same model and drawing.
    const worst = await page.evaluate(async () => {
        const { createNewRun, createRunSummary, finishMemorizePhase } = await import('/src/shared/game-core.ts');
        const { buildRunShareCard } = await import('/src/renderer/share/runShareCardModel.ts');
        const { renderRunShareCardPng } = await import('/src/renderer/share/runShareCardCanvas.ts');
        const base = finishMemorizePhase(createNewRun(0, { runSeed: 987654321 }));
        const run = createRunSummary(
            {
                ...base,
                status: 'gameOver',
                stats: { ...base.stats, highestLevel: 40, totalScore: 9_876_543 },
                runEndReason: 'warden_cleared',
                relics: ['deep_pockets', 'gilded_chain', 'long_look', 'tallow_candle'],
                realmId: 'ember',
                depth: 7,
                bestChainThisRun: 63,
                peakChainTierThisRun: 'fever',
                descentPace: 'fast',
                assisted: true,
                wildMenuRun: true
            },
            []
        );
        const blob = await renderRunShareCardPng(buildRunShareCard(run));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
    });
    const worstBytes = Buffer.from(worst, 'base64');
    writeFileSync(`${OUT}/run-card-worst-case.png`, worstBytes);
    expect(pngSize(worstBytes)).toEqual({ signature: 'PNG', chunk: 'IHDR', width: 1200, height: 630 });
});
