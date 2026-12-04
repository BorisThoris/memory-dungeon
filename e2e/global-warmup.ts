import { chromium, type FullConfig } from '@playwright/test';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';
import { dismissStartupIntro } from './startupIntroHelpers';
import { describeBootState } from './bootMilestones';

/**
 * Boots the app once, from the menu into a run, before the first test.
 *
 * The dev server transforms a module the first time a page asks for it, and a boot asks for about
 * 900 of them. So the first test after the server starts paid for the whole graph: measured
 * 2026-12-04 in the WSL VM at load 16-27, its app shell mounted 13 s after navigation against 2-3 s
 * on a warm server, and its main menu came up 27-45 s in, past the 30 s the boot waits allow, while
 * the same test passed when rerun on a server an earlier test had warmed. This pays that once, here,
 * with budgets sized for it, and the tests then boot on a warm server.
 *
 * It never fails the run: a warm-up that times out is logged, and the tests boot as they did before.
 * Skipped for the built bundle (`PLAYWRIGHT_SERVE=preview`, nothing to transform) and with
 * `E2E_WARMUP=0`.
 */
export default async function globalWarmup(config: FullConfig): Promise<void> {
    if (process.env.PLAYWRIGHT_SERVE === 'preview' || process.env.E2E_WARMUP === '0') return;
    const use = config.projects[0]?.use ?? {};
    const baseURL = use.baseURL;
    if (!baseURL) return;
    const started = Date.now();
    const since = (): string => `${((Date.now() - started) / 1000).toFixed(1)}s`;
    const browser = await chromium.launch({ headless: true, ...(use.launchOptions ?? {}) });
    try {
        const context = await browser.newContext({ baseURL, viewport: use.viewport ?? { width: 1280, height: 720 }, serviceWorkers: 'block' });
        const page = await context.newPage();
        page.setDefaultTimeout(180_000);
        const steps: string[] = [];
        try {
            await gotoWithSave(page, buildVisualSaveJson(true));
            // Play shows behind the intro; the first wait is the long one, the intro's own helper does the rest.
            await mainMenuPlayButton(page).waitFor({ state: 'visible', timeout: 180_000 });
            await dismissStartupIntro(page);
            steps.push(`menu ${since()}`);
            await mainMenuPlayButton(page).click();
            await page
                .getByRole('region', { name: /choose your path/i })
                .getByRole('button', { name: 'Start run', exact: true })
                .click();
            await page.getByTestId('game-hud').waitFor({ state: 'visible', timeout: 180_000 });
            steps.push(`run ${since()}`);
            // The dev seams the hall and the probes load on demand.
            await page.evaluate(async () => {
                await import('/src/renderer/dev/testHallLoader.ts');
            });
            steps.push(`dev seams ${since()}`);
            console.log(`[e2e warm-up] dev server warmed in ${since()} (${steps.join(', ')})`);
        } catch (error) {
            console.warn(
                `[e2e warm-up] gave up after ${since()} (${steps.join(', ') || 'no milestone'}); tests boot cold: ${String(error).split('\n')[0]}\n${await describeBootState(page)}`
            );
        }
    } catch (error) {
        console.warn(`[e2e warm-up] could not start: ${String(error).split('\n')[0]}`);
    } finally {
        await browser.close().catch(() => undefined);
    }
}
