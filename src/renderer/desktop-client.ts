import type {
    AchievementUnlockResult,
    CrashReportSummary,
    DesktopApi,
    RunImageSaveResult,
    SaveData,
    Settings
} from '../shared/contracts';
import { createDefaultSaveData, normalizeSaveData, normalizeUnknownSaveDataOrThrow } from '../shared/save-data';

const STORAGE_KEY = 'memory-dungeon-save-data';

const getBrowserStorage = (): Storage | null => {
    if (typeof window === 'undefined') {
        return null;
    }
    return window.localStorage ?? null;
};

/** The stored save, or `null` when nothing has been stored yet. Unreadable storage rejects. */
const readStoredSave = (): SaveData | null => {
    let rawValue: string | null = null;
    try {
        const storage = getBrowserStorage();
        if (!storage) {
            throw new Error('Browser storage is unavailable.');
        }
        rawValue = storage.getItem(STORAGE_KEY);
    } catch (error) {
        console.error('[desktop-client] localStorage read unavailable', error);
        throw error;
    }

    if (!rawValue) {
        return null;
    }

    try {
        return normalizeUnknownSaveDataOrThrow(JSON.parse(rawValue));
    } catch (error) {
        console.error('[desktop-client] localStorage read failed', error);
        throw error;
    }
};

const readLocalSave = (): SaveData => readStoredSave() ?? createDefaultSaveData();

const writeLocalSave = (saveData: SaveData): SaveData => {
    const normalized = normalizeSaveData(saveData);

    try {
        const storage = getBrowserStorage();
        if (!storage) {
            throw new Error('Browser storage is unavailable.');
        }
        storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch (error) {
        console.error('[desktop-client] localStorage write failed', error);
        throw error;
    }

    return normalized;
};

/** Where an unreadable browser save is kept (`<prefix><ISO time>`), newest last. */
export const UNREADABLE_SAVE_KEY_PREFIX = `${STORAGE_KEY}.unreadable.`;
/** As many as the desktop build keeps of its quarantined files would not fit browser storage. */
export const UNREADABLE_SAVES_KEPT = 3;

const setAsideUnreadableSave = (now = new Date()): void => {
    const storage = getBrowserStorage();
    if (!storage) {
        throw new Error('Browser storage is unavailable.');
    }
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
        return;
    }
    storage.setItem(`${UNREADABLE_SAVE_KEY_PREFIX}${now.toISOString()}`, raw);
    const kept: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key?.startsWith(UNREADABLE_SAVE_KEY_PREFIX)) kept.push(key);
    }
    // ISO times sort as text; drop the oldest beyond the limit.
    for (const key of kept.sort().slice(0, Math.max(0, kept.length - UNREADABLE_SAVES_KEPT))) {
        storage.removeItem(key);
    }
};

const fallbackClient: DesktopApi = {
    async saveSettings(settings: Settings): Promise<Settings> {
        const saveData = readLocalSave();
        return writeLocalSave({ ...saveData, settings }).settings;
    },
    /**
     * `null` when nothing has been stored yet. Hydration reads that as a first launch and picks the
     * graphics tier for the device; handing back the default save instead (which carries Medium)
     * meant no web or Play player ever had a tier chosen for them (found on a Mali-G57 tablet,
     * 2026-11-12).
     */
    async getSaveData(): Promise<SaveData | null> {
        return readStoredSave();
    },
    /**
     * Keeps the stored settings, so a stale game snapshot cannot overwrite them. With nothing stored
     * there are none to keep: the first launch's save carries the tier hydration chose, and keeping
     * the default instead wrote Medium over it (the Mali-G57 tablet, 2026-11-12).
     */
    async saveGame(data: SaveData): Promise<SaveData> {
        const currentSave = readStoredSave();
        return writeLocalSave(currentSave ? { ...data, settings: currentSave.settings } : data);
    },
    async checkSaveFile(): Promise<{ status: 'unchanged' }> {
        // One browser profile, one tab's storage: nothing outside the game replaces it while it runs.
        return { status: 'unchanged' };
    },
    async recoverUnreadableSave(): Promise<SaveData> {
        // The notice promises the old save is kept beside the new one: set the unreadable text
        // aside under its own key first, as the desktop build moves the file aside. If it cannot be
        // kept, nothing is overwritten and the call fails, so the notice stays up.
        setAsideUnreadableSave();
        return writeLocalSave(createDefaultSaveData());
    },
    async getCrashReportSummary(): Promise<CrashReportSummary> {
        // The browser fallback has no main process and so no crash logs on disk.
        return { count: 0, directory: '', latestFileName: null };
    },
    async revealSaveFile(): Promise<boolean> {
        // The browser fallback keeps its save in local storage: there is no file to reveal, and
        // saying so lets the caller hide the affordance instead of opening nothing.
        return false;
    },
    async reportRendererError(): Promise<void> {
        // No main process in the browser fallback, so there is nowhere to write a crash log. The
        // boundary still shows the player what happened; only the record on disk is missing.
    },
    async setRichPresence(): Promise<void> {
        // No Steam in the browser fallback; presence is cosmetic, so this is a silent no-op.
    },
    async recordRunStats(): Promise<void> {
        // No Steam in the browser fallback; the profile keeps its own totals.
    },
    async uploadLeaderboardRun(): Promise<void> {
        // No Steam in the browser fallback; the Cloudflare record takes its claims on the results screen.
    },
    async getLeaderboard(): Promise<null> {
        // Null tells the records badge to show the browser's one global record instead.
        return null;
    },
    async uploadDailyRun(): Promise<null> {
        // No Steam in the browser fallback: today's descent stays in the profile's own daily record.
        return null;
    },
    async getDailyLeaderboard(): Promise<null> {
        // No Steam in the browser fallback: today's descent shows a quiet line saying the board is on Steam.
        return null;
    },
    async showGamepadKeyboard(): Promise<boolean> {
        // No Steam keyboard in a browser: the platform's own keyboard (a phone's, say) serves instead.
        return false;
    },
    async unlockAchievement(): Promise<AchievementUnlockResult> {
        return { ok: false, reason: 'not_connected' };
    },
    async isSteamConnected(): Promise<boolean> {
        return false;
    },
    async quitApp(): Promise<void> {
        /* Electron uses preload IPC; web/Vitest uses this no-op unless window.desktop is mocked. */
    },
    /**
     * No save dialog in a browser: the card downloads under its suggested name, which is where a
     * browser's own "Save as" puts it. The copy to the clipboard is the caller's (`saveRunShareImage`).
     */
    async saveRunImage(fileName: string, png: Uint8Array): Promise<RunImageSaveResult> {
        if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
            return 'failed';
        }
        try {
            const url = URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = fileName;
            link.rel = 'noopener';
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            link.remove();
            // The download has its own reference once started; keep the URL a moment for slow hosts.
            window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
            return 'saved';
        } catch (error) {
            console.warn('[desktop-client] run image download failed', error);
            return 'failed';
        }
    }
};

const pickDesktopBridge = (): DesktopApi => {
    if (typeof window === 'undefined') {
        return fallbackClient;
    }
    return window.desktop ?? fallbackClient;
};

export const desktopClient: DesktopApi = pickDesktopBridge();

/**
 * True inside the Electron shell, where "Exit Game" closes a window. In a browser tab, on a phone
 * above all, there is no window to close and the button did nothing; the menu leaves it out.
 */
export const hasDesktopBridge = (): boolean => typeof window !== 'undefined' && window.desktop != null;
