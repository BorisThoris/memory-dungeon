import type { Tile } from '../../shared/contracts';
import { getStaticCardTexturePixelSize } from '../cardFace/staticCardTextureSize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvas2dMock } from '../../test/installCanvas2dMock';
import { CARD_PLANE_HEIGHT, CARD_PLANE_WIDTH } from './tileShatter';
import {
    clearTileTextureCachesForDebug,
    forceIllustrationOverlayCacheVersionForTest,
    getIllustrationPipelineDebugState,
    getTileFaceOverlayTexture,
    preloadTileTextureImages,
    resetDemandDrivenOverlayPrewarmForTest,
    runDemandDrivenTileFaceOverlayPrewarmSession,
    subscribeTextureImageUpdates,
    TILE_TEXTURE_IMAGE_IDS
} from './tileTextures';
import {
    applyAnisotropyToCachedTileTextures,
    getCardPanelNormalTexture,
    retainTileTextureWorkingSet,
    setTileTextureSamplingQuality,
    shareTileTexture
} from './tileTextures';
import * as illustrationImages from '../cardFace/cardIllustrationImages';

vi.mock('../cardFace/proceduralIllustration/drawProceduralTarotIllustration', () => ({
    drawProceduralTarotIllustration: vi.fn()
}));

const baseTile = (id: string, pairKey: string): Tile => ({
    id,
    label: id.toUpperCase(),
    pairKey,
    state: 'hidden',
    symbol: id.slice(0, 1).toUpperCase()
});

