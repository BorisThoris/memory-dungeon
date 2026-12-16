import type { AchievementId, SaveData, SaveFileCheckResult, Settings } from '../shared/contracts';
import {
    normalizeSaveData,
    splitMachineLocalSettings,
    normalizeUnknownSaveDataOrThrow,
    normalizeUnknownSettingsOrThrow
} from '../shared/save-data';
import { ElectronStoreSaveRepository, type SaveRepository } from './saveRepository';
import {
    quarantineSaveFile,
    type SaveRecoveryFileSystem,
    type SaveRecoveryResult
} from './save-recovery';
import { nodeSaveRecoveryFileSystem } from './save-recovery-fs';
import { nodeSaveFileGuardFileSystem, SaveFileGuard, type SaveFileGuardFileSystem, type SaveFileState } from './save-file-guard';
import { mergeWindowState, normalizeWindowState, type WindowState } from './window-bounds';

type PersistenceWriteErrorCode = 'quota' | 'permission' | 'busy' | 'unknown' | 'replaced_by_unreadable';

/** Thrown when `electron-store` cannot persist (disk, permissions, locks). No PII in message. */
export class PersistenceWriteError extends Error {
    readonly code: PersistenceWriteErrorCode;

    constructor(code: PersistenceWriteErrorCode, cause?: unknown) {
        super(`Save write failed (${code})`, cause !== undefined ? { cause } : undefined);
        this.name = 'PersistenceWriteError';
        this.code = code;
    }
}

const mapNodeErrorToCode = (err: unknown): PersistenceWriteErrorCode => {
    const e = err as NodeJS.ErrnoException & { code?: string };
    const code = e?.code;
    if (code === 'ENOSPC') {
        return 'quota';
    }
    if (code === 'EACCES' || code === 'EPERM') {
        return 'permission';
    }
    if (code === 'EBUSY' || code === 'ELOCKED' || code === 'ETXTBSY') {
        return 'busy';
    }
    return 'unknown';
};

export interface RecoverUnreadableSaveResult extends SaveRecoveryResult {
    readonly saveData: SaveData;
}

/** The text a save file holds, as `electron-store` writes it, so a kept copy can be put back by renaming it. */
const saveFileText = (saveData: SaveData): string =>
    JSON.stringify({ saveData: splitMachineLocalSettings(saveData).synced }, undefined, '\t');

const parsesAsJson = (text: string): boolean => {
    try {
        JSON.parse(text);
        return true;
    } catch {
        return false;
    }
};

/** How long a missing or unparseable save must stand unchanged before the game writes over it. */
export const BROKEN_SAVE_SETTLE_MS = 5_000;

export class PersistenceService {
    /** Sees the save change on disk while the game runs (SR-B3, `save-file-guard.ts`). */
    private readonly guard: SaveFileGuard;
    /**
     * Bumped each time the renderer is handed a save that replaced the one it held. A write that
     * names an older revision was made from the replaced profile and is kept aside, not written.
     */
    private revision = 0;
    /**
     * A missing or unparseable file seen once, by its text ('' when missing). It is acted on only
     * when the next look sees the same: a file caught half way through someone else's write must
     * not be set aside and written over before the rest of it lands.
     */
    private brokenSeen: { readonly key: string; readonly atMs: number } | null = null;

    constructor(
        private readonly repository: SaveRepository = new ElectronStoreSaveRepository(),
        private readonly recoveryFileSystem: SaveRecoveryFileSystem = nodeSaveRecoveryFileSystem,
        guardFileSystem: SaveFileGuardFileSystem = nodeSaveFileGuardFileSystem,
        private readonly now: () => string = () => new Date().toISOString()
    ) {
        this.guard = new SaveFileGuard(() => this.repository.saveFilePath(), guardFileSystem);
    }

    /** The guard never stands between the player and a save: if it cannot read, it reports no change. */
    private inspectSaveFile(): SaveFileState {
        try {
            return this.guard.inspect();
        } catch (error) {
            console.error('[persistence] could not check the save file for outside changes', error);
            return { kind: 'unchanged' };
        }
    }

    private acceptSaveFile(): void {
        try {
            this.guard.accept();
        } catch (error) {
            console.error('[persistence] could not note the save file', error);
        }
    }

    /** Keeps a copy the game is about to lose; a failure is logged, and the caller then does not overwrite. */
    private keepAside(text: string, outsideText: string | null): boolean {
        try {
            const name = this.guard.keepText(text, this.now(), outsideText);
            console.warn('[persistence] the save changed on disk; kept this session\'s copy as', name);
            return true;
        } catch (error) {
            console.error('[persistence] could not keep this session\'s copy of the save', error);
            return false;
        }
    }

