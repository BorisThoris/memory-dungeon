/**
 * Steam leaderboards in main (SR-B5), over the leaderboard calls of `@pipelab/steamworks.js`
 * (installed under the name `steamworks.js`; 0.4.0 had none).
 *
 * - The fork keeps a board handle per name only after `findLeaderboard`, so every board is found
 *   once before its first upload or download. A board the Partner site lacks finds as null and is
 *   skipped quietly, as a missing stat is; it is asked again next time, so creating it later works.
 * - A run uploads once: its `runKey` is remembered and a repeat send does nothing.
 * - Downloads are cached for a minute, since the menu mounts the badge often and Steam rate-limits.
 * - Nothing here throws to a caller: leaderboards are a side channel and never disturb a run.
 */
import type { SteamLeaderboardId, SteamLeaderboardRow, SteamLeaderboardRun, SteamLeaderboardView } from '../shared/contracts';
import {
    STEAM_LEADERBOARD_BY_ID,
    STEAM_LEADERBOARD_ROWS,
    steamLeaderboardRow,
    steamLeaderboardRunEligible,
    steamLeaderboardScores
} from '../shared/steam-leaderboards';

/** The fork's `leaderboards.LeaderboardEntry`. */
export interface SteamLeaderboardEntry {
    globalRank: number;
    score: number;
    steamId: bigint;
    details: number[];
}

/** The slice of the steamworks client the boards use, injectable for tests. */
export interface SteamLeaderboardClient {
    leaderboards: {
        findLeaderboard(name: string): Promise<string | null>;
        uploadScore(name: string, score: number, uploadMethod: number, details?: number[] | null): Promise<SteamLeaderboardEntry | null>;
        downloadScores(name: string, dataRequest: number, rangeStart: number, rangeEnd: number): Promise<SteamLeaderboardEntry[]>;
    };
    localplayer: {
        getSteamId(): { steamId64: bigint };
        getName(): string;
    };
    friends: {
        getFriendName(steamId64: bigint): string;
    };
}

/*
 * The fork declares these as ambient `const enum`s with no runtime object, so the bundler cannot
 * import them; the values are the SDK's (ELeaderboardUploadScoreMethod, ELeaderboardDataRequest).
 */
const UPLOAD_KEEP_BEST = 0;
const DATA_REQUEST_GLOBAL = 0;
const DATA_REQUEST_FRIENDS = 2;

export const STEAM_LEADERBOARD_CACHE_MS = 60_000;
/** Run keys remembered for the once-per-run rule; far more than one session can finish. */
const REMEMBERED_RUNS = 200;

export interface SteamLeaderboards {
    /** Uploads an eligible run to every board, once per `runKey`. Resolves whether anything was sent. */
    uploadRun(run: SteamLeaderboardRun): Promise<boolean>;
    getBoard(boardId: SteamLeaderboardId): Promise<SteamLeaderboardView>;
}

export interface SteamLeaderboardsOptions {
    /** False in the demo flavour: a demo's runs are not the game's and never rank. */
    enabled: boolean;
    now?: () => number;
}

export const createSteamLeaderboards = (
    client: SteamLeaderboardClient,
    { enabled, now = Date.now }: SteamLeaderboardsOptions
): SteamLeaderboards => {
    const found = new Set<string>();
    const uploadedRuns: string[] = [];
    const cache = new Map<SteamLeaderboardId, { at: number; view: SteamLeaderboardView }>();

    const find = async (apiName: string): Promise<boolean> => {
        if (found.has(apiName)) return true;
        const handle = await client.leaderboards.findLeaderboard(apiName);
        if (handle === null) return false;
        found.add(apiName);
        return true;
    };

    const playerId = (): bigint | null => {
        try {
            return client.localplayer.getSteamId().steamId64;
        } catch {
            return null;
        }
    };

    const nameOf = (steamId: bigint, self: bigint | null): string => {
        try {
            return steamId === self ? client.localplayer.getName() : client.friends.getFriendName(steamId);
        } catch {
            return '';
        }
    };

    /** The top rows; the player's own row replaces the last one when it would fall below the cut. */
    const rows = (entries: readonly SteamLeaderboardEntry[], self: bigint | null): SteamLeaderboardRow[] => {
        const shown = entries.slice(0, STEAM_LEADERBOARD_ROWS);
        const own = entries.find((entry) => entry.steamId === self);
        if (own && !shown.includes(own)) shown[shown.length - 1] = own;
        return shown.map((entry) => steamLeaderboardRow(entry.globalRank, nameOf(entry.steamId, self), entry.score, entry.steamId === self));
    };

    const emptyView = (boardId: SteamLeaderboardId): SteamLeaderboardView => ({ boardId, world: [], friends: [] });

    return {
        uploadRun: async (run) => {
            if (!enabled || !steamLeaderboardRunEligible(run) || uploadedRuns.includes(run.runKey)) {
                return false;
            }
            uploadedRuns.push(run.runKey);
            if (uploadedRuns.length > REMEMBERED_RUNS) uploadedRuns.shift();
            let sent = false;
            for (const { board, score, details } of steamLeaderboardScores(run)) {
                try {
                    if (!(await find(board.apiName))) continue;
                    // KeepBest: Steam keeps the higher of the old and new score, so a worse run changes nothing.
                    const result = await client.leaderboards.uploadScore(board.apiName, score, UPLOAD_KEEP_BEST, details);
                    if (result === null) {
                        console.warn('[steam] leaderboard upload returned nothing', board.apiName);
                        continue;
                    }
                    sent = true;
                    cache.delete(board.id);
                } catch (error) {
                    console.warn('[steam] leaderboard upload failed', board.apiName, error);
                }
            }
            return sent;
        },
        getBoard: async (boardId) => {
            const cached = cache.get(boardId);
            if (cached && now() - cached.at < STEAM_LEADERBOARD_CACHE_MS) {
                return cached.view;
            }
            const { apiName } = STEAM_LEADERBOARD_BY_ID[boardId];
            try {
                if (!(await find(apiName))) return emptyView(boardId);
                const [world, friends] = await Promise.all([
                    client.leaderboards.downloadScores(apiName, DATA_REQUEST_GLOBAL, 1, STEAM_LEADERBOARD_ROWS),
                    // Steam ignores the range for friends and returns every friend on the board, ranked.
                    client.leaderboards.downloadScores(apiName, DATA_REQUEST_FRIENDS, 0, 0)
                ]);
                const self = playerId();
                const view: SteamLeaderboardView = { boardId, world: rows(world, self), friends: rows(friends, self) };
                cache.set(boardId, { at: now(), view });
                return view;
            } catch (error) {
                console.warn('[steam] leaderboard download failed', apiName, error);
                return emptyView(boardId);
            }
        }
    };
};