describe('tileTextures layout', () => {
    let restoreCanvas2dMock: (() => void) | null = null;

    beforeEach(() => {
        restoreCanvas2dMock = installCanvas2dMock();
    });

    afterEach(() => {
        restoreCanvas2dMock?.();
        restoreCanvas2dMock = null;
        resetDemandDrivenOverlayPrewarmForTest();
        clearTileTextureCachesForDebug();
    });

    it('keeps static card canvas aspect aligned with card plane geometry', () => {
        const { width, height } = getStaticCardTexturePixelSize();
        const aspect = width / height;
        expect(aspect).toBeCloseTo(CARD_PLANE_WIDTH / CARD_PLANE_HEIGHT, 2);
        expect(width).toBeGreaterThan(2);
        expect(height).toBeGreaterThan(2);
    });

    it('keeps tile texture image preload ids in card-surface order', () => {
        expect(TILE_TEXTURE_IMAGE_IDS).toEqual([
            'cardReference',
            'cardBackGlow',
            'cardBackSpin',
            'cardFaceGlow',
            'cardFace',
            'cardFaceNormal',
            'cardBackNormal',
            'edge',
            'panelRoughness',
            'edgeRoughness',
            'elementBackEmber',
            'elementBackTide',
            'elementBackMoss',
            'elementBackBone'
        ]);
    });

    it('reuses the same overlay texture after warm-up requests', () => {
        clearTileTextureCachesForDebug();
        const tile = baseTile('alpha', 'pair-alpha');
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');

        const cold = getTileFaceOverlayTexture(tile, 'active', 'high');
        const warm = getTileFaceOverlayTexture(tile, 'active', 'high');

        const state = getIllustrationPipelineDebugState();
        expect(cold).toBeTruthy();
        expect(warm).toBe(cold);
        expect(state.overlayTexture.createdCount).toBe(1);
        expect(state.overlayTexture.hitCount).toBe(1);
        expect(state.illustrationBitmap.createdCount).toBe(1);
        expect(getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true });
        getContext.mockRestore();
    });

    it('disposes offscreen card textures but preserves the mounted working set', () => {
        const first=baseTile('first','pair-first'), second=baseTile('second','pair-second');
        const active=getTileFaceOverlayTexture(first,'active','medium')!;
        const offscreen=getTileFaceOverlayTexture(second,'active','medium')!;
        const activeDispose=vi.spyOn(active,'dispose'); const offscreenDispose=vi.spyOn(offscreen,'dispose');
        retainTileTextureWorkingSet(new Set(['first']));
        expect(activeDispose).not.toHaveBeenCalled(); expect(offscreenDispose).toHaveBeenCalledOnce();
        expect(getTileFaceOverlayTexture(first,'active','medium')).toBe(active);
        expect(getTileFaceOverlayTexture(second,'active','medium')).not.toBe(offscreen);
    });

    it('prewarms only one center-art bitmap per unique pairKey and tier', async () => {
        clearTileTextureCachesForDebug();
        const previousRequestIdleCallback = window.requestIdleCallback;
        const previousCancelIdleCallback = window.cancelIdleCallback;
        window.requestIdleCallback = ((callback: IdleRequestCallback) => {
            callback({
                didTimeout: false,
                timeRemaining: () => 50
            } as IdleDeadline);
            return 1;
        }) as typeof window.requestIdleCallback;
        window.cancelIdleCallback = (() => undefined) as typeof window.cancelIdleCallback;

        try {
            const stop = runDemandDrivenTileFaceOverlayPrewarmSession(['pair-a', 'pair-b'], 'medium');
            await Promise.resolve();
            stop();

            /*
             * The eager whole-board prewarm this used to call was deleted in Gen 243: the
             * demand-driven session supersedes it and is the one the board actually runs. What the
             * assertion is for survives the swap - the warm-up draws the illustration bitmaps and
             * creates no overlay TEXTURE, which is the split that makes it cheap.
             */
            const state = getIllustrationPipelineDebugState();
            expect(state.illustrationBitmap.entryCount).toBe(2);
            expect(state.overlayTexture.overlayKeyCount).toBe(0);
        } finally {
            window.requestIdleCallback = previousRequestIdleCallback;
            window.cancelIdleCallback = previousCancelIdleCallback;
        }
    });

    it('demand-driven overlay session warms illustration cache for queued pairKeys', async () => {
        clearTileTextureCachesForDebug();
        const previousRequestIdleCallback = window.requestIdleCallback;
        const previousCancelIdleCallback = window.cancelIdleCallback;
        window.requestIdleCallback = ((callback: IdleRequestCallback) => {
            callback({
                didTimeout: false,
                timeRemaining: () => 50
            } as IdleDeadline);
            return 1;
        }) as typeof window.requestIdleCallback;
        window.cancelIdleCallback = (() => undefined) as typeof window.cancelIdleCallback;

        try {
            const stop = runDemandDrivenTileFaceOverlayPrewarmSession(['pair-z'], 'medium');
            await Promise.resolve();
            stop();

            const tile = baseTile('z1', 'pair-z');
            const cold = getTileFaceOverlayTexture(tile, 'active', 'medium');
            const warm = getTileFaceOverlayTexture(tile, 'active', 'medium');
            expect(cold).toBe(warm);
            const state = getIllustrationPipelineDebugState();
            expect(state.illustrationBitmap.entryCount).toBeGreaterThanOrEqual(1);
        } finally {
            window.requestIdleCallback = previousRequestIdleCallback;
            window.cancelIdleCallback = previousCancelIdleCallback;
        }
    });

    it('skips idle fallback work for loaded art but still warms missing illustrations', () => {
        const callbacks: IdleRequestCallback[] = [];
        vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
            callbacks.push(callback);
            return callbacks.length;
        });
        const image = document.createElement('img');
        Object.defineProperty(image, 'naturalWidth', { value: 512 });
        const loaded = vi.spyOn(illustrationImages, 'getCardIllustrationImageByUrl').mockReturnValue(image);
        try {
            const tile = baseTile('loaded', 'pair-loaded');
            const stopLoaded = runDemandDrivenTileFaceOverlayPrewarmSession([tile.pairKey], 'medium', [tile]);
            expect(callbacks).toHaveLength(0);
            expect(getIllustrationPipelineDebugState().illustrationBitmap.entryCount).toBe(0);
            stopLoaded();

            loaded.mockReturnValue(null);
            const stopMissing = runDemandDrivenTileFaceOverlayPrewarmSession([tile.pairKey], 'medium', [tile]);
            expect(callbacks).toHaveLength(1);
            callbacks[0]!({ didTimeout: false, timeRemaining: () => 50 } as IdleDeadline);
            expect(getIllustrationPipelineDebugState().illustrationBitmap.entryCount).toBe(1);
            stopMissing();
        } finally {
            loaded.mockRestore();
            vi.unstubAllGlobals();
        }
    });

    it('drops cancelled demand-driven idle prewarm callbacks when cancelIdleCallback is unavailable', () => {
        clearTileTextureCachesForDebug();
        const previousRequestIdleCallback = window.requestIdleCallback;
        const previousCancelIdleCallback = window.cancelIdleCallback;
        const callbacks: IdleRequestCallback[] = [];
        window.requestIdleCallback = ((callback: IdleRequestCallback) => {
            callbacks.push(callback);
            return callbacks.length - 1;
        }) as typeof window.requestIdleCallback;
        Object.defineProperty(window, 'cancelIdleCallback', {
            configurable: true,
            value: undefined
        });

        try {
            runDemandDrivenTileFaceOverlayPrewarmSession(['pair-cancelled'], 'medium');
            expect(callbacks).toHaveLength(1);

            resetDemandDrivenOverlayPrewarmForTest();
            callbacks[0]?.({
                didTimeout: false,
                timeRemaining: () => 50
            } as IdleDeadline);

            expect(getIllustrationPipelineDebugState().illustrationBitmap.entryCount).toBe(0);
        } finally {
            window.requestIdleCallback = previousRequestIdleCallback;
            window.cancelIdleCallback = previousCancelIdleCallback;
        }
    });

    it('falls back to timer prewarm steps when requestIdleCallback throws', async () => {
        vi.useFakeTimers();
        clearTileTextureCachesForDebug();
        const previousRequestIdleCallback = window.requestIdleCallback;
        const previousCancelIdleCallback = window.cancelIdleCallback;
        window.requestIdleCallback = (() => {
            throw new Error('idle scheduler unavailable');
        }) as typeof window.requestIdleCallback;
        window.cancelIdleCallback = (() => undefined) as typeof window.cancelIdleCallback;

        try {
            const stop = runDemandDrivenTileFaceOverlayPrewarmSession(['pair-idle-fallback'], 'medium');
            await vi.advanceTimersByTimeAsync(0);
            stop();

            // The fallback lives in schedulePrewarmStep, which the demand session shares, so this
            // still covers what it covered: an idle scheduler that throws must not lose the work.
            const state = getIllustrationPipelineDebugState();
            expect(state.illustrationBitmap.entryCount).toBe(1);
        } finally {
            window.requestIdleCallback = previousRequestIdleCallback;
            window.cancelIdleCallback = previousCancelIdleCallback;
            vi.useRealTimers();
        }
    });

    it('shares in-flight tile texture image loads across concurrent preloads', async () => {
        clearTileTextureCachesForDebug();
        const originalImage = globalThis.Image;
        const requestedUrls: string[] = [];
        const releaseQueue: Array<() => void> = [];

        class MockImage {
            decoding: 'async' | 'auto' | 'sync' = 'auto';
            complete = true;
            naturalHeight = 64;
            naturalWidth = 64;
            onerror: (() => void) | null = null;
            onload: (() => void) | null = null;

            set src(value: string) {
                requestedUrls.push(value);
                releaseQueue.push(() => this.onload?.());
            }
        }

        Object.defineProperty(globalThis, 'Image', {
            configurable: true,
            value: MockImage
        });

        try {
            const first = preloadTileTextureImages();
            const second = preloadTileTextureImages();

            await vi.waitFor(() => expect(releaseQueue).toHaveLength(TILE_TEXTURE_IMAGE_IDS.length));
            expect(requestedUrls).toHaveLength(TILE_TEXTURE_IMAGE_IDS.length);
            releaseQueue.splice(0).forEach((release) => release());
            await Promise.all([first, second]);

            await preloadTileTextureImages();
            expect(requestedUrls).toHaveLength(TILE_TEXTURE_IMAGE_IDS.length);
        } finally {
            Object.defineProperty(globalThis, 'Image', {
                configurable: true,
                value: originalImage
            });
        }
    });

    it('recovers on the bounded retry and ignores stale callbacks from the failed attempt', async () => {
        clearTileTextureCachesForDebug();
        const originalImage = globalThis.Image;
        const failingListener = vi.fn(() => {
            throw new Error('observer failed');
        });
        const healthyListener = vi.fn();
        const unsubscribeFailing = subscribeTextureImageUpdates(failingListener);
        const unsubscribeHealthy = subscribeTextureImageUpdates(healthyListener);
        const requests: Array<{
            onerror: (() => void) | null;
            onload: (() => void) | null;
        }> = [];

        class MockImage {
            decoding: 'async' | 'auto' | 'sync' = 'auto';
            complete = true;
            naturalHeight = 64;
            naturalWidth = 64;
            onerror: (() => void) | null = null;
            onload: (() => void) | null = null;

            set src(_value: string) {
                requests.push(this);
            }
        }

        Object.defineProperty(globalThis, 'Image', {
            configurable: true,
            value: MockImage
        });

        try {
            const first = preloadTileTextureImages();
            const expectedRequestCount = TILE_TEXTURE_IMAGE_IDS.length;
            await vi.waitFor(() => expect(requests).toHaveLength(expectedRequestCount));
            requests.slice(0, expectedRequestCount).forEach((image) => image.onerror?.());
            await first;

            const retry = preloadTileTextureImages();
            await vi.waitFor(() => expect(requests).toHaveLength(expectedRequestCount * 2));
            requests.slice(expectedRequestCount, expectedRequestCount * 2).forEach((image) => image.onload?.());
            await retry;

            requests.slice(0, expectedRequestCount).forEach((image) => image.onerror?.());
            await preloadTileTextureImages();

            expect(requests).toHaveLength(expectedRequestCount * 2);
            expect(failingListener).toHaveBeenCalledTimes(expectedRequestCount);
            expect(healthyListener).toHaveBeenCalledTimes(expectedRequestCount);
        } finally {
            unsubscribeFailing();
            unsubscribeHealthy();
            Object.defineProperty(globalThis, 'Image', {
                configurable: true,
                value: originalImage
            });
        }
    });

    it('retries stalled tile texture preloads once, then keeps the bounded failure', async () => {
        clearTileTextureCachesForDebug();
        vi.useFakeTimers();
        const originalImage = globalThis.Image;
        let requestedCount = 0;

        class MockImage {
            decoding: 'async' | 'auto' | 'sync' = 'auto';
            complete = false;
            naturalHeight = 0;
            naturalWidth = 0;
            onerror: (() => void) | null = null;
            onload: (() => void) | null = null;

            set src(_value: string) {
                requestedCount += 1;
            }
        }

        Object.defineProperty(globalThis, 'Image', {
            configurable: true,
            value: MockImage
        });

        try {
            const preload = preloadTileTextureImages();

            await vi.advanceTimersByTimeAsync(1500);
            await expect(preload).resolves.toBeUndefined();
            expect(requestedCount).toBe(TILE_TEXTURE_IMAGE_IDS.length);

            const retry = preloadTileTextureImages();
            expect(requestedCount).toBe(TILE_TEXTURE_IMAGE_IDS.length * 2);
            await vi.advanceTimersByTimeAsync(1500);
            await expect(retry).resolves.toBeUndefined();

            await preloadTileTextureImages();
            expect(requestedCount).toBe(TILE_TEXTURE_IMAGE_IDS.length * 2);
        } finally {
            vi.useRealTimers();
            Object.defineProperty(globalThis, 'Image', {
                configurable: true,
                value: originalImage
            });
        }
    });

    it('purges overlay and illustration caches when the combined version token changes', () => {
        clearTileTextureCachesForDebug();
        const tile = baseTile('alpha', 'pair-alpha');
        getTileFaceOverlayTexture(tile, 'active', 'high');

        expect(getIllustrationPipelineDebugState().overlayTexture.overlayKeyCount).toBe(1);

        forceIllustrationOverlayCacheVersionForTest('illustrationSchemaVersion=99|textureVersion=777');

        const state = getIllustrationPipelineDebugState();
        expect(state.overlayTexture.overlayKeyCount).toBe(0);
        expect(state.illustrationBitmap.entryCount).toBe(0);
        expect(state.overlayTexture.versionToken).toBe('illustrationSchemaVersion=99|textureVersion=777');
    });

    // Each of these marked a texture for upload mid-turn without changing a pixel (uploadTrace.mjs, 2026-12-17).
    describe('uploads only what changed', () => {
        it('marks a cached face for upload only when its sampling or anisotropy changes', () => {
            setTileTextureSamplingQuality('high');
            const face = getTileFaceOverlayTexture(baseTile('alpha', 'pair-alpha'), 'active', 'high')!;
            const version = face.version;
            setTileTextureSamplingQuality('high');
            applyAnisotropyToCachedTileTextures(face.anisotropy);
            expect(face.version).toBe(version);
            applyAnisotropyToCachedTileTextures(face.anisotropy + 1);
            expect(face.version).toBe(version + 1);
            const normal = getCardPanelNormalTexture()!;
            const normalVersion = normal.version;
            setTileTextureSamplingQuality('low');
            expect(normal.version).toBe(normalVersion + 1);
            expect(normal.generateMipmaps).toBe(false);
        });

        it('hands out the panel normal map without marking it again', () => {
            const first = getCardPanelNormalTexture()!;
            const version = first.version;
            expect(getCardPanelNormalTexture()).toBe(first);
            expect(first.version).toBe(version);
            expect(first.repeat.x).toBeCloseTo(2.35);
        });

        it('shares a face with a match effect without uploading its canvas again', () => {
            const face = getTileFaceOverlayTexture(baseTile('beta', 'pair-beta'), 'matched', 'high')!;
            const sourceVersion = face.source.version;
            const copy = shareTileTexture(face)!;
            expect(copy).not.toBe(face);
            expect(copy.source).toBe(face.source);
            expect(face.source.version).toBe(sourceVersion);
            expect(copy.version).toBeGreaterThan(0);
            expect(shareTileTexture(null)).toBeNull();
        });
    });
});
