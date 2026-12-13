/**
 * Steamworks bridge (optional).
 *
 * - **Init failure** (missing DLL, wrong `STEAM_APP_ID`, API unavailable): `createSteamAdapter` catches and returns
 *   {@link createMockSteamAdapter} — the app keeps running; renderer sees `isSteamConnected() === false`.
 * - **Achievement unlock**: never throws to IPC callers; returns structured {@link AchievementUnlockResult}. Partner must define matching API Names for every `AchievementId` (see `STEAM_ACHIEVEMENT_API_NAME`).
 * - **Before ready** ({@link prepareSteamBeforeReady}, Steam builds only): `restartAppIfNecessary` relaunches an exe
 *   started outside Steam through Steam, and `electronEnableSteamOverlay` appends its GPU switches. Both must run
 *   before `app.whenReady()`: a switch appended after ready does nothing, so the overlay never drew (SR-A2, SR-A3).
 *
 * - **Leaderboards** (SR-B5): `steam-leaderboards.ts`. They are why the package is the fork
 *   `@pipelab/steamworks.js` 0.12.2, installed under the name `steamworks.js` (a yarn alias), so this
 *   import, the test mocks and the packaging paths stay as they were for 0.4.0.
 *
 * Non-Steam dev builds and web renderer use the mock adapter via preload (`desktopClient`); no Steam install required.
 */
import * as steamworks from 'steamworks.js';
import type {
    AchievementId,
    AchievementUnlockResult,
    GamepadKeyboardRequest,
    RichPresenceState,
    SteamDailyBoardView,
    SteamDailyResult,
    SteamDailyRun,
    SteamLeaderboardId,
    SteamLeaderboardRun,
    SteamLeaderboardView,
    SteamRunStats
} from '../shared/contracts';
import { richPresencePairs } from '../shared/rich-presence';
import { steamRunStatEntries } from '../shared/steam-stats';
import { STEAM_ACHIEVEMENT_API_NAME } from '../shared/steam-achievement-api-names';
import { parseSteamAppId } from './steam-app-id';
import { createSteamLeaderboards, type SteamLeaderboardClient } from './steam-leaderboards';

export interface SteamAdapter {
    isConnected(): boolean;
    unlockAchievement(achievementId: AchievementId): AchievementUnlockResult;
    /**
     * Publishes what the player is doing to their friends list. Never throws: presence is cosmetic
     * and a failure to set it must not disturb a run.
     */
    setRichPresence(state: RichPresenceState): void;
    /** Asked once at start-up (SR-C1); false outside Steam. Never throws. */
    isRunningOnSteamDeck(): boolean;
    /**
     * Raises each stat to the given total, never lowering one, then stores (SR-B4). Never throws: a
     * stat the Partner site does not define yet reads `null` and is skipped.
     */
    recordRunStats(stats: SteamRunStats): void;
    /**
     * Steam's floating keyboard over a text field, on a Deck or with a pad (SR-C3). Resolves whether
     * it was shown and never rejects.
     */
    showGamepadKeyboard(request: GamepadKeyboardRequest): Promise<boolean>;
    /**
     * Uploads an eligible run to the leaderboards, once per run (SR-B5). Resolves whether anything
     * was sent; never rejects. Off in the demo flavour.
     */
    uploadLeaderboardRun(run: SteamLeaderboardRun): Promise<boolean>;
    /** A board's world and friends rows; null when Steam is not connected. Never rejects. */
    getLeaderboard(boardId: SteamLeaderboardId): Promise<SteamLeaderboardView | null>;
    /** Today's descent on its day's board (`daily-seed.ts`): the player's place, or null. Never rejects; off in the demo. */
    uploadDailyRun(run: SteamDailyRun): Promise<SteamDailyResult | null>;
    /** Today's descent's board for a day (`daily-seed.ts`): null outside Steam and in the demo. Never rejects. */
    getDailyLeaderboard(dateKey: string, rulesVersion: number): Promise<SteamDailyBoardView | null>;
}

