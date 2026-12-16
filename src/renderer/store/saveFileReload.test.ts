import { describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData, normalizeSaveData } from '../../shared/save-data';

/*
 * SR-B3: the store adopts a save main reports changed on disk (Steam Cloud, a second device) and
 * names the new revision on its next write, so main can tell a stale snapshot from a fresh one.
 */
const outside = normalizeSaveData({
    ...createDefaultSaveData(),
    bestScore: 4321,
    playerStats: { ...createDefaultSaveData().playerStats!, runsFinished: 9 }
});

const desktopMocks = vi.hoisted(() => ({
    checkSaveFile: vi.fn(),
    saveGame: vi.fn(async (data: unknown) => data)
}));

vi.mock('../desktop-client', () => ({
    desktopClient: {
        checkSaveFile: desktopMocks.checkSaveFile,
        getSaveData: vi.fn(async () => createDefaultSaveData()),
        isSteamConnected: vi.fn(async () => false),
        saveGame: desktopMocks.saveGame,
        saveSettings: vi.fn(async (settings: unknown) => settings)
    }
}));

import { persistSaveData } from './persistBridge';
import { SAVE_RELOADED_NOTICE } from './saveFileWatch';
import { useAppStore } from './useAppStore';

describe('a save replaced on disk under the running game (SR-B3)', () => {
    it('is loaded into the store with one quiet line, and the next write names its revision', async () => {
        useAppStore.setState({ hydrated: true, saveWritesBlockedByReadFailure: false, saveData: createDefaultSaveData() });
        desktopMocks.checkSaveFile.mockResolvedValue({ status: 'reloaded', saveData: outside, revision: 3 });

        // Every write is followed by a check.
        await persistSaveData(useAppStore.getState().saveData);
        expect(desktopMocks.saveGame).toHaveBeenNthCalledWith(1, expect.anything(), 0);

        await vi.waitFor(() => expect(useAppStore.getState().saveData.bestScore).toBe(4321));
        expect(useAppStore.getState().saveData.playerStats?.runsFinished).toBe(9);
        expect(useAppStore.getState().settings).toEqual(useAppStore.getState().saveData.settings);
        expect(useAppStore.getState().persistenceWriteNotice).toBe(SAVE_RELOADED_NOTICE);

        desktopMocks.checkSaveFile.mockResolvedValue({ status: 'unchanged' });
        await persistSaveData(useAppStore.getState().saveData);
        expect(desktopMocks.saveGame).toHaveBeenLastCalledWith(expect.anything(), 3);
    });

    it('is not checked before hydration or while writes are paused by an unreadable save', async () => {
        desktopMocks.checkSaveFile.mockClear();
        useAppStore.setState({ hydrated: true, saveWritesBlockedByReadFailure: true });
        await persistSaveData(createDefaultSaveData());
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(desktopMocks.checkSaveFile).not.toHaveBeenCalled();
    });
});
