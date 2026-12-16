import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi } from '../shared/contracts';
import { AUTOMATION_GLOBAL, automationRequested } from '../shared/automation-seam';
import { DESKTOP_IPC_CHANNELS } from '../shared/ipc-channels';

const desktopApi: DesktopApi = {
    saveSettings: (settings) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.saveSettings, settings),
    getSaveData: () => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.getSaveData),
    saveGame: (data, revision) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.saveGame, data, revision),
    checkSaveFile: () => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.checkSaveFile),
    recoverUnreadableSave: () => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.recoverUnreadableSave),
    reportRendererError: (report, kind) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.reportRendererError, report, kind),
    getCrashReportSummary: () => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.getCrashReportSummary),
    revealSaveFile: () => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.revealSaveFile),
    unlockAchievement: (achievementId) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.unlockAchievement, achievementId),
    setRichPresence: (state) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.setRichPresence, state),
    recordRunStats: (stats) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.recordRunStats, stats),
    uploadLeaderboardRun: (run) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.uploadLeaderboardRun, run),
    getLeaderboard: (boardId) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.getLeaderboard, boardId),
    uploadDailyRun: (run) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.uploadDailyRun, run),
    getDailyLeaderboard: (dateKey, rulesVersion) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.getDailyLeaderboard, dateKey, rulesVersion),
    showGamepadKeyboard: (request) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.showGamepadKeyboard, request),
    isSteamConnected: () => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.isSteamConnected),
    quitApp: () => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.quitApp),
    saveRunImage: (fileName, png) => ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.saveRunImage, fileName, png)
};

contextBridge.exposeInMainWorld('desktop', desktopApi);

// The packaged smoke test only (SR-D2, `shared/automation-seam.ts`): opens the board's grid hooks.
if (automationRequested(process.env)) {
    contextBridge.exposeInMainWorld(AUTOMATION_GLOBAL, true);
}
