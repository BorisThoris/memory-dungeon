import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const steamworksMocks = vi.hoisted(() => ({
    activate: vi.fn(() => true),
    electronEnableSteamOverlay: vi.fn(),
    init: vi.fn(() => ({ achievement: { activate: steamworksMocks.activate } }))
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
