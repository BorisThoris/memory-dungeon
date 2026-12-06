import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const steamworksMocks = vi.hoisted(() => ({
    activate: vi.fn(() => true),
    electronEnableSteamOverlay: vi.fn(),
    init: vi.fn((): unknown => ({ achievement: { activate: steamworksMocks.activate } }))
}));

vi.mock('steamworks.js', () => ({
    electronEnableSteamOverlay: steamworksMocks.electronEnableSteamOverlay,
    init: steamworksMocks.init
}));

import { createSteamAdapter, prepareSteamBeforeReady } from './steam';

describe('createSteamAdapter configuration', () => {
    const originalAppId = process.env.STEAM_APP_ID;

    beforeEach(() => {
        steamworksMocks.activate.mockReset();
        steamworksMocks.activate.mockReturnValue(true);
        steamworksMocks.electronEnableSteamOverlay.mockClear();
        steamworksMocks.init.mockClear();
        delete process.env.STEAM_APP_ID;
    });

    afterEach(() => {
        if (originalAppId === undefined) {
            delete process.env.STEAM_APP_ID;
        } else {
            process.env.STEAM_APP_ID = originalAppId;
        }
    });

    it('uses Steam default discovery only when the app id is absent', () => {
        expect(createSteamAdapter().isConnected()).toBe(true);
        expect(steamworksMocks.init).toHaveBeenCalledWith();
    });

    it('passes a validated explicit app id to native initialization', () => {
        process.env.STEAM_APP_ID = ' 480 ';

        expect(createSteamAdapter().isConnected()).toBe(true);
        expect(steamworksMocks.init).toHaveBeenCalledWith(480);
    });

    it('stays disconnected without invoking native initialization for invalid explicit configuration', () => {
        process.env.STEAM_APP_ID = '480garbage';

        expect(createSteamAdapter().isConnected()).toBe(false);
        expect(steamworksMocks.init).not.toHaveBeenCalled();
    });

    it('returns a stable rejection code when Steam declines activation', () => {
        steamworksMocks.activate.mockReturnValue(false);
        const reportWarning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

        expect(createSteamAdapter().unlockAchievement('ACH_FIRST_CLEAR')).toEqual({
            ok: false,
            reason: 'steam_rejected',
            detail: 'activate_returned_false'
        });
        reportWarning.mockRestore();
    });

    it('keeps native exception details in main-process logs only', () => {
        const nativeError = new Error('/private/user/path Steam token failure');
        steamworksMocks.activate.mockImplementation(() => {
            throw nativeError;
        });
        const reportWarning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

        const result = createSteamAdapter().unlockAchievement('ACH_FIRST_CLEAR');

        expect(result).toEqual({ ok: false, reason: 'steam_rejected', detail: 'activation_error' });
        expect(JSON.stringify(result)).not.toContain(nativeError.message);
        expect(reportWarning).toHaveBeenCalledWith(
            '[steam] achievement unlock failed',
            'ACH_FIRST_CLEAR',
            nativeError
        );
        reportWarning.mockRestore();
    });
});

describe('createSteamAdapter and the overlay (SR-A2)', () => {
    it('leaves the overlay switches to the pre-ready step, so they are not appended after ready', () => {
        steamworksMocks.electronEnableSteamOverlay.mockClear();
        createSteamAdapter({ appId: 1234567 });
        expect(steamworksMocks.electronEnableSteamOverlay).not.toHaveBeenCalled();
    });

    it('initialises with the baked app id when one is given', () => {
        steamworksMocks.init.mockClear();
        createSteamAdapter({ appId: 1234567 });
        expect(steamworksMocks.init).toHaveBeenCalledWith(1234567);
    });
});

describe('prepareSteamBeforeReady (SR-A2, SR-A3)', () => {
    const fakeSteam = (restart: boolean | Error) => {
        const calls: string[] = [];
        return {
            calls,
            steam: {
                restartAppIfNecessary: (appId: number) => {
                    calls.push(`restart:${appId}`);
                    if (restart instanceof Error) throw restart;
                    return restart;
                },
                electronEnableSteamOverlay: () => {
                    calls.push('overlay');
                }
            }
        };
    };

    it('does nothing in a build without a baked app id', () => {
        const { calls, steam } = fakeSteam(true);
        expect(prepareSteamBeforeReady({ appId: undefined, isPackaged: true, steam })).toBe('not_steam_build');
        expect(calls).toEqual([]);
    });

    it('does nothing in an unpackaged dev run, even with an app id', () => {
        const { calls, steam } = fakeSteam(true);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: false, steam })).toBe('not_steam_build');
        expect(calls).toEqual([]);
    });

    it('asks Steam to relaunch first and stops there when it will', () => {
        const { calls, steam } = fakeSteam(true);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: true, steam })).toBe('relaunching_through_steam');
        expect(calls).toEqual(['restart:1234567']);
    });

    it('appends the overlay switches after the restart check when the game stays', () => {
        const { calls, steam } = fakeSteam(false);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: true, steam })).toBe('ready');
        expect(calls).toEqual(['restart:1234567', 'overlay']);
    });

    it('starts the game anyway when the Steam API cannot answer', () => {
        const { calls, steam } = fakeSteam(new Error('steam_api64.dll missing'));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: true, steam })).toBe('ready');
        expect(calls).toEqual(['restart:1234567', 'overlay']);
        warn.mockRestore();
    });
});