    private readStoredSaveData(): SaveData | null {
        const raw = this.repository.getSaveData();
        return raw === undefined || raw === null ? null : normalizeUnknownSaveDataOrThrow(raw);
    }

    private commitSaveData(nextSave: SaveData): void {
        try {
            this.repository.setSaveData(nextSave);
        } catch (error) {
            const code = mapNodeErrorToCode(error);
            console.error('[persistence] store.set failed', code, error);
            throw new PersistenceWriteError(code, error);
        }
    }

    getSaveData(): SaveData {
        return this.readStoredSaveData() ?? normalizeSaveData();
    }

    /**
     * The save as the renderer is handed it: null when this machine has never saved, which
     * hydration reads as a first launch and so picks the device's graphics tier (as the web client
     * does since 2026-11-12). Every write path keeps using `getSaveData`, defaults included.
     */
    getStoredSaveData(): SaveData | null {
        const stored = this.readStoredSaveData();
        // What the renderer now holds is what is on disk: an outside change is measured from here.
        this.acceptSaveFile();
        // A renderer that loads afresh (a new window, a reload) starts again at revision 0.
        this.revision = 0;
        return stored;
    }

    /**
     * Asked by the running renderer (every few seconds, on focus and after each write; a Deck waking
     * from suspend runs the next tick): has the save changed on disk since it was handed out?
     *
     * - A readable save from outside (Steam Cloud, a second device) is handed back to be loaded, and
     *   this session's copy is kept beside it under a `.replaced-` name. Never a merge: the save on
     *   disk wins, the other is kept.
     * - A missing or unparseable file (half written, damaged) asks the renderer to write its profile
     *   again; `saveGame` sets the damaged file aside first.
     * - A save this build cannot read (a newer build's) is left alone, and this session's copy kept.
     */
    checkSaveFile(): SaveFileCheckResult {
        const state = this.inspectSaveFile();
        if (state.kind === 'unchanged') return { status: 'unchanged' };
        if (state.kind === 'missing' || !parsesAsJson(state.text)) {
            return this.brokenHasSettled(state) ? { status: 'rewrite' } : { status: 'unchanged' };
        }
        this.brokenSeen = null;
        let outside: SaveData | null;
        try {
            outside = this.readStoredSaveData();
        } catch (error) {
            console.error('[persistence] the save on disk changed to one this build cannot read', error);
            this.keepSessionCopy(state.text);
            return { status: 'unreadable' };
        }
        if (outside === null) return { status: 'rewrite' };
        this.keepSessionCopy(state.text);
        this.acceptSaveFile();
        this.revision += 1;
        return { status: 'reloaded', saveData: outside, revision: this.revision };
    }

    /**
     * True when this missing or unparseable file has stood as it is for {@link BROKEN_SAVE_SETTLE_MS};
     * notes it otherwise.
     */
    private brokenHasSettled(state: SaveFileState): boolean {
        const key = state.kind === 'changed' ? state.text : '';
        const atMs = Date.parse(this.now());
        if (this.brokenSeen?.key === key) return atMs - this.brokenSeen.atMs >= BROKEN_SAVE_SETTLE_MS;
        this.brokenSeen = { atMs, key };
        return false;
    }

    private keepSessionCopy(outsideText: string): void {
        try {
            const name = this.guard.keepSessionCopy(outsideText, this.now());
            if (name) console.warn('[persistence] the save changed on disk; kept this session\'s copy as', name);
        } catch (error) {
            console.error('[persistence] could not keep this session\'s copy of the save', error);
        }
    }

    getSettings(): Settings {
        return this.getSaveData().settings;
    }

    getWindowState(): WindowState {
        return normalizeWindowState(this.repository.getWindowState());
    }

    /**
     * Merged rather than replaced: a window closed while minimized reports no usable bounds, and
     * overwriting with that would lose the size the player actually chose. Failures here are
     * logged and swallowed — where the window sat is never worth refusing to quit over.
     */
    saveWindowState(captured: WindowState): void {
        try {
            this.repository.setWindowState(mergeWindowState(this.getWindowState(), captured));
        } catch (error) {
            console.error('[persistence] window state write failed', error);
        }
    }

    /**
     * Commits a change made on top of the save as it is on disk now (settings, an achievement), so
     * an outside save is built on rather than overwritten. The baseline moves only if the file was
     * this session's: otherwise the renderer still holds the old profile and must be told to reload.
     */
    private commitOnTopOfDisk(nextSave: SaveData, before: SaveFileState): void {
        this.commitSaveData(nextSave);
        if (before.kind === 'unchanged') this.acceptSaveFile();
    }

