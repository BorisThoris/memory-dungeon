import { tr } from '../../shared/i18n';
import type { SaveData } from '../../shared/contracts';
import { normalizeUnknownSaveDataOrThrow } from '../../shared/save-data';

/**
 * Asks main whether the save changed on disk under the running game (SR-B3,
 * `src/main/save-file-guard.ts`): Steam Cloud after a Deck wakes from suspend, or a second device.
 *
 * Asked on a short clock, when the window comes back into view or focus, and after every write.
 * Timers stop while a machine sleeps and fire again on waking, so a long suspend is followed by a
 * check within one tick; Steam's download after a resume, which can land seconds later, by the next.
 */
export const SAVE_FILE_CHECK_INTERVAL_MS = 10_000;

export const SAVE_RELOADED_NOTICE = tr.s(
    'Your save changed on disk (Steam Cloud or another device), so it was loaded. The copy from this session is kept beside it.'
);

export type SaveFileCheckOutcome =
    | { readonly kind: 'none' }
    | { readonly kind: 'rewrite' }
    | { readonly kind: 'reload'; readonly saveData: SaveData; readonly revision: number };

/** Reads main's answer; anything malformed is read as "no change", never as a reload. */
export const normalizeSaveFileCheck = (raw: unknown): SaveFileCheckOutcome => {
    if (typeof raw !== 'object' || raw === null) return { kind: 'none' };
    const { status, saveData, revision } = raw as { status?: unknown; saveData?: unknown; revision?: unknown };
    if (status === 'rewrite') return { kind: 'rewrite' };
    if (status !== 'reloaded' || typeof revision !== 'number' || !Number.isFinite(revision)) return { kind: 'none' };
    try {
        return { kind: 'reload', saveData: normalizeUnknownSaveDataOrThrow(saveData), revision };
    } catch {
        return { kind: 'none' };
    }
};

export interface SaveFileWatchDeps {
    check: () => Promise<unknown>;
    /** False before hydration and while writes are paused by an unreadable save. */
    isActive: () => boolean;
    onReload: (saveData: SaveData, revision: number) => void;
    /** The file is gone or damaged: write the profile again (main sets a damaged file aside first). */
    onRewrite: () => void;
}

export const createSaveFileWatch = (deps: SaveFileWatchDeps): { checkNow: () => Promise<SaveFileCheckOutcome> } => {
    let inFlight: Promise<SaveFileCheckOutcome> | null = null;
    const run = async (): Promise<SaveFileCheckOutcome> => {
        if (!deps.isActive()) return { kind: 'none' };
        let outcome: SaveFileCheckOutcome;
        try {
            outcome = normalizeSaveFileCheck(await deps.check());
        } catch (error) {
            console.warn('[save-file-watch] check failed', error);
            return { kind: 'none' };
        }
        if (!deps.isActive()) return { kind: 'none' };
        if (outcome.kind === 'reload') deps.onReload(outcome.saveData, outcome.revision);
        if (outcome.kind === 'rewrite') deps.onRewrite();
        return outcome;
    };
    return {
        checkNow: () => {
            inFlight ??= run().finally(() => {
                inFlight = null;
            });
            return inFlight;
        }
    };
};

/** Runs the check on the clock, on focus and when the page is shown again. Returns the stop. */
export const startSaveFileWatch = (checkNow: () => unknown, target: Window = window): (() => void) => {
    const tick = (): void => void checkNow();
    const onVisibility = (): void => {
        if (target.document.visibilityState === 'visible') tick();
    };
    const timer = target.setInterval(tick, SAVE_FILE_CHECK_INTERVAL_MS);
    target.addEventListener('focus', tick);
    target.document.addEventListener('visibilitychange', onVisibility);
    return () => {
        target.clearInterval(timer);
        target.removeEventListener('focus', tick);
        target.document.removeEventListener('visibilitychange', onVisibility);
    };
};