const createMockSteamAdapter = (): SteamAdapter => ({
    isConnected: () => false,
    isRunningOnSteamDeck: () => false,
    getLeaderboard: () => Promise.resolve(null),
    recordRunStats: () => {},
    uploadLeaderboardRun: () => Promise.resolve(false),
    uploadDailyRun: () => Promise.resolve(null),
    getDailyLeaderboard: () => Promise.resolve(null),
    setRichPresence: () => {},
    showGamepadKeyboard: () => Promise.resolve(false),
    unlockAchievement: () => ({ ok: false, reason: 'not_connected' })
});

/**
 * `utils.FloatingGamepadTextInputMode.SingleLine`. steamworks.js declares that enum as an ambient
 * `const enum` with no runtime object, so the bundler cannot import it; the value is the SDK's.
 */
const FLOATING_KEYBOARD_SINGLE_LINE = 0;

export interface SteamAdapterOptions {
    /**
     * Off in the demo flavour (Valve's recommendation); unlock calls then report
     * `achievements_disabled`, and stats are not sent either: a demo's runs are not the game's.
     */
    achievementsEnabled?: boolean;
    /**
     * The app id baked into the build (`mainSteamAppId`). When the key is absent the adapter reads
     * `STEAM_APP_ID` from the environment, as unbundled dev runs and the tests do.
     */
    appId?: number;
}

/** The slice of steamworks.js the pre-ready step uses, injectable for tests. */
export interface SteamBootstrapApi {
    restartAppIfNecessary(appId: number): boolean;
    electronEnableSteamOverlay(): void;
}

export interface SteamBeforeReadyOptions {
    /** The app id baked into the build; `undefined` means this is not a Steam build. */
    appId: number | undefined;
    /** `app.isPackaged`: a dev run with an app id set must not relaunch itself through Steam. */
    isPackaged: boolean;
    /**
     * `app.commandLine.appendSwitch`. steamworks.js 0.4.0's overlay step also turned off direct
     * composition; the fork's does not, so this step appends that switch itself to keep the overlay
     * drawing exactly as it did.
     */
    appendSwitch: (name: string) => void;
    steam?: SteamBootstrapApi;
}

/** The switch steamworks.js 0.4.0's `electronEnableSteamOverlay` appended and the fork dropped. */
export const STEAM_OVERLAY_EXTRA_SWITCHES = ['disable-direct-composition'] as const;

export type SteamBeforeReadyOutcome = 'not_steam_build' | 'relaunching_through_steam' | 'ready';

/**
 * Runs at the top of the main module, before the single-instance lock and `app.whenReady()`.
 * Returns `relaunching_through_steam` when Steam is starting a fresh copy; the caller must then
 * exit at once, before it takes the instance lock the new copy needs.
 *
 * `steam_appid.txt` must not ship beside the exe: with it there `restartAppIfNecessary` always
 * answers false (Valve's DRM doc), which is why the app id is baked in instead (SR-A3).
 * Never throws: a missing DLL or a Steam that will not answer leaves the game starting normally.
 */
export const prepareSteamBeforeReady = ({
    appId,
    isPackaged,
    appendSwitch,
    steam = steamworks
}: SteamBeforeReadyOptions): SteamBeforeReadyOutcome => {
    if (appId === undefined || !isPackaged) {
        return 'not_steam_build';
    }
    try {
        if (steam.restartAppIfNecessary(appId)) {
            return 'relaunching_through_steam';
        }
    } catch (error) {
        console.warn('[steam] restartAppIfNecessary failed; starting without the Steam relaunch check', error);
    }
    try {
        steam.electronEnableSteamOverlay();
        for (const name of STEAM_OVERLAY_EXTRA_SWITCHES) appendSwitch(name);
    } catch (error) {
        console.warn('[steam] overlay switches could not be applied', error);
    }
    return 'ready';
};

const appIdFromEnvironment = (): number | undefined => {
    const rawAppId = process.env.STEAM_APP_ID;
    const appId = parseSteamAppId(rawAppId);
    if (rawAppId !== undefined && appId === undefined) {
        throw new Error('STEAM_APP_ID must be a positive decimal uint32 value.');
    }
    return appId;
};