    saveSettings(settings: unknown): SaveData {
        const normalizedSettings = normalizeUnknownSettingsOrThrow(settings);
        const before = this.inspectSaveFile();
        const nextSave = normalizeSaveData({
            ...this.getSaveData(),
            settings: normalizedSettings
        });

        this.commitOnTopOfDisk(nextSave, before);
        return nextSave;
    }

    /**
     * Keeps the stored settings, so a stale game snapshot cannot overwrite them. With nothing stored
     * there are none to keep: the first launch's save carries the tier hydration chose, and keeping
     * the default instead would write Medium over it (as the web client did until 2026-11-12).
     */
    saveGame(saveData: unknown, revision?: unknown): SaveData {
        const normalizedSave = normalizeUnknownSaveDataOrThrow(saveData);
        const state = this.inspectSaveFile();

        // Made from a profile the renderer has since been told to replace: keep it, write nothing.
        if (typeof revision === 'number' && revision < this.revision) {
            this.keepAside(saveFileText(normalizedSave), state.kind === 'changed' ? state.text : null);
            return this.getSaveData();
        }

        const broken = state.kind === 'missing' || (state.kind === 'changed' && !parsesAsJson(state.text));
        if (broken && !this.brokenHasSettled(state)) {
            // Maybe still being written by Steam or another device: fail this write, look again later.
            throw new PersistenceWriteError('busy');
        }
        this.brokenSeen = null;

        if (state.kind === 'changed') {
            if (broken) {
                // Half written or damaged: set it aside as an unreadable save, then write this session's.
                try {
                    quarantineSaveFile(this.repository.saveFilePath(), this.now(), this.recoveryFileSystem);
                } catch (error) {
                    console.error('[persistence] could not set the damaged save aside; not overwriting it', error);
                    throw new PersistenceWriteError('replaced_by_unreadable', error);
                }
                this.repository.clearSaveFile?.();
                this.commitSaveData(normalizedSave);
                this.acceptSaveFile();
                return normalizedSave;
            }
            let outside: SaveData | null;
            try {
                outside = this.readStoredSaveData();
            } catch (error) {
                // A save this build cannot read (a newer build's): never overwrite it; keep ours beside it.
                this.keepAside(saveFileText(normalizedSave), state.text);
                throw new PersistenceWriteError('replaced_by_unreadable', error);
            }
            if (outside !== null) {
                // A save from outside is live now; this snapshot was made from the one it replaced.
                if (!this.keepAside(saveFileText(normalizedSave), state.text)) {
                    throw new PersistenceWriteError('unknown');
                }
                return this.getSaveData();
            }
        }

        const stored = this.readStoredSaveData();
        const nextSave = normalizeSaveData({
            ...normalizedSave,
            settings: stored ? stored.settings : normalizedSave.settings
        });
        this.commitSaveData(nextSave);
        this.acceptSaveFile();
        return nextSave;
    }

    /**
     * The way out of a save this build cannot read. Copies the file aside under a timestamped name
     * and starts a fresh profile, so writing works again without the old save being destroyed.
     *
     * The quarantine copy is best-effort: if it fails (a full disk, a read-only directory) the
     * reset still happens, because leaving the player stuck with autosave off is the worse outcome
     * and they can already see the notice that says so.
     */
    recoverUnreadableSave(nowIso: string = new Date().toISOString()): RecoverUnreadableSaveResult {
        let recovery: SaveRecoveryResult = { pruned: [], quarantinedAs: null };
        try {
            recovery = quarantineSaveFile(this.repository.saveFilePath(), nowIso, this.recoveryFileSystem);
        } catch (error) {
            console.error('[persistence] could not set the unreadable save aside', error);
        }
        const fresh = normalizeSaveData();
        this.commitSaveData(fresh);
        this.acceptSaveFile();
        return { ...recovery, saveData: fresh };
    }

    /** Where the save lives, for the reveal action and for anything that has to name the file. */
    saveFilePath(): string {
        return this.repository.saveFilePath();
    }

    unlockAchievement(achievementId: AchievementId): SaveData {
        const before = this.inspectSaveFile();
        const saveData = this.getSaveData();
        if (saveData.achievements[achievementId]) {
            return saveData;
        }
        const nextSave = normalizeSaveData({
            ...saveData,
            achievements: {
                ...saveData.achievements,
                [achievementId]: true
            }
        });

        this.commitOnTopOfDisk(nextSave, before);
        return nextSave;
    }
}
