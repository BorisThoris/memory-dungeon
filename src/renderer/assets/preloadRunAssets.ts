import { preloadSampledSfx } from '../audio/sampledSfx';
import { preloadUiSfx } from '../audio/uiSfx';
import { preloadGameplayMusic } from '../audio/gameplayMusic';
import { prepareDailyMusic } from '../audio/dailyMusic';
import { unfinishedAudioPreloadUrls } from '../audio/preloadAudioBuffers';
import { getAllCardIllustrationUrls } from '../cardFace/cardIllustrationRegistry';
import {
    getCardIllustrationImageByUrl,
    preloadCardIllustrationImages,
    subscribeCardIllustrationImageReady
} from '../cardFace/cardIllustrationImages';
import { preloadCardRankOpentypeFont } from '../cardFace/opentypeCardRankFont';
import { preloadTileTextureImages } from '../components/tileTextures';
import type { GraphicsQualityPreset } from '../../shared/contracts';
import { noteBootMilestone } from '../bootMilestones';
import { preloadRelicArtImages, preloadUiRasterImagesFully, unfinishedSceneRasterUrls } from './preloadStartupAssets';

/**
 * Everything a run touches, loaded and decoded before the board appears.
 *
 * Measured before this existed (a headless run from the main menu): with the board up, all eleven
 * game sound effects were still being fetched 2.7-5.6s into play - so the first flips and matches
 * were silent - a display font arrived 16s in, and the run's music started streaming as the board
 * mounted. The card art only looked ready because the menu had given an idle warm-up time to
 * finish; a player who clicked Play at once beat it, and a face drawn before its image landed was
 * drawn from the procedural fallback and then swapped. The loading screen waited for code, never
 * for assets.
 *
 * So: one memoised promise, started at boot behind the intro and again (a no-op by then) when a
 * run starts, which the run's loading screen waits on. Every step is bounded: a missing or broken
 * asset costs its share of `RUN_ASSET_STEP_CAP_MS`, never the run, and each step reports when it is
 * no longer being waited on, whether or not it succeeded - the same rule the boot rail follows.
 */

export type RunAssetStepId = 'art' | 'tiles' | 'scene' | 'sound' | 'music' | 'type';

export interface RunAssetProgress {
    completed: number;
    total: number;
    step: RunAssetStepId;
    label: string;
}

const RUN_ASSET_STEP_LABELS: Record<RunAssetStepId, string> = {
    art: 'Painting the cards…',
    tiles: 'Cutting the tiles…',
    scene: 'Lighting the hall…',
    sound: 'Tuning the room…',
    music: 'Finding the tune…',
    type: 'Setting the type…'
};

export const RUN_ASSET_STEP_TOTAL = Object.keys(RUN_ASSET_STEP_LABELS).length;

/** No single step may hold the board back longer than this; what is still missing loads lazily as before. */
export const RUN_ASSET_STEP_CAP_MS = 12_000;

const withCap = <T,>(operation: Promise<T>, capMs = RUN_ASSET_STEP_CAP_MS, onCap?: () => void): Promise<T | undefined> =>
    new Promise((resolve) => {
        const timer = globalThis.setTimeout(() => {
            onCap?.();
            resolve(undefined);
        }, capMs);
        operation.then(
            (value) => {
                globalThis.clearTimeout(timer);
                resolve(value);
            },
            () => {
                globalThis.clearTimeout(timer);
                resolve(undefined);
            }
        );
    });

/**
 * The illustration loader resolves each image after a short timeout whether or not it arrived (and
 * then keeps loading it), so awaiting it does not mean the art is there. This waits until every
 * URL is actually decoded in the cache, or the cap.
 */
const waitForCardArt = async (urls: readonly string[]): Promise<void> => {
    await preloadCardIllustrationImages(urls, { concurrency: 6 });
    const missing = (): number => urls.filter((url) => !getCardIllustrationImageByUrl(url)?.naturalWidth).length;
    if (missing() === 0) return;
    // An image that failed never arrives, so this ends on the step cap rather than holding a listener forever.
    await new Promise<void>((resolve) => {
        const deadline = globalThis.setTimeout(finish, RUN_ASSET_STEP_CAP_MS);
        const unsubscribe = subscribeCardIllustrationImageReady(() => {
            if (missing() === 0) finish();
        });
        function finish(): void {
            globalThis.clearTimeout(deadline);
            unsubscribe();
            resolve();
        }
    });
};

/** Every font face the page declares for Latin text, loaded now rather than on the first glyph that needs it. */
const loadDocumentFonts = async (): Promise<void> => {
    if (typeof document === 'undefined' || !document.fonts) return;
    // Every face the page declares: global.css imports only the Latin subsets (`latin-*.css`), and the
    // browser reports their range as the full U+0-10FFFF, so a range filter matched nothing and the step
    // loaded no font at all - Cinzel 800 still arrived six seconds into play.
    const faces: FontFace[] = [];
    document.fonts.forEach((face) => {
        if (face.status === 'unloaded') faces.push(face);
    });
    await Promise.all(faces.map((face) => face.load().catch(() => undefined)));
};

let started: Promise<void> | null = null;
let finished = false;
const listeners = new Set<(progress: RunAssetProgress) => void>();
let lastProgress: RunAssetProgress | null = null;

