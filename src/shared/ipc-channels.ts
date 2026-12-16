import type { DesktopApi } from './contracts';

/**
 * Canonical Electron `ipcMain.handle` / `ipcRenderer.invoke` channel names.
 * Namespaced by domain to avoid collisions; legacy `desktop:*` strings stay registered as aliases.
 */
export const IPC_CHANNELS = {
    saveSaveSettings: 'save:save-settings',
    saveGetSaveData: 'save:get-save-data',
    saveSaveGame: 'save:save-game',
    saveCheckFile: 'save:check-file',
    saveRecoverUnreadable: 'save:recover-unreadable',
    diagnosticsReportRendererError: 'diagnostics:report-renderer-error',
    diagnosticsGetCrashSummary: 'diagnostics:get-crash-summary',
    saveRevealFile: 'save:reveal-file',
    steamIsConnected: 'steam:is-connected',
    steamUnlockAchievement: 'steam:unlock-achievement',
    steamSetRichPresence: 'steam:set-rich-presence',
    steamRecordRunStats: 'steam:record-run-stats',
    steamUploadLeaderboardRun: 'steam:upload-leaderboard-run',
    steamGetLeaderboard: 'steam:get-leaderboard',
    steamUploadDailyRun: 'steam:upload-daily-run',
    steamGetDailyLeaderboard: 'steam:get-daily-leaderboard',
    steamShowGamepadKeyboard: 'steam:show-gamepad-keyboard',
    windowQuitApp: 'window:quit-app',
    shareSaveRunImage: 'share:save-run-image'
} as const;

/** Maps each {@link DesktopApi} method to its canonical invoke channel (same as main `ipcMain.handle`). */
export const DESKTOP_IPC_CHANNELS: { [K in keyof DesktopApi]: string } = {
    saveSettings: IPC_CHANNELS.saveSaveSettings,
    getSaveData: IPC_CHANNELS.saveGetSaveData,
    saveGame: IPC_CHANNELS.saveSaveGame,
    checkSaveFile: IPC_CHANNELS.saveCheckFile,
    recoverUnreadableSave: IPC_CHANNELS.saveRecoverUnreadable,
    reportRendererError: IPC_CHANNELS.diagnosticsReportRendererError,
    getCrashReportSummary: IPC_CHANNELS.diagnosticsGetCrashSummary,
    revealSaveFile: IPC_CHANNELS.saveRevealFile,
    unlockAchievement: IPC_CHANNELS.steamUnlockAchievement,
    setRichPresence: IPC_CHANNELS.steamSetRichPresence,
    recordRunStats: IPC_CHANNELS.steamRecordRunStats,
    uploadLeaderboardRun: IPC_CHANNELS.steamUploadLeaderboardRun,
    getLeaderboard: IPC_CHANNELS.steamGetLeaderboard,
    uploadDailyRun: IPC_CHANNELS.steamUploadDailyRun,
    getDailyLeaderboard: IPC_CHANNELS.steamGetDailyLeaderboard,
    showGamepadKeyboard: IPC_CHANNELS.steamShowGamepadKeyboard,
    isSteamConnected: IPC_CHANNELS.steamIsConnected,
    quitApp: IPC_CHANNELS.windowQuitApp,
    saveRunImage: IPC_CHANNELS.shareSaveRunImage
};

/** @deprecated Prefer {@link IPC_CHANNELS}; kept for main-process alias registration. */
export const IPC_CHANNELS_LEGACY_DESKTOP: { [K in keyof DesktopApi]: string } = {
    saveSettings: 'desktop:save-settings',
    getSaveData: 'desktop:get-save-data',
    saveGame: 'desktop:save-game',
    checkSaveFile: 'desktop:check-save-file',
    recoverUnreadableSave: 'desktop:recover-unreadable-save',
    reportRendererError: 'desktop:report-renderer-error',
    getCrashReportSummary: 'desktop:get-crash-summary',
    revealSaveFile: 'desktop:reveal-save-file',
    isSteamConnected: 'desktop:is-steam-connected',
    unlockAchievement: 'desktop:unlock-achievement',
    setRichPresence: 'desktop:set-rich-presence',
    recordRunStats: 'desktop:record-run-stats',
    uploadLeaderboardRun: 'desktop:upload-leaderboard-run',
    getLeaderboard: 'desktop:get-leaderboard',
    uploadDailyRun: 'desktop:upload-daily-run',
    getDailyLeaderboard: 'desktop:get-daily-leaderboard',
    showGamepadKeyboard: 'desktop:show-gamepad-keyboard',
    quitApp: 'desktop:quit-app',
    saveRunImage: 'desktop:save-run-image'
};
