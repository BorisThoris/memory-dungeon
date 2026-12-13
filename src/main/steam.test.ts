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
            appendSwitch: (name: string) => {
                calls.push(`switch:${name}`);
            },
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
        const { calls, steam, appendSwitch } = fakeSteam(true);
        expect(prepareSteamBeforeReady({ appId: undefined, isPackaged: true, steam, appendSwitch })).toBe('not_steam_build');
        expect(calls).toEqual([]);
    });

    it('does nothing in an unpackaged dev run, even with an app id', () => {
        const { calls, steam, appendSwitch } = fakeSteam(true);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: false, steam, appendSwitch })).toBe('not_steam_build');
        expect(calls).toEqual([]);
    });

    it('asks Steam to relaunch first and stops there when it will', () => {
        const { calls, steam, appendSwitch } = fakeSteam(true);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: true, steam, appendSwitch })).toBe('relaunching_through_steam');
        expect(calls).toEqual(['restart:1234567']);
    });

    it('appends the overlay switches after the restart check when the game stays', () => {
        const { calls, steam, appendSwitch } = fakeSteam(false);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: true, steam, appendSwitch })).toBe('ready');
        expect(calls).toEqual(['restart:1234567', 'overlay', 'switch:disable-direct-composition']);
    });

    it('keeps the switch steamworks.js 0.4.0 appended and the fork dropped (overlay unchanged)', () => {
        const { calls, steam, appendSwitch } = fakeSteam(false);
        prepareSteamBeforeReady({ appId: 1234567, isPackaged: true, steam, appendSwitch });
        expect(calls).toContain('switch:disable-direct-composition');
        expect(calls.indexOf('overlay')).toBeLessThan(calls.indexOf('switch:disable-direct-composition'));
    });

    it('starts the game anyway when the Steam API cannot answer', () => {
        const { calls, steam, appendSwitch } = fakeSteam(new Error('steam_api64.dll missing'));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(prepareSteamBeforeReady({ appId: 1234567, isPackaged: true, steam, appendSwitch })).toBe('ready');
        expect(calls).toEqual(['restart:1234567', 'overlay', 'switch:disable-direct-composition']);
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

/** A connected client with the leaderboard namespaces of `@pipelab/steamworks.js` (SR-B5). */
const leaderboardClient = ({
    boards = ['LB_BEST_SCORE', 'LB_DEEPEST_FLOOR'],
    world = [] as { globalRank: number; score: number; steamId: bigint; details: number[] }[],
    friends = [] as { globalRank: number; score: number; steamId: bigint; details: number[] }[]
} = {}) => {
    const client = {
        achievement: { activate: vi.fn(() => true) },
        utils: { isSteamRunningOnSteamDeck: vi.fn(() => false) },
        leaderboards: {
            findLeaderboard: vi.fn((name: string) => Promise.resolve(boards.includes(name) ? name : null)),
            uploadScore: vi.fn((name: string, score: number) =>
                Promise.resolve({ globalRank: 1, score, steamId: 7n, details: [] as number[] })
            ),
            downloadScores: vi.fn((_name: string, request: number) => Promise.resolve(request === 2 ? friends : world))
        },
        localplayer: { getSteamId: () => ({ steamId64: 7n }), getName: () => 'Me' },
        friends: { getFriendName: vi.fn((id: bigint) => (id === 9n ? '' : `Friend ${id}`)) }
    };
    steamworksMocks.init.mockImplementationOnce(() => client);
    return client;
};

const cleanRun = {
    runKey: '1234:13:4200:310',
    score: 4200,
    floor: 13,
    testPace: false,
    sharedTable: false,
    practiceMode: false,
    assisted: false,
    debugUsed: false,
    achievementsEnabled: true
};

describe('Steam leaderboards (SR-B5)', () => {
    it('finds each board and uploads the run to it with KeepBest, the other figure as details', async () => {
        const client = leaderboardClient();
        await expect(createSteamAdapter({ appId: 480 }).uploadLeaderboardRun(cleanRun)).resolves.toBe(true);

        expect(client.leaderboards.findLeaderboard.mock.calls).toEqual([['LB_BEST_SCORE'], ['LB_DEEPEST_FLOOR']]);
        expect(client.leaderboards.uploadScore.mock.calls).toEqual([
            ['LB_BEST_SCORE', 4200, 0, [13]],
            ['LB_DEEPEST_FLOOR', 13, 0, [4200]]
        ]);
    });

    it('uploads a run once, however often it is sent', async () => {
        const client = leaderboardClient();
        const adapter = createSteamAdapter({ appId: 480 });
        await adapter.uploadLeaderboardRun(cleanRun);
        await expect(adapter.uploadLeaderboardRun(cleanRun)).resolves.toBe(false);
        await expect(adapter.uploadLeaderboardRun({ ...cleanRun })).resolves.toBe(false);

        expect(client.leaderboards.uploadScore).toHaveBeenCalledTimes(2);
        // Found once and kept: the fork holds the handle by name after the first find.
        expect(client.leaderboards.findLeaderboard).toHaveBeenCalledTimes(2);
        await adapter.uploadLeaderboardRun({ ...cleanRun, runKey: '1234:13:4200:355' });
        expect(client.leaderboards.uploadScore).toHaveBeenCalledTimes(4);
    });

    it('never uploads from the demo flavour', async () => {
        const client = leaderboardClient();
        await expect(
            createSteamAdapter({ appId: 480, achievementsEnabled: false }).uploadLeaderboardRun(cleanRun)
        ).resolves.toBe(false);
        expect(client.leaderboards.findLeaderboard).not.toHaveBeenCalled();
        expect(client.leaderboards.uploadScore).not.toHaveBeenCalled();
    });

    it('reads no board in the demo flavour, so the menu shows none', async () => {
        const client = leaderboardClient();
        await expect(createSteamAdapter({ appId: 480, achievementsEnabled: false }).getLeaderboard('bestScore')).resolves.toBeNull();
        expect(client.leaderboards.findLeaderboard).not.toHaveBeenCalled();
        expect(client.leaderboards.downloadScores).not.toHaveBeenCalled();
    });

    it.each([
        ['test pace', { testPace: true }],
        ['a shared table', { sharedTable: true }],
        ['practice', { practiceMode: true }],
        ['a record-disqualifying assist', { assisted: true }],
        ['the debug tools', { debugUsed: true }],
        ['achievements off', { achievementsEnabled: false }],
        ['a zero score', { score: 0 }]
    ])('never uploads a run with %s', async (_label, flags) => {
        const client = leaderboardClient();
        await expect(createSteamAdapter({ appId: 480 }).uploadLeaderboardRun({ ...cleanRun, ...flags })).resolves.toBe(false);
        expect(client.leaderboards.uploadScore).not.toHaveBeenCalled();
    });

    it('skips a board the Partner site lacks, quietly, and still fills the other', async () => {
        const client = leaderboardClient({ boards: ['LB_DEEPEST_FLOOR'] });
        await expect(createSteamAdapter({ appId: 480 }).uploadLeaderboardRun(cleanRun)).resolves.toBe(true);
        expect(client.leaderboards.uploadScore.mock.calls).toEqual([['LB_DEEPEST_FLOOR', 13, 0, [4200]]]);
    });

    it('never rejects when Steam does', async () => {
        const client = leaderboardClient();
        client.leaderboards.uploadScore.mockImplementation(() => Promise.reject(new Error('rate limited')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(createSteamAdapter({ appId: 480 }).uploadLeaderboardRun(cleanRun)).resolves.toBe(false);
        warn.mockRestore();
    });

    it('maps the world top and the friends board to named rows, marking the player', async () => {
        const client = leaderboardClient({
            world: [
                { globalRank: 1, score: 90_000, steamId: 5n, details: [40] },
                { globalRank: 2, score: 4200, steamId: 7n, details: [13] }
            ],
            friends: [
                { globalRank: 2, score: 4200, steamId: 7n, details: [13] },
                { globalRank: 31, score: 800, steamId: 9n, details: [4] }
            ]
        });
        const view = await createSteamAdapter({ appId: 480 }).getLeaderboard('bestScore');

        expect(client.leaderboards.downloadScores.mock.calls).toEqual([
            ['LB_BEST_SCORE', 0, 1, 5],
            ['LB_BEST_SCORE', 2, 0, 0]
        ]);
        expect(view).toEqual({
            boardId: 'bestScore',
            world: [
                { rank: 1, name: 'Friend 5', score: 90_000, isPlayer: false },
                { rank: 2, name: 'Me', score: 4200, isPlayer: true }
            ],
            friends: [
                { rank: 2, name: 'Me', score: 4200, isPlayer: true },
                // A name Steam has not resolved stays empty; the badge shows its own fallback.
                { rank: 31, name: '', score: 800, isPlayer: false }
            ]
        });
    });

    it('keeps the player on the friends board when they rank below the cut', async () => {
        const friends = Array.from({ length: 12 }, (_, index) => ({
            globalRank: index + 1,
            score: 1000 - index,
            steamId: index === 11 ? 7n : BigInt(100 + index),
            details: []
        }));
        leaderboardClient({ friends });
        const view = await createSteamAdapter({ appId: 480 }).getLeaderboard('bestScore');
        expect(view?.friends).toHaveLength(5);
        expect(view?.friends.at(-1)).toEqual({ rank: 12, name: 'Me', score: 989, isPlayer: true });
    });

    it('caches a board for a minute and drops it after an upload', async () => {
        const client = leaderboardClient();
        const adapter = createSteamAdapter({ appId: 480 });
        await adapter.getLeaderboard('bestScore');
        await adapter.getLeaderboard('bestScore');
        expect(client.leaderboards.downloadScores).toHaveBeenCalledTimes(2);
        await adapter.uploadLeaderboardRun(cleanRun);
        await adapter.getLeaderboard('bestScore');
        expect(client.leaderboards.downloadScores).toHaveBeenCalledTimes(4);
    });

    it('shows empty boards when the board is missing, and null without Steam', async () => {
        leaderboardClient({ boards: [] });
        await expect(createSteamAdapter({ appId: 480 }).getLeaderboard('deepestFloor')).resolves.toEqual({
            boardId: 'deepestFloor',
            world: [],
            friends: []
        });
        process.env.STEAM_APP_ID = 'garbage';
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(createSteamAdapter().getLeaderboard('bestScore')).resolves.toBeNull();
        await expect(createSteamAdapter().uploadLeaderboardRun(cleanRun)).resolves.toBe(false);
        delete process.env.STEAM_APP_ID;
        warn.mockRestore();
    });
});

/** A connected client whose day boards are found or created by name (today's descent, `daily-seed.ts`). */
const dailyClient = ({ serverSeconds = Date.UTC(2026, 11, 11, 15) / 1000, rank = 12, count = 340 as number | null } = {}) => {
    const client = {
        achievement: { activate: vi.fn(() => true) },
        utils: { isSteamRunningOnSteamDeck: vi.fn(() => false), getServerRealTime: vi.fn(() => serverSeconds) },
        leaderboards: {
            findLeaderboard: vi.fn(() => Promise.resolve(null)),
            findOrCreateLeaderboard: vi.fn((name: string) => Promise.resolve(name)),
            getLeaderboardEntryCount: vi.fn(() => count),
            uploadScore: vi.fn((_name: string, score: number) => Promise.resolve({ globalRank: rank, score, steamId: 7n, details: [] as number[] })),
            downloadScores: vi.fn(() => Promise.resolve([]))
        },
        localplayer: { getSteamId: () => ({ steamId64: 7n }), getName: () => 'Me' },
        friends: { getFriendName: vi.fn(() => '') }
    };
    steamworksMocks.init.mockImplementationOnce(() => client);
    return client;
};

const dailyRun = { ...cleanRun, dateKey: '20261211', rulesVersion: 123 };

describe('today\'s descent on Steam (daily seed)', () => {
    it('finds or creates the day\'s board by name, posts the score with the floor, and answers the place', async () => {
        const client = dailyClient();
        await expect(createSteamAdapter({ appId: 480 }).uploadDailyRun(dailyRun)).resolves.toEqual({ rank: 12, entries: 340 });
        // Descending and Numeric in the fork's own numbering (client.d.ts).
        expect(client.leaderboards.findOrCreateLeaderboard.mock.calls).toEqual([['DAILY_20261211_R123', 1, 0]]);
        expect(client.leaderboards.uploadScore.mock.calls).toEqual([['DAILY_20261211_R123', 4200, 0, [13]]]);
        // The fixed boards are not touched: an ordinary run never posts to a day's board, nor the day's run here to theirs.
        expect(client.leaderboards.findLeaderboard).not.toHaveBeenCalled();
    });

    it('asks Steam once per day and session, and answers the same place to a repeat', async () => {
        const client = dailyClient();
        const adapter = createSteamAdapter({ appId: 480 });
        const first = await adapter.uploadDailyRun(dailyRun);
        await expect(adapter.uploadDailyRun({ ...dailyRun, runKey: 'another', score: 9999 })).resolves.toEqual(first);
        expect(client.leaderboards.uploadScore).toHaveBeenCalledTimes(1);
    });

    it('posts a run finished just after midnight to its own day, and refuses a day Steam\'s clock has not reached', async () => {
        const client = dailyClient({ serverSeconds: Date.UTC(2026, 11, 12, 0, 5) / 1000 });
        const adapter = createSteamAdapter({ appId: 480 });
        await expect(adapter.uploadDailyRun(dailyRun)).resolves.toEqual({ rank: 12, entries: 340 });
        await expect(adapter.uploadDailyRun({ ...dailyRun, dateKey: '20261213' })).resolves.toBeNull();
        await expect(adapter.uploadDailyRun({ ...dailyRun, dateKey: '20261209' })).resolves.toBeNull();
        expect(client.leaderboards.uploadScore).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['an assisted run', { assisted: true }],
        ['practice', { practiceMode: true }],
        ['test pace', { testPace: true }],
        ['the debug tools', { debugUsed: true }],
        ['achievements off', { achievementsEnabled: false }]
    ])('never posts %s', async (_label, flags) => {
        const client = dailyClient();
        await expect(createSteamAdapter({ appId: 480 }).uploadDailyRun({ ...dailyRun, ...flags })).resolves.toBeNull();
        expect(client.leaderboards.findOrCreateLeaderboard).not.toHaveBeenCalled();
    });

    it('answers null in the demo flavour, when the board cannot be made, and when the upload fails', async () => {
        const demo = dailyClient();
        await expect(createSteamAdapter({ appId: 480, achievementsEnabled: false }).uploadDailyRun(dailyRun)).resolves.toBeNull();
        expect(demo.leaderboards.findOrCreateLeaderboard).not.toHaveBeenCalled();

        const noBoard = dailyClient();
        noBoard.leaderboards.findOrCreateLeaderboard.mockImplementation(() => Promise.resolve(null as unknown as string));
        await expect(createSteamAdapter({ appId: 480 }).uploadDailyRun(dailyRun)).resolves.toBeNull();

        const failing = dailyClient();
        failing.leaderboards.uploadScore.mockImplementation(() => Promise.reject(new Error('rate limited')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(createSteamAdapter({ appId: 480 }).uploadDailyRun(dailyRun)).resolves.toBeNull();
        warn.mockRestore();
    });

    it('answers null without Steam, where the day stays in the profile\'s own record', async () => {
        steamworksMocks.init.mockImplementationOnce(() => {
            throw new Error('Steam is not running');
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(createSteamAdapter({ appId: 480 }).uploadDailyRun(dailyRun)).resolves.toBeNull();
        warn.mockRestore();
    });
});

type Entry = { globalRank: number; score: number; steamId: bigint; details: number[] };

/** A connected client with a day's board to read (today's descent in the game, `DailyBoard.tsx`). */
const dailyBoardClient = ({
    exists = true,
    world = [] as Entry[],
    friends = [] as Entry[],
    around = [] as Entry[],
    count = 340 as number | null
} = {}) => {
    const client = {
        achievement: { activate: vi.fn(() => true) },
        utils: { isSteamRunningOnSteamDeck: vi.fn(() => false), getServerRealTime: vi.fn(() => Date.UTC(2026, 11, 11, 15) / 1000) },
        leaderboards: {
            findLeaderboard: vi.fn((name: string) => Promise.resolve(exists ? name : null)),
            findOrCreateLeaderboard: vi.fn((name: string) => Promise.resolve(name)),
            getLeaderboardEntryCount: vi.fn(() => count),
            uploadScore: vi.fn((_name: string, score: number) => Promise.resolve({ globalRank: 40, score, steamId: 7n, details: [] as number[] })),
            downloadScores: vi.fn((_name: string, request: number) => Promise.resolve(request === 0 ? world : request === 2 ? friends : around))
        },
        localplayer: { getSteamId: () => ({ steamId64: 7n }), getName: () => 'Me' },
        friends: { getFriendName: vi.fn((id: bigint) => `Friend ${id}`) }
    };
    steamworksMocks.init.mockImplementationOnce(() => client);
    return client;
};

const topFive: Entry[] = [1, 2, 3, 4, 5].map((rank) => ({ globalRank: rank, score: 10_000 - rank * 100, steamId: BigInt(100 + rank), details: [rank + 10] }));

describe('today\'s descent\'s board in the game (daily board)', () => {
    it('reads the day\'s top five, the friends and the player\'s own place, without creating the board', async () => {
        const client = dailyBoardClient({
            world: topFive,
            friends: [
                { globalRank: 3, score: 9700, steamId: 103n, details: [13] },
                { globalRank: 40, score: 4200, steamId: 7n, details: [6] }
            ],
            around: [{ globalRank: 40, score: 4200, steamId: 7n, details: [6] }]
        });
        const view = await createSteamAdapter({ appId: 480 }).getDailyLeaderboard('20261211', 123);

        expect(client.leaderboards.findLeaderboard.mock.calls).toEqual([['DAILY_20261211_R123']]);
        expect(client.leaderboards.findOrCreateLeaderboard).not.toHaveBeenCalled();
        // Global top five, every friend, and the player's own entry (around the user, no rows either side).
        expect(client.leaderboards.downloadScores.mock.calls).toEqual([
            ['DAILY_20261211_R123', 0, 1, 5],
            ['DAILY_20261211_R123', 2, 0, 0],
            ['DAILY_20261211_R123', 1, 0, 0]
        ]);
        expect(view).toEqual({
            dateKey: '20261211',
            rulesVersion: 123,
            // The true top five: the player's row does not push the fifth out of the world list.
            world: topFive.map((entry) => ({ rank: entry.globalRank, name: `Friend ${entry.steamId}`, score: entry.score, isPlayer: false })),
            friends: [
                { rank: 3, name: 'Friend 103', score: 9700, isPlayer: false },
                { rank: 40, name: 'Me', score: 4200, isPlayer: true }
            ],
            player: { rank: 40, name: 'Me', score: 4200, isPlayer: true },
            entries: 340
        });
    });

    it('reads a day nobody has posted as empty, and the player as absent before they post', async () => {
        dailyBoardClient({ exists: false });
        await expect(createSteamAdapter({ appId: 480 }).getDailyLeaderboard('20261211', 123)).resolves.toEqual({
            dateKey: '20261211',
            rulesVersion: 123,
            world: [],
            friends: [],
            player: null,
            entries: 0
        });
        const client = dailyBoardClient({ world: topFive.slice(0, 2), count: null });
        const view = await createSteamAdapter({ appId: 480 }).getDailyLeaderboard('20261211', 123);
        expect(view?.player).toBeNull();
        expect(view?.entries).toBe(2);
        expect(client.leaderboards.downloadScores).toHaveBeenCalledTimes(3);
    });

    it('reads nothing in the demo flavour, nor for a day Steam\'s clock has not reached or has left behind', async () => {
        const demo = dailyBoardClient();
        await expect(createSteamAdapter({ appId: 480, achievementsEnabled: false }).getDailyLeaderboard('20261211', 123)).resolves.toBeNull();
        expect(demo.leaderboards.findLeaderboard).not.toHaveBeenCalled();
        expect(demo.leaderboards.downloadScores).not.toHaveBeenCalled();

        const client = dailyBoardClient();
        const adapter = createSteamAdapter({ appId: 480 });
        await expect(adapter.getDailyLeaderboard('20261213', 123)).resolves.toBeNull();
        await expect(adapter.getDailyLeaderboard('20261209', 123)).resolves.toBeNull();
        // Yesterday stays open, for a results screen just past midnight.
        await expect(adapter.getDailyLeaderboard('20261210', 123)).resolves.not.toBeNull();
        expect(client.leaderboards.findLeaderboard.mock.calls).toEqual([['DAILY_20261210_R123']]);
    });

    it('caches the day\'s board for a minute and reads it again after the day\'s upload', async () => {
        const client = dailyBoardClient({ world: topFive });
        const adapter = createSteamAdapter({ appId: 480 });
        await adapter.getDailyLeaderboard('20261211', 123);
        await adapter.getDailyLeaderboard('20261211', 123);
        expect(client.leaderboards.downloadScores).toHaveBeenCalledTimes(3);
        await adapter.uploadDailyRun(dailyRun);
        // Found while reading, so the upload does not need to create it.
        expect(client.leaderboards.findOrCreateLeaderboard).not.toHaveBeenCalled();
        await adapter.getDailyLeaderboard('20261211', 123);
        expect(client.leaderboards.downloadScores).toHaveBeenCalledTimes(6);
    });

    it('does not cache a read that began before the day\'s upload landed', async () => {
        const client = dailyBoardClient({ world: topFive });
        const adapter = createSteamAdapter({ appId: 480 });
        let release: (() => void) | undefined;
        client.leaderboards.downloadScores.mockImplementationOnce(
            () => new Promise<Entry[]>((resolve) => { release = () => resolve(topFive); })
        );
        const reading = adapter.getDailyLeaderboard('20261211', 123);
        await vi.waitFor(() => expect(release).toBeDefined());
        await adapter.uploadDailyRun(dailyRun);
        release?.();
        await reading;
        await adapter.getDailyLeaderboard('20261211', 123);
        expect(client.leaderboards.downloadScores).toHaveBeenCalledTimes(6);
    });

    it('answers an empty board when the download fails, and null without Steam', async () => {
        const client = dailyBoardClient();
        client.leaderboards.downloadScores.mockImplementation(() => Promise.reject(new Error('rate limited')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(createSteamAdapter({ appId: 480 }).getDailyLeaderboard('20261211', 123)).resolves.toEqual(
            expect.objectContaining({ world: [], friends: [], player: null })
        );
        steamworksMocks.init.mockImplementationOnce(() => {
            throw new Error('Steam is not running');
        });
        await expect(createSteamAdapter({ appId: 480 }).getDailyLeaderboard('20261211', 123)).resolves.toBeNull();
        warn.mockRestore();
    });
});