export const createSteamAdapter = (options: SteamAdapterOptions = {}): SteamAdapter => {
    const { achievementsEnabled = true } = options;
    try {
        const appId = 'appId' in options ? options.appId : appIdFromEnvironment();
        const client = appId === undefined ? steamworks.init() : steamworks.init(appId);

        let onSteamDeck = false;
        try {
            onSteamDeck = client.utils.isSteamRunningOnSteamDeck() === true;
        } catch (error) {
            console.warn('[steam] Steam Deck check failed; treating this as a desktop', error);
        }

        const leaderboards = createSteamLeaderboards(client as unknown as SteamLeaderboardClient, {
            enabled: achievementsEnabled,
            // Steam's clock decides which day may post, so a machine set to another date cannot open a board.
            serverNow: () => {
                const seconds = (client as { utils?: { getServerRealTime?: () => number } }).utils?.getServerRealTime?.();
                return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
            }
        });

        return {
            isConnected: () => true,
            getLeaderboard: (boardId) => leaderboards.getBoard(boardId),
            uploadLeaderboardRun: (run) => leaderboards.uploadRun(run),
            uploadDailyRun: (run) => leaderboards.uploadDailyRun(run),
            getDailyLeaderboard: (dateKey, rulesVersion) => leaderboards.getDailyBoard(dateKey, rulesVersion),
            isRunningOnSteamDeck: () => onSteamDeck,
            recordRunStats: (stats) => {
                if (!achievementsEnabled) {
                    return;
                }
                try {
                    let changed = false;
                    for (const [apiName, total] of steamRunStatEntries(stats)) {
                        const current = client.stats.getInt(apiName);
                        // null: the stat is not defined on the Partner site yet. Skip, do not create noise.
                        if (current === null || total <= current) {
                            continue;
                        }
                        if (client.stats.setInt(apiName, total)) {
                            changed = true;
                        }
                    }
                    if (changed && !client.stats.store()) {
                        console.warn('[steam] stats.store returned false');
                    }
                } catch (error) {
                    console.warn('[steam] stats update failed', error);
                }
            },
            showGamepadKeyboard: async ({ x, y, width, height, padConnected }) => {
                if (!onSteamDeck && !padConnected) {
                    return false;
                }
                try {
                    return (
                        (await client.utils.showFloatingGamepadTextInput(
                            FLOATING_KEYBOARD_SINGLE_LINE,
                            x,
                            y,
                            width,
                            height
                        )) === true
                    );
                } catch (error) {
                    console.warn('[steam] floating gamepad keyboard failed', error);
                    return false;
                }
            },
            setRichPresence: (state) => {
                try {
                    for (const [key, value] of richPresencePairs(state)) {
                        // A null value clears the key, so a run ending does not leave a stale floor up.
                        client.localplayer.setRichPresence(key, value ?? undefined);
                    }
                } catch (error) {
                    console.warn('[steam] rich presence update failed', error);
                }
            },
            unlockAchievement: (achievementId): AchievementUnlockResult => {
                if (!achievementsEnabled) {
                    return { ok: false, reason: 'steam_rejected', detail: 'achievements_disabled' };
                }
                try {
                    const apiName = STEAM_ACHIEVEMENT_API_NAME[achievementId];
                    const activated = client.achievement.activate(apiName);
                    if (!activated) {
                        console.warn('[steam] achievement.activate returned false', achievementId);
                        return { ok: false, reason: 'steam_rejected', detail: 'activate_returned_false' };
                    }
                    return { ok: true };
                } catch (error) {
                    console.warn('[steam] achievement unlock failed', achievementId, error);
                    return {
                        ok: false,
                        reason: 'steam_rejected',
                        detail: 'activation_error'
                    };
                }
            }
        };
    } catch (error) {
        console.warn('[steam] steamworks unavailable, using mock adapter', error);
        return createMockSteamAdapter();
    }
};
