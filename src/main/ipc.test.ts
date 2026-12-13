import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import type { RendererErrorKind } from '../shared/contracts';
import { createDefaultSaveData } from '../shared/save-data';
import {
    DESKTOP_IPC_CHANNELS,
    IPC_CHANNELS,
    IPC_CHANNELS_LEGACY_DESKTOP
} from '../shared/ipc-channels';

const electronMocks = vi.hoisted(() => ({
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
        electronMocks.handlers.set(channel, handler);
    }),
    handlers: new Map<string, (...args: unknown[]) => unknown>(),
    quit: vi.fn(),
    showItemInFolder: vi.fn(),
    showSaveDialog: vi.fn(async (..._args: unknown[]): Promise<{ canceled: boolean; filePath?: string }> => ({ canceled: true })),
    writeFile: vi.fn(async (_path: string, _bytes: Uint8Array): Promise<void> => undefined)
}));

vi.mock('electron', () => ({
    app: { quit: electronMocks.quit, getPath: () => '/home/player/Pictures' },
    dialog: { showSaveDialog: electronMocks.showSaveDialog },
    ipcMain: {
        handle: electronMocks.handle
    },
    shell: { showItemInFolder: electronMocks.showItemInFolder }
}));
vi.mock('node:fs/promises', () => ({ default: { writeFile: electronMocks.writeFile }, writeFile: electronMocks.writeFile }));

import { normalizeGamepadKeyboardRequest, normalizeRunImageRequest, registerIpcHandlers } from './ipc';

/** The first bytes of a PNG: signature, then an IHDR of the given size, then padding. */
const pngOfSize = (width: number, height: number): Uint8Array => {
    const bytes = new Uint8Array(64);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(bytes.buffer).setUint32(16, width);
    new DataView(bytes.buffer).setUint32(20, height);
    return bytes;
};
import type { PersistenceService } from './persistence';
import type { SteamAdapter } from './steam';

/** A Steam adapter for a machine without Steam, with any method replaced. */
const fakeSteam = (overrides: Partial<SteamAdapter> = {}): SteamAdapter => ({
    isConnected: () => false,
    isRunningOnSteamDeck: () => false,
    getLeaderboard: () => Promise.resolve(null),
    recordRunStats: () => {},
    uploadDailyRun: () => Promise.resolve(null),
    getDailyLeaderboard: () => Promise.resolve(null),
    uploadLeaderboardRun: () => Promise.resolve(false),
    setRichPresence: () => {},
    showGamepadKeyboard: () => Promise.resolve(false),
    unlockAchievement: () => ({ ok: false, reason: 'not_connected' }),
    ...overrides
});

/** A crash reporter stand-in: records, and knows where earlier sessions left their logs. */
const createSink = (record: (kind: RendererErrorKind, error: unknown, detail?: string | null) => void) => ({
    directory: '/saves/crash-logs',
    priorCrashes: { count: 2, latestFileName: 'crash-2026-09-03T20-45-12-884Z.log' },
    record
});

