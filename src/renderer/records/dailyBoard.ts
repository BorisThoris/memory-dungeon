import type { DesktopApi, SteamDailyBoardView, SteamLeaderboardRow } from '../../shared/contracts';
import { trialCopyFor } from '../copy/trialsCopy';
import { STEAM_LEADERBOARD_COPY as STEAM } from '../copy/screenCopy';

/**
 * Today's descent's board as the game shows it (`DailyBoard.tsx`): reading it over the desktop bridge and
 * turning its rows into lines. The board itself is the day's Steam leaderboard (`DAILY_<YYYYMMDD>_R<rules>`,
 * read in `src/main/steam-leaderboards.ts`); outside Steam the bridge answers null and the game says the
 * board is on Steam, quietly.
 */

export type DailyBoardTab = 'world' | 'friends';

/**
 * Asks the bridge for a day's board. Null when there is no Steam (the browser fallback), in the demo
 * (which never reads a board), and when the bridge throws or rejects: the board is a side channel.
 */
export const readDailyBoard = async (
    bridge: Pick<DesktopApi, 'getDailyLeaderboard'> | Partial<Pick<DesktopApi, 'getDailyLeaderboard'>>,
    dateKey: string,
    rulesVersion: number,
    demo: boolean
): Promise<SteamDailyBoardView | null> => {
    if (demo) return null;
    try {
        const view = await bridge.getDailyLeaderboard?.(dateKey, rulesVersion);
        // A board for another day or rules version (a stale answer) is not today's.
        if (!view || view.dateKey !== dateKey || view.rulesVersion !== rulesVersion) return null;
        return view;
    } catch {
        return null;
    }
};

export interface DailyBoardLine {
    readonly key: string;
    readonly rank: string;
    /** The rank read aloud ("Position 3"). */
    readonly rankLabel: string;
    readonly name: string;
    readonly score: string;
    readonly isPlayer: boolean;
}

export interface DailyBoardDisplay {
    readonly lines: readonly DailyBoardLine[];
    /** The player's own row under the top five, when they rank below it (World only). */
    readonly own: DailyBoardLine | null;
    /** "Your place today: 12 of 340"; null before the player has posted the day. */
    readonly place: string | null;
    /** What an empty tab says instead of rows. */
    readonly empty: string | null;
}

const number = (value: number): string => value.toLocaleString('en');

const lineOf = (row: SteamLeaderboardRow): DailyBoardLine => ({
    key: `${row.rank}:${row.name}:${row.isPlayer ? 'self' : 'other'}`,
    rank: number(row.rank),
    rankLabel: STEAM.rankOf(number(row.rank)),
    name: row.isPlayer ? STEAM.you : row.name || STEAM.unnamed,
    score: number(row.score),
    isPlayer: row.isPlayer
});

export const dailyBoardDisplay = (view: SteamDailyBoardView, tab: DailyBoardTab): DailyBoardDisplay => {
    const DAILY_SEED_COPY = trialCopyFor(view.dateKey);
    const rows = tab === 'world' ? view.world : view.friends;
    const lines = rows.map(lineOf);
    const ownShown = rows.some((row) => row.isPlayer);
    const own = tab === 'world' && view.player && !ownShown && view.player.rank > 0 ? lineOf(view.player) : null;
    const place = view.player && view.player.rank > 0 ? DAILY_SEED_COPY.boardPlace(view.player.rank, view.entries) : null;
    const empty = lines.length > 0 ? null : tab === 'world' ? DAILY_SEED_COPY.boardEmpty() : DAILY_SEED_COPY.boardFriendsEmpty();
    return { lines, own, place, empty };
};
