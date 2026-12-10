import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { readTileClientRectAtGrid, waitForBoardPlayPhase } from './tileBoardGameFlow';
import { openPlayablePathFixture } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSaveAndQuery } from './visualScreenHelpers';

/*
 * Colour clarity (2026-12-10): the board's marks under each colour vision, to look at. The unit
 * gate (`src/renderer/components/colourClarity.test.ts`) measures the palette; this boots hall
 * rooms carrying the marks that share a corner (the spotlight's ward and bounty, the anchor, the
 * pickups' rings, a clump read, the pin and seen marks, all four element backs, a miss's rim) and
 * captures each under Chromium's own vision-deficiency emulation, in default and High Contrast.
 * Not a gate: the frames are the point. COLOUR_CLARITY_OUT sets where they go.
 */
const OUT = process.env.COLOUR_CLARITY_OUT ?? 'test-results/colour-clarity';
const VISIONS = ['none', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'] as const;

const saveJson = (highContrast: boolean): string => {
    const save = JSON.parse(buildVisualSaveJson(true)) as { settings: Record<string, unknown> };
    save.settings.seenCardMarksEnabled = true;
    save.settings.highContrast = highContrast;
    return JSON.stringify(save);
};

const press = (page: Page, ids: string[]) =>
    page.evaluate(async (tileIds) => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        for (const id of tileIds) useAppStore.getState().pressTile(id);
    }, ids);

/** Dress the room's face-down cards with the marks that otherwise need a whole run to meet at once. */
const dressBoard = (page: Page) =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        useAppStore.setState((state) => {
            const run = state.run;
            if (!run?.board) return state;
            const tiles = run.board.tiles.map((tile) => {
                if (tile.id === 'c-1') return { ...tile, findableKind: 'meteor_shard' as const };
                if (tile.id === 'd-1') return { ...tile, findableKind: 'curio' as const };
                if (tile.id === 'f-1') return { ...tile, findableKind: 'score_glint' as const };
                return tile;
            });
            return { ...state, run: { ...run, pinnedTileIds: ['e-1', 'f-2'], board: { ...run.board, tiles } } };
        });
    });

const shoot = async (page: Page, name: string): Promise<void> => {
    const cdp = await page.context().newCDPSession(page);
    const sizes = new Set<number>();
    for (const vision of VISIONS) {
        await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: vision });
        await page.waitForTimeout(600);
        const shot = await page.screenshot({ path: join(OUT, `${name}-${vision}.png`) });
        sizes.add(shot.length);
    }
    await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'none' });
    // The emulation must reach the WebGL board too, or every frame would be the same picture.
    expect(sizes.size).toBeGreaterThan(1);
};

test.describe('colour clarity captures', () => {
    test.describe.configure({ retries: 0, timeout: 300_000 });
    test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

    test('the WebGL renderer is the GPU, not SwiftShader', async ({ page }) => {
        await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 180_000 });
        const renderer = await page.evaluate(() => {
            const gl = document.createElement('canvas').getContext('webgl2');
            const info = gl?.getExtension('WEBGL_debug_renderer_info');
            return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'none';
        });
        console.log(`COLOUR CLARITY WebGL renderer: ${renderer}`);
        expect(renderer).not.toMatch(/SwiftShader/iu);
    });

    for (const highContrast of [false, true]) {
        const palette = highContrast ? 'high-contrast' : 'default';
        for (const viewport of [
            { id: 'desktop', width: 1280, height: 800 },
            { id: 'phone', width: 390, height: 844 }
        ]) {
            test(`spotlight room, dressed, ${palette}, ${viewport.id}`, async ({ page }) => {
                await page.setViewportSize({ width: viewport.width, height: viewport.height });
                await gotoWithSaveAndQuery(page, saveJson(highContrast), 'hallRoom=spotlight');
                await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 150_000 });
                await dressBoard(page);
                // A seen card: turn one and miss with it, so it carries the tick once face down.
                await press(page, ['a-1', 'c-2']);
                await page.waitForTimeout(4_000);
                await shoot(page, `spotlight-${palette}-${viewport.id}`);
                // A miss's rim: two face-up cards that do not match, caught while they resolve.
                await press(page, ['b-1', 'd-2']);
                await page.waitForTimeout(120);
                await shoot(page, `spotlight-miss-${palette}-${viewport.id}`);
            });
        }

        test(`anchor room after a match, ${palette}`, async ({ page }) => {
            await page.setViewportSize({ width: 1280, height: 800 });
            await gotoWithSaveAndQuery(page, saveJson(highContrast), 'hallRoom=n-back');
            await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 150_000 });
            await press(page, ['g-1', 'g-2']);
            await page.waitForTimeout(4_000);
            await shoot(page, `n-back-${palette}`);
        });

        test(`all four element backs, ${palette}`, async ({ page }) => {
            await page.setViewportSize({ width: 1280, height: 800 });
            await gotoWithSaveAndQuery(page, saveJson(highContrast), 'hallRoom=element-kin');
            await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 150_000 });
            await page.waitForTimeout(3_000);
            await shoot(page, `elements-${palette}`);
        });
    }

    test('a clump read under the pointer', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await openPlayablePathFixture(page, 'cascadeClump');
        await waitForBoardPlayPhase(page);
        const rect = await readTileClientRectAtGrid(page, 1, 1);
        await page.mouse.move(rect.left + rect.width / 2, rect.top + rect.height / 2);
        await page.waitForTimeout(900);
        await shoot(page, 'clump-read');
    });
});
