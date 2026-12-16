import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, dialog, ipcMain, shell } from 'electron';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import type {
    CrashReportSummary,
    DisplayMode,
    GamepadKeyboardRequest,
    RendererErrorKind,
    RichPresenceState,
    RunImageSaveResult,
    SaveData,
    SteamDailyBoardView,
    SteamDailyResult,
    SteamLeaderboardView,
    Settings
} from '../shared/contracts';
import { normalizeRendererErrorReport, normalizeUnknownAchievementId } from '../shared/desktop-api-boundary';
import { IPC_CHANNELS, IPC_CHANNELS_LEGACY_DESKTOP } from '../shared/ipc-channels';
import { normalizeSteamRunStats } from '../shared/steam-stats';
import {
    isSteamLeaderboardId,
    normalizeSteamDailyBoardRequest,
    normalizeSteamDailyRun,
    normalizeSteamLeaderboardRun
} from '../shared/steam-leaderboards';
import type { PersistenceService } from './persistence';
import type { SteamAdapter } from './steam';
import { resolveEffectiveDisplayMode } from './window-bounds';

/** On a Steam Deck the window stays fullscreen whatever the setting says (SR-C1, `window-bounds.ts`). */
const applyDisplayMode = (window: BrowserWindow, mode: DisplayMode, onSteamDeck: boolean): void => {
    window.setFullScreen(resolveEffectiveDisplayMode(mode, onSteamDeck) === 'fullscreen');
};

const MAX_KEYBOARD_COORDINATE = 32_767;

const keyboardCoordinate = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value)
        ? Math.min(MAX_KEYBOARD_COORDINATE, Math.max(0, Math.round(value)))
        : null;

/** Untrusted input from the renderer: a rect of finite numbers, or nothing to show a keyboard over. */
export const normalizeGamepadKeyboardRequest = (value: unknown): GamepadKeyboardRequest | null => {
    if (typeof value !== 'object' || value === null) {
        return null;
    }
    const record = value as Record<string, unknown>;
    const x = keyboardCoordinate(record.x);
    const y = keyboardCoordinate(record.y);
    const width = keyboardCoordinate(record.width);
    const height = keyboardCoordinate(record.height);
    if (x === null || y === null || width === null || height === null) {
        return null;
    }
    return { x, y, width, height, padConnected: record.padConnected === true };
};

/** The run card's size (`runShareCardModel.ts`): anything else the renderer sends is not a run card. */
export const RUN_IMAGE_WIDTH = 1200;
export const RUN_IMAGE_HEIGHT = 630;
/** A 1200x630 card of flat ink and text is a few hundred kilobytes; this leaves room and no more. */
export const RUN_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const DEFAULT_RUN_IMAGE_NAME = 'memory-dungeon-run.png';