/** A connected client with the stats and utils namespaces the run-end and Deck paths use. */
const fullClient = ({
    onDeck = false,
    statValues = {} as Record<string, number | null>,
    keyboard = (): Promise<boolean> => Promise.resolve(true)
} = {}) => {
    const values = { ...statValues };
    const client = {
        achievement: { activate: vi.fn(() => true) },
        stats: {
            getInt: vi.fn((name: string) => (name in values ? values[name] ?? null : null)),
            setInt: vi.fn((name: string, value: number) => {
                values[name] = value;
                return true;
            }),
            store: vi.fn(() => true)
        },
        utils: {
            isSteamRunningOnSteamDeck: vi.fn(() => onDeck),
            showFloatingGamepadTextInput: vi.fn(keyboard)
        }
    };
    steamworksMocks.init.mockImplementationOnce(() => client);
    return client;
};

describe('Steam stats (SR-B4)', () => {
    it('raises each defined stat to the profile total and stores once', () => {
        const client = fullClient({ statValues: { STAT_RUNS_FINISHED: 3, STAT_DEEPEST_FLOOR: 12, STAT_WARDEN_CLEARS: 0 } });
        createSteamAdapter({ appId: 480 }).recordRunStats({ runsFinished: 4, deepestFloor: 9, wardenClears: 1 });

        expect(client.stats.setInt.mock.calls).toEqual([
            ['STAT_RUNS_FINISHED', 4],
            ['STAT_WARDEN_CLEARS', 1]
        ]);
        // Never lowered: a fresh profile on a second machine cannot shrink a stat Steam shows.
        expect(client.stats.setInt).not.toHaveBeenCalledWith('STAT_DEEPEST_FLOOR', 9);
        expect(client.stats.store).toHaveBeenCalledTimes(1);
    });

    it('skips stats the Partner site has not defined, and stores nothing when nothing changed', () => {
        const client = fullClient();
        createSteamAdapter({ appId: 480 }).recordRunStats({ runsFinished: 4, deepestFloor: 9, wardenClears: 1 });

        expect(client.stats.setInt).not.toHaveBeenCalled();
        expect(client.stats.store).not.toHaveBeenCalled();
    });

    it('sends nothing from the demo flavour', () => {
        const client = fullClient({ statValues: { STAT_RUNS_FINISHED: 0 } });
        createSteamAdapter({ appId: 480, achievementsEnabled: false }).recordRunStats({
            runsFinished: 4,
            deepestFloor: 9,
            wardenClears: 1
        });
        expect(client.stats.getInt).not.toHaveBeenCalled();
    });

    it('never throws when Steam does', () => {
        const client = fullClient();
        client.stats.getInt.mockImplementation(() => {
            throw new Error('stats not ready');
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(() =>
            createSteamAdapter({ appId: 480 }).recordRunStats({ runsFinished: 1, deepestFloor: 1, wardenClears: 0 })
        ).not.toThrow();
        warn.mockRestore();
    });

    it('is a no-op without Steam', () => {
        process.env.STEAM_APP_ID = 'garbage';
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const adapter = createSteamAdapter();
        expect(() => adapter.recordRunStats({ runsFinished: 1, deepestFloor: 1, wardenClears: 0 })).not.toThrow();
        expect(adapter.isRunningOnSteamDeck()).toBe(false);
        delete process.env.STEAM_APP_ID;
        warn.mockRestore();
    });
});

describe('the Steam Deck and its keyboard (SR-C1, SR-C3)', () => {
    const rect = { x: 100, y: 200, width: 600, height: 48 };

    it('reports a Deck, and treats a failing check as a desktop', () => {
        fullClient({ onDeck: true });
        expect(createSteamAdapter({ appId: 480 }).isRunningOnSteamDeck()).toBe(true);

        const failing = fullClient();
        failing.utils.isSteamRunningOnSteamDeck.mockImplementation(() => {
            throw new Error('utils not ready');
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(createSteamAdapter({ appId: 480 }).isRunningOnSteamDeck()).toBe(false);
        warn.mockRestore();
    });

    it('opens the single-line floating keyboard over the field on a Deck', async () => {
        const client = fullClient({ onDeck: true });
        await expect(createSteamAdapter({ appId: 480 }).showGamepadKeyboard({ ...rect, padConnected: false })).resolves.toBe(true);
        expect(client.utils.showFloatingGamepadTextInput).toHaveBeenCalledWith(0, 100, 200, 600, 48);
    });

    it('opens it off a Deck only with a pad plugged in', async () => {
        const client = fullClient();
        const adapter = createSteamAdapter({ appId: 480 });
        await expect(adapter.showGamepadKeyboard({ ...rect, padConnected: false })).resolves.toBe(false);
        expect(client.utils.showFloatingGamepadTextInput).not.toHaveBeenCalled();
        await expect(adapter.showGamepadKeyboard({ ...rect, padConnected: true })).resolves.toBe(true);
    });

    it('resolves false instead of rejecting when Steam cannot show it', async () => {
        fullClient({ onDeck: true, keyboard: () => Promise.reject(new Error('overlay disabled')) });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(createSteamAdapter({ appId: 480 }).showGamepadKeyboard({ ...rect, padConnected: true })).resolves.toBe(false);
        warn.mockRestore();
    });
});
