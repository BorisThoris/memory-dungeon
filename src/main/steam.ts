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
 * Non-Steam dev builds and web renderer use the mock adapter via preload (`desktopClient`); no Steam install required.
 */
import * as steamworks from 'steamworks.js';
import type { AchievementId, AchievementUnlockResult, RichPresenceState } from '../shared/contracts';
import { richPresencePairs } from '../shared/rich-presence';
import { STEAM_ACHIEVEMENT_API_NAME } from '../shared/steam-achievement-api-names';
import { parseSteamAppId } from './steam-app-id';

export interface SteamAdapter {
    isConnected(): boolean;
    unlockAchievement(achievementId: AchievementId): AchievementUnlockResult;
    /**
     * Publishes what the player is doing to their friends list. Never throws: presence is cosmetic
     * and a failure to set it must not disturb a run.
     */
    setRichPresence(state: RichPresenceState): void;
}

const createMockSteamAdapter = (): SteamAdapter => ({
    isConnected: () => false,
    setRichPresence: () => {},
    unlockAchievement: () => ({ ok: false, reason: 'not_connected' })
});

export interface SteamAdapterOptions {
    /** Off in the demo flavour (Valve's recommendation); unlock calls then report `achievements_disabled`. */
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
    steam?: SteamBootstrapApi;
}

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

        return {
            isConnected: () => true,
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
