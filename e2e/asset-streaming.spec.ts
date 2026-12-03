import { expect, test } from '@playwright/test';
import { startClassicFromMenu } from './playablePathHelpers';

/**
 * Nothing streams once the board is on its way (`preloadRunAssets`).
 *
 * Before the run preloader, a run from the main menu fetched all eleven game sounds 2.7-5.6s into
 * play (the first flips and matches were silent), a display font 16s in, and the music as the board
 * mounted; the card art was ready only if the menu had idled long enough. This plays the opening
 * turns and holds every asset request made from the moment the run's loading screen let the board
 * mount (`noteRunBoardReleased`) to zero.
 *
 * The window opens there, not when the board is first seen: the board's own mount (its room, its first
 * frame) happens in between, and a room plate taken out of the preload was fetched there, unseen by a
 * window that opened at the board (2026-12-03).
 */

/** An asset, not code: the bundler's chunks, Vite's `?import` modules and CSS are not this test's business. */
const isAssetUrl = (url: string): boolean => !/\.(ts|tsx|js|mjs|css)(\?|$)/.test(url) && !/[?&]import\b/.test(url);

test('a run plays from memory: no asset is requested and no card texture drawn after the board appears', async ({ page }) => {
    test.setTimeout(300_000);
    // Every texture the board draws makes a canvas; one made after the board is up is a texture drawn mid-play.
    await page.addInitScript(() => {
        const w = window as unknown as {
            __lateCanvases: number;
            __countCanvases: boolean;
            __assetEntries: Array<{ name: string; startTime: number; initiatorType: string }>;
        };
        w.__lateCanvases = 0;
        w.__countCanvases = false;
        // Every fetch the page makes, kept here rather than in the browser's resource buffer, which stops at 250.
        w.__assetEntries = [];
        new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
                w.__assetEntries.push({ name: entry.name, startTime: entry.startTime, initiatorType: entry.initiatorType });
            }
        }).observe({ type: 'resource', buffered: true });
        const create = Document.prototype.createElement;
        Document.prototype.createElement = function (this: Document, tag: string, options?: ElementCreationOptions) {
            // Not while a floor is cleared: the next floor's faces are drawn then on purpose, a few a
            // frame under the beat (`createBoardTextureWarmupQueue`), so its first frame draws none.
            // Six turns clear a small first floor, and every one of those canvases was counted here.
            const status = document.querySelector('[data-testid="tile-board-frame"]')?.getAttribute('data-board-run-status');
            if (w.__countCanvases && String(tag).toLowerCase() === 'canvas' && status !== 'levelComplete') w.__lateCanvases += 1;
            return (create as (this: Document, name: string, opts?: ElementCreationOptions) => HTMLElement).call(this, tag, options);
        } as typeof Document.prototype.createElement;
    });
    let boardUp = false;
    const late: string[] = [];
    page.on('request', (request) => {
        const type = request.resourceType();
        if (!boardUp || !['image', 'media', 'font', 'fetch', 'xhr'].includes(type)) return;
        if (!isAssetUrl(request.url())) return;
        late.push(request.url().replace(/^https?:\/\/[^/]+/, ''));
    });

    await startClassicFromMenu(page);
    // The page's clock first, then the flag: a request lands in exactly one of the two windows.
    const boardSeenAt = await page.evaluate(() => {
        (window as unknown as { __countCanvases: boolean }).__countCanvases = true;
        return performance.now();
    });
    boardUp = true;
    // The loading screen waits on each step for at most `RUN_ASSET_STEP_CAP_MS`. On a starved machine a step is let
    // go with files still queued, and its workers fetch them with the board up: in the WSL VM (2026-12-03, load
    // 6-44) the scene step capped in almost every run on the dev server and on the bundle, its workers then asking
    // for the last realm and boss-room plates, and the sound queue for its last samples. Those, and only those, are
    // excused, each once and only when the preload says their step was capped; anything else requested after the
    // release is a streamed asset.
    const release = await page.evaluate(async () => {
        const { runAssetRelease, runAssetsReady } = await import('/src/renderer/assets/preloadRunAssets.ts');
        const state = runAssetRelease();
        return {
            ready: runAssetsReady(),
            boardReleasedAt: state?.boardReleasedAt ?? null,
            cappedSteps: state?.cappedSteps ?? [],
            unfinished: (state?.unfinishedUrls ?? []).map((url) => {
                const parsed = new URL(url, location.href);
                return parsed.pathname + parsed.search;
            })
        };
    });
    expect(release.ready).toBe(true);
    expect(release.boardReleasedAt).not.toBeNull();
    // Said in the report, so how often a run is let go by the cap stays visible.
    const note = (description: string): void => {
        test.info().annotations.push({ type: 'run-asset cap', description });
        console.log(`run-asset cap: ${description}`);
    };
    if (release.cappedSteps.length > 0) {
        note(`released by the cap: ${release.cappedSteps.join(', ')}; ${release.unfinished.length} assets still loading`);
    }

    for (let turn = 0; turn < 6; turn += 1) {
        await page.evaluate(async (turnIndex) => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const store = useAppStore.getState();
            const board = store.run?.board;
            if (!board || store.run?.status !== 'playing') return;
            const hidden = board.tiles.filter((tile) => tile.state === 'hidden' && !tile.pairKey.startsWith('__'));
            const first = hidden[0];
            const partner = hidden.find((tile) => tile.pairKey === first?.pairKey && tile.id !== first?.id);
            // A miss on even turns and a match on odd ones, so both sounds and both floaters play.
            const second = turnIndex % 2 === 0 ? hidden.find((tile) => tile.pairKey !== first?.pairKey) : partner;
            if (first && second) {
                store.pressTile(first.id);
                store.pressTile(second.id);
            }
        }, turn);
        await page.waitForTimeout(1500);
    }
    // While the board mounted: from the release to the moment the test saw it (requests after that are `late`).
    // Read now, at the end, because the browser reports a fetch once it has finished.
    const mounting = await page.evaluate(
        ([from, to]) =>
            (window as unknown as { __assetEntries: Array<{ name: string; startTime: number; initiatorType: string }> }).__assetEntries
                .filter((entry) => entry.startTime >= from && entry.startTime < to && !['script', 'navigation'].includes(entry.initiatorType))
                .map((entry) => {
                    const parsed = new URL(entry.name);
                    return parsed.pathname + parsed.search;
                }),
        [release.boardReleasedAt ?? 0, boardSeenAt] as const
    );
    const requested = [...mounting.filter(isAssetUrl).map((path) => `mounting ${path}`), ...late.map((path) => `in play ${path}`)];
    const excused = new Set(release.unfinished);
    const streamed = requested.filter((entry) => {
        const path = entry.slice(entry.lastIndexOf(' ') + 1);
        // Once each: a second request for the same file is not the preload finishing.
        return !excused.delete(path);
    });
    const excusedCount = requested.length - streamed.length;
    if (excusedCount > 0) {
        note(`${excusedCount} requests after the release were the capped preload finishing`);
    }
    expect(streamed).toEqual([]);
    // The card textures (every face state) and the proximity badges were drawn before the first frame
    // (`tileTextureWarmup`); before that, the opening turns drew 24 canvases mid-play.
    expect(await page.evaluate(() => (window as unknown as { __lateCanvases: number }).__lateCanvases)).toBe(0);
});