/** Subscribe to progress; the latest report is replayed at once so a late subscriber is not blank. */
export const subscribeRunAssetProgress = (listener: (progress: RunAssetProgress) => void): (() => void) => {
    listeners.add(listener);
    if (lastProgress) listener(lastProgress);
    return () => {
        listeners.delete(listener);
    };
};

/** True once the loading screen stops waiting: every step done, or let go by its cap (`runAssetRelease` says which). */
export const runAssetsReady = (): boolean => finished;

/**
 * How the loading screen let the board go: the steps it stopped waiting for at `RUN_ASSET_STEP_CAP_MS`, and the
 * assets those steps still had to bring in when the board was let mount (as the preload asks for them), which then
 * arrive with the board up. On a healthy device both are empty. On a starved one (the WSL VM at load 6-44,
 * 2026-12-03) the scene, art and sound queues are still fetching when the board appears - the last realm and
 * boss-room plates, the last samples: the cap doing its job, not an asset missing from the preload
 * (`e2e/asset-streaming.spec.ts` holds every other request from the release on to zero).
 */
export interface RunAssetRelease {
    cappedSteps: RunAssetStepId[];
    unfinishedUrls: string[];
    /**
     * `performance.now()` when the run's loading screen had its code and this preload and let the board mount
     * (`noteRunBoardReleased`), or null before the first run. From then on nothing new is fetched.
     */
    boardReleasedAt: number | null;
}

let release: Omit<RunAssetRelease, 'boardReleasedAt'> | null = null;
let boardReleasedAt: number | null = null;
let readUnfinishedUrls: (() => string[]) | null = null;

export const runAssetRelease = (): RunAssetRelease | null => (release ? { ...release, boardReleasedAt } : null);

/** The run's loading screen calls this as it lets the first board mount (`App.tsx`). */
export const noteRunBoardReleased = (): void => {
    if (boardReleasedAt !== null) return;
    boardReleasedAt = performance.now();
    // Taken again now: what landed between the cap and the board (the menu may sit in between) is not still to come.
    if (release && readUnfinishedUrls) release = { ...release, unfinishedUrls: readUnfinishedUrls() };
};

/**
 * Starts (once) and returns the run-asset preload. Safe to call from boot and again at run start:
 * the second call gets the same promise.
 */
export const preloadRunAssets = (options: { graphicsQuality?: GraphicsQualityPreset } = {}): Promise<void> => {
    if (started) return started;
    // jsdom never loads an image or a sound, so under test every step would sit out its cap.
    if (import.meta.env.MODE === 'test') {
        finished = true;
        started = Promise.resolve();
        return started;
    }
    let completed = 0;
    const cappedSteps: RunAssetStepId[] = [];
    const track = (step: RunAssetStepId, operation: Promise<unknown>): Promise<void> =>
        withCap(operation, RUN_ASSET_STEP_CAP_MS, () => {
            cappedSteps.push(step);
            noteBootMilestone(`run-asset-capped:${step}`);
        }).then(() => {
            noteBootMilestone(`run-asset:${step}`);
            completed += 1;
            lastProgress = { completed, total: RUN_ASSET_STEP_TOTAL, step, label: RUN_ASSET_STEP_LABELS[step] };
            for (const listener of listeners) listener(lastProgress);
        });
    const cardArtUrls = getAllCardIllustrationUrls();
    // What a capped step had not brought in when the board was let go. The steps that load through queues of
    // workers (card art, scene, sound samples) still ask for more after that; tiles, the music and the type make
    // all their requests at once, at boot (a 2026-12-03 bundle run caught the sound queue's last samples).
    const unfinishedUrls = (): string[] => [
        ...(cappedSteps.includes('art') ? cardArtUrls.filter((url) => !getCardIllustrationImageByUrl(url)?.naturalWidth) : []),
        ...(cappedSteps.includes('scene') ? unfinishedSceneRasterUrls() : []),
        ...(cappedSteps.includes('sound') ? unfinishedAudioPreloadUrls() : [])
    ];
    readUnfinishedUrls = unfinishedUrls;
    noteBootMilestone('run-assets-start');
    started = Promise.all([
        track('art', waitForCardArt(cardArtUrls)),
        track('tiles', preloadTileTextureImages()),
        // The room's plates, and the store stop's relic paintings on workers of their own (ST-7).
        track('scene', Promise.all([preloadUiRasterImagesFully(), preloadRelicArtImages()])),
        track('sound', Promise.all([preloadSampledSfx(), preloadUiSfx()])),
        // The recorded loops, and the day's own pieces composed and rendered for this player (`dailyMusic.ts`).
        track('music', Promise.all([preloadGameplayMusic(), prepareDailyMusic()])),
        track(
            'type',
            Promise.all([loadDocumentFonts(), preloadCardRankOpentypeFont(options.graphicsQuality ?? 'high')])
        )
    ]).then(() => {
        release = { cappedSteps: [...cappedSteps], unfinishedUrls: unfinishedUrls() };
        finished = true;
        noteBootMilestone('run-assets-done');
    });
    return started;
};

export const resetRunAssetPreloadForTests = (): void => {
    started = null;
    finished = false;
    release = null;
    boardReleasedAt = null;
    readUnfinishedUrls = null;
    lastProgress = null;
    listeners.clear();
};