const readUint32 = (bytes: Uint8Array, offset: number): number =>
    ((bytes[offset] ?? 0) * 0x1000000) + (((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0));

/** A suggested name only (the dialog decides the path): plain characters, ending in .png. */
const normalizeRunImageName = (value: unknown): string => {
    if (typeof value !== 'string') return DEFAULT_RUN_IMAGE_NAME;
    const base = value.replace(/\.png$/iu, '').replace(/[^A-Za-z0-9._-]+/gu, '-').replace(/^[.-]+/u, '').slice(0, 80);
    return base.length > 0 ? `${base}.png` : DEFAULT_RUN_IMAGE_NAME;
};

/**
 * Untrusted input from the renderer: a PNG of exactly the run card's size, under the cap, and a
 * name to suggest. Anything else is refused, so the save channel cannot write arbitrary bytes.
 */
export const normalizeRunImageRequest = (fileName: unknown, png: unknown): { fileName: string; png: Uint8Array } | null => {
    const bytes = png instanceof Uint8Array ? png : png instanceof ArrayBuffer ? new Uint8Array(png) : null;
    if (!bytes || bytes.byteLength < 33 || bytes.byteLength > RUN_IMAGE_MAX_BYTES) return null;
    if (PNG_SIGNATURE.some((byte, index) => bytes[index] !== byte)) return null;
    // The first chunk is IHDR (bytes 12-15), its width and height at 16 and 20.
    if (String.fromCharCode(bytes[12] ?? 0, bytes[13] ?? 0, bytes[14] ?? 0, bytes[15] ?? 0) !== 'IHDR') return null;
    if (readUint32(bytes, 16) !== RUN_IMAGE_WIDTH || readUint32(bytes, 20) !== RUN_IMAGE_HEIGHT) return null;
    return { fileName: normalizeRunImageName(fileName), png: bytes };
};

export interface RendererErrorSink {
    record: (kind: RendererErrorKind, error: unknown, detail?: string | null) => void;
    /** Where the logs live, and what earlier sessions left there. */
    readonly directory: string;
    readonly priorCrashes: { readonly count: number; readonly latestFileName: string | null };
}

/** Anything else the renderer claims is recorded as a render error rather than trusted. */
const RENDERER_ERROR_KINDS: readonly RendererErrorKind[] = [
    'renderer_error',
    'renderer_window_error',
    'renderer_unhandled_rejection'
];

const normalizeRendererErrorKind = (value: unknown): RendererErrorKind =>
    RENDERER_ERROR_KINDS.find((kind) => kind === value) ?? 'renderer_error';

export const registerIpcHandlers = (
    getMainWindow: () => BrowserWindow | null,
    persistence: PersistenceService,
    steamAdapter: SteamAdapter,
    /** Where a caught render error is written down. Optional so existing callers keep working. */
    rendererErrorSink: RendererErrorSink | null = null
): void => {
    const register = (channel: string, handler: Parameters<typeof ipcMain.handle>[1]): void => {
        ipcMain.handle(channel, handler);
    };


    const getSaveData = (): ReturnType<PersistenceService['getStoredSaveData']> => {
        try {
            return persistence.getStoredSaveData();
        } catch (error) {
            console.error('[ipc] get-save-data failed', error);
            throw error;
        }
    };
    register(IPC_CHANNELS.saveGetSaveData, getSaveData);
    register(IPC_CHANNELS_LEGACY_DESKTOP.getSaveData, getSaveData);

    const isSteamConnected = (): boolean => {
        try {
            return steamAdapter.isConnected();
        } catch (error) {
            console.error('[ipc] steam is-connected failed', error);
            throw error;
        }
    };
    register(IPC_CHANNELS.steamIsConnected, isSteamConnected);
    register(IPC_CHANNELS_LEGACY_DESKTOP.isSteamConnected, isSteamConnected);


    const saveSettings = (_event: IpcMainInvokeEvent, settings: unknown): Settings => {
        let saveData: SaveData;
        try {
            saveData = persistence.saveSettings(settings);
        } catch (error) {
            console.error('[ipc] save-settings failed', error);
            throw error;
        }
        const window = getMainWindow();
        if (window && !window.isDestroyed()) {
            try {
                applyDisplayMode(window, saveData.settings.displayMode, steamAdapter.isRunningOnSteamDeck());
            } catch (error) {
                console.error('[ipc] saved display mode could not be applied', saveData.settings.displayMode, error);
            }
        }
        return saveData.settings;
    };
    register(IPC_CHANNELS.saveSaveSettings, saveSettings);
    register(IPC_CHANNELS_LEGACY_DESKTOP.saveSettings, saveSettings);

    const saveGame = (_event: IpcMainInvokeEvent, saveData: unknown, revision?: unknown): SaveData => {
        try {
            return persistence.saveGame(saveData, revision);
        } catch (error) {
            console.error('[ipc] save-game failed', error);
            throw error;
        }
    };
    register(IPC_CHANNELS.saveSaveGame, saveGame);
    register(IPC_CHANNELS_LEGACY_DESKTOP.saveGame, saveGame);

    const checkSaveFile = () => {
        try {
            return persistence.checkSaveFile();
        } catch (error) {
            console.error('[ipc] check-save-file failed', error);
            throw error;
        }
    };
    register(IPC_CHANNELS.saveCheckFile, checkSaveFile);
    register(IPC_CHANNELS_LEGACY_DESKTOP.checkSaveFile, checkSaveFile);

    const recoverUnreadableSave = () => {
        try {
            return persistence.recoverUnreadableSave();
        } catch (error) {
            console.error('[ipc] recover-unreadable-save failed', error);
            throw error;
        }
    };
    register(IPC_CHANNELS.saveRecoverUnreadable, recoverUnreadableSave);
    register(IPC_CHANNELS_LEGACY_DESKTOP.recoverUnreadableSave, recoverUnreadableSave);

    const reportRendererError = (_event: IpcMainInvokeEvent, rawReport: unknown, rawKind?: unknown): void => {
        try {
            const report = normalizeRendererErrorReport(rawReport);
            // Rebuilt as an Error so the crash log formats and redacts it like every other crash.
            const error = new Error(report.message);
            error.stack = report.stack ?? error.stack;
            rendererErrorSink?.record(normalizeRendererErrorKind(rawKind), error, report.componentStack);
        } catch (error) {
            // A failure to write the report must not take out the screen apologising for one.
            console.error('[ipc] report-renderer-error failed', error);
        }
    };
    register(IPC_CHANNELS.diagnosticsReportRendererError, reportRendererError);
    register(IPC_CHANNELS_LEGACY_DESKTOP.reportRendererError, reportRendererError);

    const getCrashReportSummary = (): CrashReportSummary => ({
        count: rendererErrorSink?.priorCrashes.count ?? 0,
        directory: rendererErrorSink?.directory ?? '',
        latestFileName: rendererErrorSink?.priorCrashes.latestFileName ?? null
    });
    register(IPC_CHANNELS.diagnosticsGetCrashSummary, getCrashReportSummary);
    register(IPC_CHANNELS_LEGACY_DESKTOP.getCrashReportSummary, getCrashReportSummary);

    const unlockAchievement = (_event: IpcMainInvokeEvent, rawAchievementId: unknown) => {
        try {
            const achievementId = normalizeUnknownAchievementId(rawAchievementId);
            if (!achievementId) {
                return { ok: false, reason: 'persistence_error', detail: 'Invalid achievement id.' } as const;
            }
            persistence.unlockAchievement(achievementId);
            return steamAdapter.unlockAchievement(achievementId);
        } catch (error) {
            console.error('[ipc] unlock-achievement failed', rawAchievementId, error);
            throw error;
        }
    };
    register(IPC_CHANNELS.steamUnlockAchievement, unlockAchievement);
    register(IPC_CHANNELS_LEGACY_DESKTOP.unlockAchievement, unlockAchievement);

    /** Cosmetic: a presence failure must never surface to the renderer as a rejected invoke. */
    const setRichPresence = (_event: IpcMainInvokeEvent, state: RichPresenceState): void => {
        try {
            steamAdapter.setRichPresence(state);
        } catch (error) {
            console.warn('[ipc] rich presence update failed', error);
        }
    };
    register(IPC_CHANNELS.steamSetRichPresence, setRichPresence);
    register(IPC_CHANNELS_LEGACY_DESKTOP.setRichPresence, setRichPresence);

    /** Like presence, stats are a side channel: a failure is logged, never handed to the run. */
    const recordRunStats = (_event: IpcMainInvokeEvent, stats: unknown): void => {
        try {
            steamAdapter.recordRunStats(normalizeSteamRunStats(stats));
        } catch (error) {
            console.warn('[ipc] steam stats update failed', error);
        }
    };
    register(IPC_CHANNELS.steamRecordRunStats, recordRunStats);
    register(IPC_CHANNELS_LEGACY_DESKTOP.recordRunStats, recordRunStats);

    /** Leaderboards (SR-B5): the adapter decides whether the run ranks; nothing here rejects to the renderer. */
    const uploadLeaderboardRun = async (_event: IpcMainInvokeEvent, run: unknown): Promise<void> => {
        const normalized = normalizeSteamLeaderboardRun(run);
        if (!normalized) {
            return;
        }
        try {
            await steamAdapter.uploadLeaderboardRun(normalized);
        } catch (error) {
            console.warn('[ipc] leaderboard upload failed', error);
        }
    };
    register(IPC_CHANNELS.steamUploadLeaderboardRun, uploadLeaderboardRun);
    register(IPC_CHANNELS_LEGACY_DESKTOP.uploadLeaderboardRun, uploadLeaderboardRun);

    const getLeaderboard = async (_event: IpcMainInvokeEvent, boardId: unknown): Promise<SteamLeaderboardView | null> => {
        if (!isSteamLeaderboardId(boardId)) {
            return null;
        }
        try {
            return await steamAdapter.getLeaderboard(boardId);
        } catch (error) {
            console.warn('[ipc] leaderboard download failed', error);
            return null;
        }
    };
    register(IPC_CHANNELS.steamGetLeaderboard, getLeaderboard);
    register(IPC_CHANNELS_LEGACY_DESKTOP.getLeaderboard, getLeaderboard);

    /** Today's descent (`daily-seed.ts`): a malformed day or run uploads nothing, and nothing rejects to the renderer. */
    const uploadDailyRun = async (_event: IpcMainInvokeEvent, run: unknown): Promise<SteamDailyResult | null> => {
        const normalized = normalizeSteamDailyRun(run);
        if (!normalized) {
            return null;
        }
        try {
            return await steamAdapter.uploadDailyRun(normalized);
        } catch (error) {
            console.warn('[ipc] daily upload failed', error);
            return null;
        }
    };
    register(IPC_CHANNELS.steamUploadDailyRun, uploadDailyRun);
    register(IPC_CHANNELS_LEGACY_DESKTOP.uploadDailyRun, uploadDailyRun);

    /** Today's descent's board, read for the game's own view of it: a malformed day reads nothing, nothing rejects. */
    const getDailyLeaderboard = async (
        _event: IpcMainInvokeEvent,
        dateKey: unknown,
        rulesVersion: unknown
    ): Promise<SteamDailyBoardView | null> => {
        const request = normalizeSteamDailyBoardRequest(dateKey, rulesVersion);
        if (!request) {
            return null;
        }
        try {
            return await steamAdapter.getDailyLeaderboard(request.dateKey, request.rulesVersion);
        } catch (error) {
            console.warn('[ipc] daily board download failed', error);
            return null;
        }
    };
    register(IPC_CHANNELS.steamGetDailyLeaderboard, getDailyLeaderboard);
    register(IPC_CHANNELS_LEGACY_DESKTOP.getDailyLeaderboard, getDailyLeaderboard);

    const showGamepadKeyboard = async (_event: IpcMainInvokeEvent, request: unknown): Promise<boolean> => {
        const normalized = normalizeGamepadKeyboardRequest(request);
        if (!normalized) {
            return false;
        }
        try {
            return await steamAdapter.showGamepadKeyboard(normalized);
        } catch (error) {
            console.warn('[ipc] gamepad keyboard failed', error);
            return false;
        }
    };
    register(IPC_CHANNELS.steamShowGamepadKeyboard, showGamepadKeyboard);
    register(IPC_CHANNELS_LEGACY_DESKTOP.showGamepadKeyboard, showGamepadKeyboard);

    /*
     * Export, import and backup are all "copy the file yourself" in this build, which only works
     * if the player can find the file. Reveal rather than open: opening a save in whatever handles
     * .json is an invitation to edit it by hand.
     */
    const revealSaveFile = (): boolean => {
        try {
            const path = persistence.saveFilePath();
            if (!path) {
                return false;
            }
            shell.showItemInFolder(path);
            return true;
        } catch (error) {
            console.warn('[ipc] reveal-save-file failed', error);
            return false;
        }
    };
    register(IPC_CHANNELS.saveRevealFile, revealSaveFile);
    register(IPC_CHANNELS_LEGACY_DESKTOP.revealSaveFile, revealSaveFile);

    const quitApp = (): void => {
        try {
            app.quit();
        } catch (error) {
            console.error('[ipc] quit-app failed', error);
            throw error;
        }
    };
    register(IPC_CHANNELS.windowQuitApp, quitApp);
    register(IPC_CHANNELS_LEGACY_DESKTOP.quitApp, quitApp);

    /*
     * The results screen's "Save image": the renderer hands over the card, the player picks where
     * it goes. Like the other side channels it never rejects - a card that did not save is a line
     * on a button, not a broken results screen.
     */
    const saveRunImage = async (_event: IpcMainInvokeEvent, fileName: unknown, png: unknown): Promise<RunImageSaveResult> => {
        const request = normalizeRunImageRequest(fileName, png);
        if (!request) {
            console.warn('[ipc] save-run-image refused a payload that is not a run card');
            return 'failed';
        }
        try {
            let defaultPath = request.fileName;
            try {
                defaultPath = join(app.getPath('pictures'), request.fileName);
            } catch {
                // No pictures folder on this system: the dialog opens wherever it last was.
            }
            const options = { defaultPath, filters: [{ name: 'PNG image', extensions: ['png'] }] };
            const window = getMainWindow();
            const result = window && !window.isDestroyed() ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
            if (result.canceled || !result.filePath) {
                return 'cancelled';
            }
            await writeFile(result.filePath, request.png);
            return 'saved';
        } catch (error) {
            console.warn('[ipc] save-run-image failed', error);
            return 'failed';
        }
    };
    register(IPC_CHANNELS.shareSaveRunImage, saveRunImage);
    register(IPC_CHANNELS_LEGACY_DESKTOP.saveRunImage, saveRunImage);
};
