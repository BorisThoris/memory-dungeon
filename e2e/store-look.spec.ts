import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { buildVisualSaveJson, gotoWithSaveAndQuery } from './visualScreenHelpers';
import { e2eLaunchOptions } from './launchOptions';

test.use({ headless: true, launchOptions: e2eLaunchOptions(['--mute-audio']) });

/**
 * ST-7, the stop's look (`docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md` section 6): the rules-116 stop at the three
 * sizes the bar names, its relic art loaded, the synergy line for a held Cinder Heart, the what-if line for a clean
 * streak, Escape's question, the purchase flight to the build rail, and a phone sheet that scrolls rather than clips.
 * Screenshots in `test-results/store-look/`, to be looked at.
 */
const dir = 'test-results/store-look';

const openStop = async (page: Page, reduceMotion: boolean, setAside?: string): Promise<void> => {
    await gotoWithSaveAndQuery(page, buildVisualSaveJson(true, reduceMotion), 'hallRoom=stop-rarity-rank');
    await expect(page.getByTestId('game-hud')).toBeVisible({ timeout: 180_000 });
    await page.evaluate(async (aside) => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        // A held Cinder Heart for the synergy line; a clean streak, and (asked) the Glass Crown set aside, for the what-if line.
        useAppStore.setState((state) => ({ run: { ...state.run!, relics: ['cinder_heart'], relicPaid: { cinder_heart: 60 }, cleanFloorStreak: 2, ...(aside ? { stopSetAside: aside, stopOfferRanks: {} } : {}) } }) as never);
    }, setAside ?? null);
    for (const pair of ['a', 'b']) {
        await page.evaluate(async (key) => {
            const store = (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState();
            store.pressTile(`${key}-1`);
            store.pressTile(`${key}-2`);
        }, pair);
        await page.waitForTimeout(1500);
    }
    await expect(page.getByTestId('store-sheet')).toBeVisible({ timeout: 60_000 });
    // Every painting on the sheet decoded (the run preload has them; nothing should be broken or pending).
    await expect.poll(() => page.locator('[data-testid="store-sheet"] img').evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)), { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(400);
};

const noSideways = async (page: Page): Promise<void> => {
    const overflow = await page.getByTestId('store-sheet').evaluate((sheet) => sheet.scrollWidth - sheet.clientWidth);
    expect(overflow, 'the sheet never scrolls sideways').toBeLessThanOrEqual(1);
};

test.describe('ST-7 store look', () => {
    test.describe.configure({ timeout: 420_000 });
    mkdirSync(dir, { recursive: true });

    for (const [name, width, height] of [['1600x900', 1600, 900], ['1280x800', 1280, 800]] as const) {
        test(`the stop at ${name}: art, frames, synergy, what-if, Escape asks, the purchase flies`, async ({ page }) => {
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.message));
            await page.setViewportSize({ width, height });
            await openStop(page, false, name === '1600x900' ? 'glass_crown' : undefined);
            await noSideways(page);
            await expect(page.getByTestId('store-held')).toBeVisible();
            await expect(page.locator('[data-testid^="store-works-"]').first()).toContainText('With your Cinder Heart');
            await page.screenshot({ path: `${dir}/${name}-01-stop.png` });
            if (name === '1600x900') await expect(page.getByTestId('store-what-if-glass_crown')).toContainText('clean floors in a row');

            await page.keyboard.press('Escape');
            await expect(page.getByTestId('store-leave-confirm')).toBeVisible();
            await page.screenshot({ path: `${dir}/${name}-02-escape-asks.png` });
            await page.getByTestId('store-leave-stay').click();
            await expect(page.getByTestId('store-leave-confirm')).toHaveCount(0);

            const buy = page.locator('[data-testid^="store-row-"][data-rarity] [data-testid^="store-buy-"]:enabled').first();
            const id = (await buy.getAttribute('data-testid'))!.replace('store-buy-', '');
            // The flight is frozen halfway for the screenshot (headless frames are too slow to catch it on the clock).
            await page.evaluate(() => {
                (window as unknown as { __flightSeen?: boolean }).__flightSeen = false;
                new MutationObserver((_, observer) => {
                    const flyer = document.querySelector<HTMLElement>('[data-testid="store-flight"]');
                    const animation = flyer?.getAnimations()[0];
                    if (!animation) return;
                    animation.pause();
                    animation.currentTime = 320;
                    (window as unknown as { __flightSeen?: boolean }).__flightSeen = true;
                    observer.disconnect();
                }).observe(document.body, { childList: true, subtree: true });
            });
            await buy.click();
            await expect.poll(() => page.evaluate(() => (window as unknown as { __flightSeen?: boolean }).__flightSeen), { timeout: 5_000 }).toBe(true);
            await page.screenshot({ path: `${dir}/${name}-03-flight.png` });
            await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid="store-flight"]')?.getAnimations().forEach((animation) => animation.play()));
            await expect(page.getByTestId(`store-held-${id}`)).toBeVisible();
            await expect(page.getByTestId('store-flight')).toHaveCount(0, { timeout: 10_000 });
            await page.screenshot({ path: `${dir}/${name}-04-bought.png` });
            expect(errors).toEqual([]);
        });
    }

    test('the stop on a 390x844 phone scrolls, never clips, and flies nothing under reduced motion', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.setViewportSize({ width: 390, height: 844 });
        await openStop(page, true);
        await noSideways(page);
        await page.screenshot({ path: `${dir}/390x844-01-stop.png` });
        const rows = page.getByTestId('store-rows');
        const scroll = await rows.evaluate((element) => ({ overflow: element.scrollHeight - element.clientHeight, style: getComputedStyle(element).overflowY }));
        expect(['auto', 'scroll']).toContain(scroll.style);
        await rows.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${dir}/390x844-02-scrolled.png` });
        // The footer's Descend stays on screen, inside the viewport.
        const descend = await page.getByTestId('store-descend').boundingBox();
        expect(descend && descend.y + descend.height <= 844).toBe(true);
        const buy = page.locator('[data-testid^="store-row-"][data-rarity] [data-testid^="store-buy-"]:enabled').first();
        await buy.scrollIntoViewIfNeeded();
        await buy.click();
        await expect(page.getByTestId('store-flight')).toHaveCount(0);
        await rows.evaluate((element) => element.scrollTo({ top: 0 }));
        await page.screenshot({ path: `${dir}/390x844-03-bought-reduced-motion.png` });
        expect(errors).toEqual([]);
    });
});
