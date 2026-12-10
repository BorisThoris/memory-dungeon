import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { buildVisualSaveJson, gotoWithSaveAndQuery } from './visualScreenHelpers';

/*
 * Colour clarity (2026-12-10): the board's marks under each colour vision, to look at. The unit
 * gate (`src/renderer/components/colourClarity.test.ts`) measures the palette; this boots hall
 * rooms carrying the card-back marks (the spotlight's ward and bounty, the anchor, the pin and
 * seen marks, all four element backs) and captures each under Chromium's own vision-deficiency
 * emulation, in default and High Contrast, on a desktop and on a phone at DPR 3.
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

/** Pin two of the room's face-down cards (the Pin tool's state), so the pin mark is on the board. */
const pinCards = (page: Page) =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        useAppStore.setState((state) => (state.run ? { ...state, run: { ...state.run, pinnedTileIds: ['e-1', 'f-2'] } } : state));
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
            { id: 'desktop', width: 1280, height: 800, deviceScaleFactor: 1 },
            { id: 'phone', width: 390, height: 844, deviceScaleFactor: 3 }
        ]) {
            test.describe(`at ${viewport.id}`, () => {
                test.use({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.deviceScaleFactor });
                test(`spotlight room with pins and seen cards, ${palette}, ${viewport.id}`, async ({ page }) => {
                    await gotoWithSaveAndQuery(page, saveJson(highContrast), 'hallRoom=spotlight');
                    await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 150_000 });
                    await pinCards(page);
                    // A seen card: turn one and miss with it, so it carries the tick once face down.
                    await press(page, ['a-1', 'c-2']);
                    await page.waitForTimeout(4_000);
                    await shoot(page, `spotlight-${palette}-${viewport.id}`);
                });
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
});
