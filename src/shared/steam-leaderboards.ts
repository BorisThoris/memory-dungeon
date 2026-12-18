import type { SteamDailyRun, SteamLeaderboardId, SteamLeaderboardRow, SteamLeaderboardRun } from './contracts';
import { dailyDateKeyUtc, isTrialKey, trialPeriodOf, trialPeriodsBetween, weeklyWeekKeyUtc } from './daily-seed';

/**
 * Steam leaderboards (SR-B5): world and friends boards for the Steam build. The browser build keeps
 * its one Cloudflare record (`renderer/records/globalRecord.ts`).
 *
 * Each board needs a row on the Partner site (Stats & Achievements > Leaderboards) with exactly this
 * API name, sort and display type; `yarn steam:partner-config` prints the rows. Until a row exists
 * `findLeaderboard` answers null and the game skips that board quietly, as it does a missing stat.
 *
 * A later fixed board is one more entry here plus what it ranks in {@link steamLeaderboardScores}; the
 * adapter, the IPC and the printer all read this table. Today's descent is not in it: its boards are one
 * per day and rules version (`dailyLeaderboardName`), and the weekly trial's one per week (`weeklyLeaderboardName`), found or created by the client on the first upload,
 * so ordinary runs never post to them and the Partner site needs no row per day.
 */
export interface SteamLeaderboardDefinition {
    readonly id: SteamLeaderboardId;
    /** The Partner-site "Name" column, which the API looks the board up by. */
    readonly apiName: string;
    /** The Partner-site "Community Name": what the Steam community page shows. */
    readonly displayName: string;
    /** Higher is better on every board so far. */
    readonly sort: 'descending' | 'ascending';
    readonly display: 'numeric' | 'time_seconds' | 'time_milliseconds';
}

export const STEAM_LEADERBOARDS: readonly SteamLeaderboardDefinition[] = [
    { id: 'bestScore', apiName: 'LB_BEST_SCORE', displayName: 'Best score', sort: 'descending', display: 'numeric' },
    { id: 'deepestFloor', apiName: 'LB_DEEPEST_FLOOR', displayName: 'Deepest floor', sort: 'descending', display: 'numeric' }
];

export const STEAM_LEADERBOARD_BY_ID: { readonly [K in SteamLeaderboardId]: SteamLeaderboardDefinition } = Object.fromEntries(
    STEAM_LEADERBOARDS.map((board) => [board.id, board])
) as { [K in SteamLeaderboardId]: SteamLeaderboardDefinition };

export const isSteamLeaderboardId = (value: unknown): value is SteamLeaderboardId =>
    typeof value === 'string' && STEAM_LEADERBOARDS.some((board) => board.id === value);

/** Steam keeps scores as int32. */
const INT32_MAX = 2_147_483_647;
const wholeNonNegative = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), INT32_MAX) : 0;

/** Rows a board view holds per tab: enough to find yourself among friends, short enough for the menu. */
export const STEAM_LEADERBOARD_ROWS = 5;

/** Untrusted input from the renderer: a malformed flag reads as the disqualifying value. */
export const normalizeSteamLeaderboardRun = (value: unknown): SteamLeaderboardRun | null => {
    if (typeof value !== 'object' || value === null) return null;
    const record = value as Record<string, unknown>;
    if (typeof record.runKey !== 'string' || record.runKey.length === 0 || record.runKey.length > 120) return null;
    return {
        runKey: record.runKey,
        score: wholeNonNegative(record.score),
        floor: wholeNonNegative(record.floor),
        testPace: record.testPace !== false,
        sharedTable: record.sharedTable !== false,
        practiceMode: record.practiceMode !== false,
        assisted: record.assisted !== false,
        debugUsed: record.debugUsed !== false,
        achievementsEnabled: record.achievementsEnabled === true
    };
};

/**
 * Untrusted input from the renderer for today's descent (`daily-seed.ts`): the run's flags as above, plus a
 * real calendar day and a rules version. Anything else reads as nothing to upload.
 */
export const normalizeSteamDailyRun = (value: unknown): SteamDailyRun | null => {
    const run = normalizeSteamLeaderboardRun(value);
    if (!run) return null;
    const record = value as Record<string, unknown>;
    // A day (today's descent) or an ISO week (the weekly trial): the same board shape, one per period.
    if (!isTrialKey(record.dateKey)) return null;
    const rulesVersion = record.rulesVersion;
    if (typeof rulesVersion !== 'number' || !Number.isSafeInteger(rulesVersion) || rulesVersion <= 0) return null;
    return { ...run, dateKey: record.dateKey, rulesVersion };
};

/**
 * Untrusted input from the renderer asking for a day's board: a real calendar day and a rules version, or
 * nothing, so the renderer cannot have main look up any board name it likes.
 */
export const normalizeSteamDailyBoardRequest = (dateKey: unknown, rulesVersion: unknown): { dateKey: string; rulesVersion: number } | null => {
    if (!isTrialKey(dateKey)) return null;
    if (typeof rulesVersion !== 'number' || !Number.isSafeInteger(rulesVersion) || rulesVersion <= 0) return null;
    return { dateKey, rulesVersion };
};

/**
 * Whether main's clock allows a day's upload: today or yesterday (UTC), so a run finished just after
 * midnight still posts and a wrong clock cannot open a board for a day that has not come.
 */
export const steamDailyDayOpen = (dateKey: string, nowMs: number): boolean => {
    // A week key (the weekly trial) is open this week or the last, by the same rule.
    const today = trialPeriodOf(dateKey) === 'week' ? weeklyWeekKeyUtc(nowMs) : dailyDateKeyUtc(nowMs);
    const gap = trialPeriodsBetween(dateKey, today);
    return gap === 0 || gap === 1;
};

/**
 * Whether a run may rank. The intersection of the two gates the game already has: Steam stats skip a
 * shared table and test pace (they are not the profile's runs), and the global record skips practice,
 * a record-disqualifying assist and the debug tools. A run that turned achievements off (a demo, a
 * contract that disables them) does not rank either. Main enforces it; the demo build never uploads.
 */
export const steamLeaderboardRunEligible = (run: SteamLeaderboardRun): boolean =>
    !run.testPace &&
    !run.sharedTable &&
    !run.practiceMode &&
    !run.assisted &&
    !run.debugUsed &&
    run.achievementsEnabled &&
    run.score > 0;

/** What each board ranks for one run, and the other figure kept beside it as the entry's details. */
export const steamLeaderboardScores = (
    run: SteamLeaderboardRun
): ReadonlyArray<{ readonly board: SteamLeaderboardDefinition; readonly score: number; readonly details: number[] }> =>
    STEAM_LEADERBOARDS.map((board) => {
        switch (board.id) {
            case 'bestScore':
                return { board, score: run.score, details: [run.floor] };
            case 'deepestFloor':
                return { board, score: run.floor, details: [run.score] };
        }
    }).filter((entry) => entry.score > 0);

/** A board row as the renderer shows it; a name Steam has not resolved yet stays empty for the UI's fallback. */
export const steamLeaderboardRow = (rank: unknown, name: unknown, score: unknown, isPlayer: boolean): SteamLeaderboardRow => ({
    rank: wholeNonNegative(rank),
    name: typeof name === 'string' ? name.slice(0, 64) : '',
    score: wholeNonNegative(score),
    isPlayer
});
