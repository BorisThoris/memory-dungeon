import type { Page } from '@playwright/test';

/**
 * What a slow boot had reached when a wait gave up: the app's own boot marks (`md:*`,
 * `src/renderer/bootMilestones.ts`), what the run's loading screen says, which dialogs are up, and
 * the slowest requests. A timeout on "Play" or `game-hud` used to say only that the element never
 * showed, which on a loaded VM could be the dev server, the asset preload, the card textures or a modal.
 */
export async function describeBootState(page: Page): Promise<string> {
    const state = await page
        .evaluate(() => {
            const marks = performance
                .getEntriesByType('mark')
                .filter((entry) => entry.name.startsWith('md:'))
                .map((entry) => `${entry.name.slice(3)}@${Math.round(entry.startTime)}`);
            const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
            const slowest = [...resources]
                .sort((a, b) => b.duration - a.duration)
                .slice(0, 5)
                .map((r) => `${r.name.replace(location.origin, '')} ${Math.round(r.startTime)}+${Math.round(r.duration)}ms`);
            const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
                .map((el) => el.getAttribute('aria-label') ?? el.id ?? el.tagName)
                .slice(0, 5);
            return {
                now: Math.round(performance.now()),
                marks,
                splash: Boolean(document.getElementById('boot-splash')),
                menu: Boolean(document.querySelector('[data-e2e-menu-pointer]')),
                menuPointer: document.querySelector('[data-e2e-menu-pointer]')?.getAttribute('data-e2e-menu-pointer') ?? null,
                runLoading: document.querySelector('[data-testid="run-loading-status"]')?.textContent ?? null,
                hud: Boolean(document.querySelector('[data-testid="game-hud"]')),
                dialogs,
                requests: resources.length,
                lastResponseEnd: Math.round(Math.max(0, ...resources.map((r) => r.responseEnd))),
                slowest
            };
        })
        .catch((error: unknown) => ({ unreadable: String(error).slice(0, 200) }));
    return `boot state at ${page.url()}: ${JSON.stringify(state)}`;
}

/**
 * Runs a boot wait and, if it fails, rethrows with `describeBootState` appended, so the report names the last
 * milestone the boot reached instead of only the locator that never appeared.
 */
export async function withBootDiagnostics<T>(page: Page, step: string, wait: () => Promise<T>): Promise<T> {
    try {
        return await wait();
    } catch (error) {
        const detail = await describeBootState(page);
        const message = error instanceof Error ? error.message : String(error);
        const wrapped = new Error(`${step} failed: ${message}\n${detail}`);
        if (error instanceof Error && error.stack) wrapped.stack = `${wrapped.message}\n${error.stack.split('\n').slice(1).join('\n')}`;
        throw wrapped;
    }
}
