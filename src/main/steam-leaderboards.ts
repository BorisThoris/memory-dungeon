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
import type {
    SteamDailyBoardView,
    SteamDailyResult,
    SteamDailyRun,
    SteamLeaderboardId,
    SteamLeaderboardRow,
    SteamLeaderboardRun,
    SteamLeaderboardView
} from '../shared/contracts';
import { dailyLeaderboardName } from '../shared/daily-seed';
import {
    STEAM_LEADERBOARD_BY_ID,
    STEAM_LEADERBOARD_ROWS,
    steamLeaderboardRow,
    steamLeaderboardRunEligible,
    steamDailyDayOpen,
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
        /** Today's descent creates its day's board on the first upload (`daily-seed.ts`). */
        findOrCreateLeaderboard(name: string, sortMethod: number, displayType: number): Promise<string | null>;
        getLeaderboardEntryCount(name: string): number | null;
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
const DATA_REQUEST_AROUND_USER = 1;
const DATA_REQUEST_FRIENDS = 2;
/* The fork's own `leaderboards.SortMethod` and `DisplayType` (client.d.ts), which number Descending 1 and Numeric 0. */
const SORT_DESCENDING = 1;
const DISPLAY_NUMERIC = 0;

export const STEAM_LEADERBOARD_CACHE_MS = 60_000;
/** Run keys remembered for the once-per-run rule; far more than one session can finish. */
const REMEMBERED_RUNS = 200;

export interface SteamLeaderboards {
    /** Uploads an eligible run to every board, once per `runKey`. Resolves whether anything was sent. */
    uploadRun(run: SteamLeaderboardRun): Promise<boolean>;
    /** A board's rows; null when this build keeps no boards (the demo). */
    getBoard(boardId: SteamLeaderboardId): Promise<SteamLeaderboardView | null>;
    /**
     * Uploads the day's counted attempt to the day's own board, once per day per session (the renderer
     * spends the attempt in the save; this keeps a repeated send from asking Steam twice). Resolves the
     * player's place, or null when it may not rank or Steam could not be reached.
     */
    uploadDailyRun(run: SteamDailyRun): Promise<SteamDailyResult | null>;
    /**
     * A day's board as the game shows it: the top rows, the player's friends and the player's own row. Reads
     * only (a board nobody has posted to is empty, never created); null in the demo or for a day Steam's
     * clock has not reached or has left behind (today and yesterday are open, as for the upload).
     */
    getDailyBoard(dateKey: string, rulesVersion: number): Promise<SteamDailyBoardView | null>;
}

export interface SteamLeaderboardsOptions {
    /** False in the demo flavour: a demo's runs are not the game's and never rank. */
    enabled: boolean;
    now?: () => number;
    /** Steam's own clock, for the day check; the machine's clock when Steam cannot say. */
    serverNow?: () => number | null;
}

export const createSteamLeaderboards = (
    client: SteamLeaderboardClient,
    { enabled, now = Date.now, serverNow = () => null }: SteamLeaderboardsOptions
): SteamLeaderboards => {
    const found = new Set<string>();
    const dailyResults = new Map<string, SteamDailyResult | null>();
    const dayClock = (): number => {
        try {
            return serverNow() ?? now();
        } catch {
            return now();
        }
    };
    const uploadedRuns: string[] = [];
    const cache = new Map<SteamLeaderboardId, { at: number; view: SteamLeaderboardView }>();
    const dailyCache = new Map<string, { at: number; view: SteamDailyBoardView }>();
    /** Bumped by each day's upload, so a download begun before it cannot cache the board without the player. */
    const dailyUploads = new Map<string, number>();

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
        uploadDailyRun: async (run) => {
            if (!enabled || !steamLeaderboardRunEligible(run) || !steamDailyDayOpen(run.dateKey, dayClock())) {
                return null;
            }
            const name = dailyLeaderboardName(run.dateKey, run.rulesVersion);
            if (dailyResults.has(name)) return dailyResults.get(name) ?? null;
            dailyResults.set(name, null);
            try {
                if (!found.has(name)) {
                    const handle = await client.leaderboards.findOrCreateLeaderboard(name, SORT_DESCENDING, DISPLAY_NUMERIC);
                    if (handle === null) return null;
                    found.add(name);
                }
                // KeepBest, though the renderer sends only the day's first attempt: a repeat never lowers it.
                const entry = await client.leaderboards.uploadScore(name, run.score, UPLOAD_KEEP_BEST, [run.floor]);
                if (entry === null) {
                    console.warn('[steam] daily upload returned nothing', name);
                    return null;
                }
                let entries = 0;
                try {
                    entries = client.leaderboards.getLeaderboardEntryCount(name) ?? 0;
                } catch {
                    entries = 0;
                }
                const result: SteamDailyResult = {
                    rank: Math.max(0, Math.floor(entry.globalRank)),
                    entries: Math.max(Math.floor(entries), Math.floor(entry.globalRank), 0)
                };
                dailyResults.set(name, result);
                dailyCache.delete(name);
                dailyUploads.set(name, (dailyUploads.get(name) ?? 0) + 1);
                return result;
            } catch (error) {
                console.warn('[steam] daily upload failed', name, error);
                return null;
            }
        },
        getDailyBoard: async (dateKey, rulesVersion) => {
            // The demo never reads a board: its own app has none, and the full game's day is not its to show.
            if (!enabled || !steamDailyDayOpen(dateKey, dayClock())) return null;
            const name = dailyLeaderboardName(dateKey, rulesVersion);
            const cached = dailyCache.get(name);
            if (cached && now() - cached.at < STEAM_LEADERBOARD_CACHE_MS) return cached.view;
            const empty: SteamDailyBoardView = { dateKey, rulesVersion, world: [], friends: [], player: null, entries: 0 };
            const uploadsBefore = dailyUploads.get(name) ?? 0;
            try {
                // Found, never created: a day nobody has posted yet reads as empty. Not remembered as found
                // until it exists, so the first upload later that day still finds it.
                if (!(await find(name))) return empty;
                const [world, friends, around] = await Promise.all([
                    client.leaderboards.downloadScores(name, DATA_REQUEST_GLOBAL, 1, STEAM_LEADERBOARD_ROWS),
                    client.leaderboards.downloadScores(name, DATA_REQUEST_FRIENDS, 0, 0),
                    // The player's own entry wherever it ranks: around the user, no rows either side.
                    client.leaderboards.downloadScores(name, DATA_REQUEST_AROUND_USER, 0, 0)
                ]);
                const self = playerId();
                const own = around.find((entry) => entry.steamId === self) ?? world.find((entry) => entry.steamId === self) ?? null;
                let entries = 0;
                try {
                    entries = client.leaderboards.getLeaderboardEntryCount(name) ?? 0;
                } catch {
                    entries = 0;
                }
                const view: SteamDailyBoardView = {
                    dateKey,
                    rulesVersion,
                    // The world list is the true top; the player's own place is shown apart when it is lower.
                    world: world.slice(0, STEAM_LEADERBOARD_ROWS).map((entry) =>
                        steamLeaderboardRow(entry.globalRank, nameOf(entry.steamId, self), entry.score, entry.steamId === self)
                    ),
                    friends: rows(friends, self),
                    player: own ? steamLeaderboardRow(own.globalRank, nameOf(own.steamId, self), own.score, true) : null,
                    entries: Math.max(Math.floor(entries), own ? Math.floor(own.globalRank) : 0, world.length, 0)
                };
                if ((dailyUploads.get(name) ?? 0) === uploadsBefore) dailyCache.set(name, { at: now(), view });
                return view;
            } catch (error) {
                console.warn('[steam] daily board download failed', name, error);
                return empty;
            }
        },
        getBoard: async (boardId) => {
            // The demo reads no boards either: its own app has none, and the full game's are not its to show.
            if (!enabled) return null;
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