describe('registerIpcHandlers', () => {
    beforeEach(() => {
        electronMocks.handlers.clear();
        electronMocks.handle.mockClear();
        electronMocks.quit.mockClear();
        electronMocks.showItemInFolder.mockClear();
        electronMocks.showSaveDialog.mockClear();
        electronMocks.writeFile.mockClear();
    });

    it('saves a run card where the player picks in the dialog, and writes nothing on cancel', async () => {
        const window = { isDestroyed: () => false };
        registerIpcHandlers(() => window as unknown as BrowserWindow, {} as PersistenceService, fakeSteam());
        const handler = electronMocks.handlers.get(IPC_CHANNELS.shareSaveRunImage);
        expect(handler, 'the save-image channel is registered').toBeDefined();
        const png = pngOfSize(1200, 630);

        electronMocks.showSaveDialog.mockResolvedValueOnce({ canceled: true });
        await expect(handler?.({}, 'memory-dungeon-floor-9-42.png', png)).resolves.toBe('cancelled');
        expect(electronMocks.writeFile).not.toHaveBeenCalled();

        electronMocks.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: '/home/player/Desktop/run.png' });
        await expect(handler?.({}, 'memory-dungeon-floor-9-42.png', png)).resolves.toBe('saved');
        expect(electronMocks.showSaveDialog).toHaveBeenLastCalledWith(
            window,
            expect.objectContaining({ defaultPath: expect.stringMatching(/Pictures[\\/]memory-dungeon-floor-9-42\.png$/u) })
        );
        expect(electronMocks.writeFile).toHaveBeenCalledWith('/home/player/Desktop/run.png', png);
    });

    it('refuses anything that is not a run card without opening a dialog, and never rejects', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        registerIpcHandlers(() => null, {} as PersistenceService, fakeSteam());
        const handler = electronMocks.handlers.get(IPC_CHANNELS.shareSaveRunImage);

        await expect(handler?.({}, 'x.png', pngOfSize(1920, 1080))).resolves.toBe('failed');
        await expect(handler?.({}, 'x.png', 'not bytes')).resolves.toBe('failed');
        expect(electronMocks.showSaveDialog).not.toHaveBeenCalled();

        electronMocks.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: '/read-only/run.png' });
        electronMocks.writeFile.mockRejectedValueOnce(new Error('EACCES'));
        await expect(handler?.({}, 'x.png', pngOfSize(1200, 630))).resolves.toBe('failed');
        warn.mockRestore();
    });

    it('reveals the save file where it actually is, rather than opening it', () => {
        const persistence = {
            saveFilePath: vi.fn(() => '/saves/memory-dungeon/save.json')
        } as unknown as PersistenceService;

        registerIpcHandlers(
            () => null,
            persistence,
            {} as unknown as SteamAdapter,
            createSink(vi.fn())
        );

        const handler = electronMocks.handlers.get(IPC_CHANNELS.saveRevealFile);
        expect(handler, 'the reveal channel is registered').toBeDefined();
        expect(handler?.()).toBe(true);
        expect(electronMocks.showItemInFolder).toHaveBeenCalledWith('/saves/memory-dungeon/save.json');
    });

    it('says it could not reveal the save rather than taking the call down with it', () => {
        const persistence = {
            saveFilePath: vi.fn(() => {
                throw new Error('no store yet');
            })
        } as unknown as PersistenceService;
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

        registerIpcHandlers(
            () => null,
            persistence,
            {} as unknown as SteamAdapter,
            createSink(vi.fn())
        );

        expect(electronMocks.handlers.get(IPC_CHANNELS.saveRevealFile)?.()).toBe(false);
        expect(electronMocks.showItemInFolder).not.toHaveBeenCalled();
        warn.mockRestore();
    });

    it('registers the reveal channel under its legacy alias too, like every other bridge method', () => {
        registerIpcHandlers(
            () => null,
            { saveFilePath: vi.fn(() => '/saves/save.json') } as unknown as PersistenceService,
            {} as unknown as SteamAdapter,
            createSink(vi.fn())
        );

        expect(electronMocks.handlers.has(IPC_CHANNELS_LEGACY_DESKTOP.revealSaveFile)).toBe(true);
    });

    it('does not report a successful settings commit as failed when fullscreen application throws', () => {
        const saveData = createDefaultSaveData();
        saveData.settings.displayMode = 'fullscreen';
        const persistence = {
            saveSettings: vi.fn(() => saveData)
        } as unknown as PersistenceService;
        const window = {
            isDestroyed: () => false,
            setFullScreen: vi.fn(() => {
                throw new Error('window manager rejected fullscreen');
            })
        };
        const reportError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        registerIpcHandlers(
            () => window as unknown as BrowserWindow,
            persistence,
            fakeSteam()
        );
        const handler = electronMocks.handlers.get(IPC_CHANNELS.saveSaveSettings);

        expect(handler?.({}, saveData.settings)).toEqual(saveData.settings);
        expect(persistence.saveSettings).toHaveBeenCalledWith(saveData.settings);
        expect(window.setFullScreen).toHaveBeenCalledWith(true);
        expect(reportError).toHaveBeenCalledWith(
            '[ipc] saved display mode could not be applied',
            'fullscreen',
            expect.any(Error)
        );
        reportError.mockRestore();
    });

    it('attempts Steam activation even when the achievement is already persisted locally', () => {
        const persistence = {
            unlockAchievement: vi.fn(() => createDefaultSaveData())
        } as unknown as PersistenceService;
        const unlockAchievement = vi.fn(() => ({ ok: true }) as const);

        registerIpcHandlers(
            () => null,
            persistence,
            fakeSteam({ isConnected: () => true, unlockAchievement })
        );
        const handler = electronMocks.handlers.get(IPC_CHANNELS.steamUnlockAchievement);

        expect(handler?.({}, 'ACH_FIRST_CLEAR')).toEqual({ ok: true });
        expect(persistence.unlockAchievement).toHaveBeenCalledWith('ACH_FIRST_CLEAR');
        expect(unlockAchievement).toHaveBeenCalledWith('ACH_FIRST_CLEAR');
    });

    it('writes a caught render error to the crash log', () => {
        const record = vi.fn();
        registerIpcHandlers(
            () => null,
            {} as PersistenceService,
            fakeSteam(),
            createSink(record)
        );
        const handler = electronMocks.handlers.get(IPC_CHANNELS.diagnosticsReportRendererError);

        handler?.({}, { componentStack: '\n    at ShopScreen', message: 'boom', stack: 'Error: boom' });

        // The process survives a render error, so renderer_gone never fires; this is the only
        // record such a failure leaves.
        expect(record).toHaveBeenCalledWith('renderer_error', expect.any(Error), '\n    at ShopScreen');
        expect((record.mock.calls[0]?.[1] as Error).message).toBe('boom');
    });

    it('records the failure kind the renderer names, and distrusts anything else', () => {
        const record = vi.fn();
        registerIpcHandlers(
            () => null,
            {} as PersistenceService,
            fakeSteam(),
            createSink(record)
        );
        const handler = electronMocks.handlers.get(IPC_CHANNELS.diagnosticsReportRendererError);

        handler?.({}, { message: 'rejected' }, 'renderer_unhandled_rejection');
        handler?.({}, { message: 'window' }, 'renderer_window_error');
        handler?.({}, { message: 'nonsense kind' }, 'renderer_pretend_kind');

        expect(record.mock.calls.map(([kind]) => kind)).toEqual([
            'renderer_unhandled_rejection',
            'renderer_window_error',
            'renderer_error'
        ]);
    });

    it('does not let a malformed report take out the handler', () => {
        const record = vi.fn();
        registerIpcHandlers(
            () => null,
            {} as PersistenceService,
            fakeSteam(),
            createSink(record)
        );
        const handler = electronMocks.handlers.get(IPC_CHANNELS.diagnosticsReportRendererError);

        // Whatever state produced the crash also produced this payload.
        expect(() => handler?.({}, 'not a report')).not.toThrow();
        expect(record).toHaveBeenCalledTimes(1);
    });

    it('registers every canonical and legacy desktop channel exactly once', () => {
        registerIpcHandlers(
            () => null,
            {} as PersistenceService,
            fakeSteam()
        );
        const expectedChannels = [
            ...Object.values(DESKTOP_IPC_CHANNELS),
            ...Object.values(IPC_CHANNELS_LEGACY_DESKTOP)
        ];

        expect(new Set(expectedChannels).size).toBe(expectedChannels.length);
        expect([...electronMocks.handlers.keys()].sort()).toEqual([...expectedChannels].sort());
        expect(electronMocks.handle).toHaveBeenCalledTimes(expectedChannels.length);
        expect([...electronMocks.handlers.values()].every((handler) => typeof handler === 'function')).toBe(true);
    });

    it('keeps a Steam Deck fullscreen when a windowed setting is saved (SR-C1)', () => {
        const saveData = createDefaultSaveData();
        const persistence = { saveSettings: vi.fn(() => saveData) } as unknown as PersistenceService;
        const window = { isDestroyed: () => false, setFullScreen: vi.fn() };
        expect(saveData.settings.displayMode).toBe('windowed');

        registerIpcHandlers(
            () => window as unknown as BrowserWindow,
            persistence,
            fakeSteam({ isConnected: () => true, isRunningOnSteamDeck: () => true })
        );
        electronMocks.handlers.get(IPC_CHANNELS.saveSaveSettings)?.({}, saveData.settings);

        expect(window.setFullScreen).toHaveBeenCalledWith(true);
    });

    it('hands Steam only clean run totals, and swallows a stats failure', () => {
        const recordRunStats = vi.fn(() => {
            throw new Error('steam went away');
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        registerIpcHandlers(() => null, {} as PersistenceService, fakeSteam({ recordRunStats }));
        const handler = electronMocks.handlers.get(IPC_CHANNELS.steamRecordRunStats);

        expect(() => handler?.({}, { runsFinished: 4.7, deepestFloor: -3, wardenClears: 'many' })).not.toThrow();
        expect(recordRunStats).toHaveBeenCalledWith({ runsFinished: 4, deepestFloor: 0, wardenClears: 0 });
        warn.mockRestore();
    });

    it('hands the leaderboards only a normalized run, and never rejects (SR-B5)', async () => {
        const uploadLeaderboardRun = vi.fn(() => Promise.reject(new Error('steam went away')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        registerIpcHandlers(() => null, {} as PersistenceService, fakeSteam({ uploadLeaderboardRun }));
        const handler = electronMocks.handlers.get(IPC_CHANNELS.steamUploadLeaderboardRun);

        await expect(handler?.({}, 'not a run')).resolves.toBeUndefined();
        expect(uploadLeaderboardRun).not.toHaveBeenCalled();
        await expect(handler?.({}, { runKey: '7:1', score: 1200.9, floor: 9 })).resolves.toBeUndefined();
        // Missing flags read as disqualifying: main never trusts the renderer to have said "clean".
        expect(uploadLeaderboardRun).toHaveBeenCalledWith({
            runKey: '7:1',
            score: 1200,
            floor: 9,
            testPace: true,
            sharedTable: true,
            practiceMode: true,
            assisted: true,
            debugUsed: true,
            achievementsEnabled: false
        });
        warn.mockRestore();
    });

    it('serves only known boards, and null when Steam cannot answer (SR-B5)', async () => {
        const getLeaderboard = vi.fn(() => Promise.reject(new Error('steam went away')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        registerIpcHandlers(() => null, {} as PersistenceService, fakeSteam({ getLeaderboard }));
        const handler = electronMocks.handlers.get(IPC_CHANNELS.steamGetLeaderboard);

        await expect(handler?.({}, 'LB_SOMETHING_ELSE')).resolves.toBeNull();
        expect(getLeaderboard).not.toHaveBeenCalled();
        await expect(handler?.({}, 'bestScore')).resolves.toBeNull();
        expect(getLeaderboard).toHaveBeenCalledWith('bestScore');
        warn.mockRestore();
    });

    it('hands the day\'s board only a real day and rules version, and never rejects (daily seed)', async () => {
        const uploadDailyRun = vi.fn(() => Promise.reject(new Error('steam went away')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        registerIpcHandlers(() => null, {} as PersistenceService, fakeSteam({ uploadDailyRun }));
        const handler = electronMocks.handlers.get(IPC_CHANNELS.steamUploadDailyRun);
        const run = { runKey: '7:1', score: 900, floor: 4, dateKey: '20261211', rulesVersion: 123 };

        await expect(handler?.({}, { ...run, dateKey: '20261341' })).resolves.toBeNull();
        await expect(handler?.({}, { ...run, dateKey: '2026-12-11' })).resolves.toBeNull();
        await expect(handler?.({}, { ...run, rulesVersion: 0 })).resolves.toBeNull();
        expect(uploadDailyRun).not.toHaveBeenCalled();
        await expect(handler?.({}, run)).resolves.toBeNull();
        expect(uploadDailyRun).toHaveBeenCalledWith(expect.objectContaining({ dateKey: '20261211', rulesVersion: 123, testPace: true }));
        expect(electronMocks.handlers.has('desktop:upload-daily-run')).toBe(true);
        warn.mockRestore();
    });

    it('reads the day\'s board only for a real day and rules version, and never rejects (daily board)', async () => {
        const getDailyLeaderboard = vi.fn(() => Promise.reject(new Error('steam went away')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        registerIpcHandlers(() => null, {} as PersistenceService, fakeSteam({ getDailyLeaderboard }));
        const handler = electronMocks.handlers.get(IPC_CHANNELS.steamGetDailyLeaderboard);

        await expect(handler?.({}, '20261341', 123)).resolves.toBeNull();
        await expect(handler?.({}, 'LB_BEST_SCORE', 123)).resolves.toBeNull();
        await expect(handler?.({}, '20261211', 0)).resolves.toBeNull();
        await expect(handler?.({}, '20261211', 1.5)).resolves.toBeNull();
        expect(getDailyLeaderboard).not.toHaveBeenCalled();
        await expect(handler?.({}, '20261211', 123)).resolves.toBeNull();
        expect(getDailyLeaderboard).toHaveBeenCalledWith('20261211', 123);
        expect(electronMocks.handlers.has('desktop:get-daily-leaderboard')).toBe(true);
        warn.mockRestore();
    });

    it('asks Steam for the keyboard only over a real rect, and never rejects (SR-C3)', async () => {
        const showGamepadKeyboard = vi.fn(() => Promise.reject(new Error('no overlay')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        registerIpcHandlers(() => null, {} as PersistenceService, fakeSteam({ showGamepadKeyboard }));
        const handler = electronMocks.handlers.get(IPC_CHANNELS.steamShowGamepadKeyboard);

        await expect(handler?.({}, { x: Number.NaN, y: 0, width: 10, height: 10 })).resolves.toBe(false);
        expect(showGamepadKeyboard).not.toHaveBeenCalled();
        await expect(handler?.({}, { x: 10.4, y: 20, width: 300, height: 40, padConnected: true })).resolves.toBe(false);
        expect(showGamepadKeyboard).toHaveBeenCalledWith({ x: 10, y: 20, width: 300, height: 40, padConnected: true });
        warn.mockRestore();
    });
});

describe('normalizeRunImageRequest', () => {
    it('takes only a 1200x630 PNG under the cap, and a plain suggested name', () => {
        expect(normalizeRunImageRequest('../../etc/passwd', pngOfSize(1200, 630))?.fileName).toBe('etc-passwd.png');
        expect(normalizeRunImageRequest(42, pngOfSize(1200, 630))?.fileName).toBe('memory-dungeon-run.png');
        expect(normalizeRunImageRequest('card.png', pngOfSize(1200, 630).buffer)?.png.byteLength).toBe(64);
        expect(normalizeRunImageRequest('card.png', pngOfSize(630, 1200))).toBeNull();
        const notPng = pngOfSize(1200, 630);
        notPng[1] = 0;
        expect(normalizeRunImageRequest('card.png', notPng)).toBeNull();
        expect(normalizeRunImageRequest('card.png', new Uint8Array(9 * 1024 * 1024))).toBeNull();
    });
});

describe('normalizeGamepadKeyboardRequest', () => {
    it('clamps to the window and reads anything but true as no pad', () => {
        expect(normalizeGamepadKeyboardRequest({ x: -5, y: 1e9, width: 1, height: 2, padConnected: 'yes' })).toEqual({
            x: 0,
            y: 32_767,
            width: 1,
            height: 2,
            padConnected: false
        });
        expect(normalizeGamepadKeyboardRequest(null)).toBeNull();
        expect(normalizeGamepadKeyboardRequest({ x: 1, y: 1, width: 1 })).toBeNull();
    });
});
