import { getActiveLocale, plural, tr } from '../../shared/i18n';
import { dailyDateKeyToUtcMs, type DailySummary } from '../../shared/daily-seed';

/**
 * What the game says about today's descent (`daily-seed.ts`). Factual and never loss-framed (thesis
 * §25.1.3 and .9): the days in a row are shown as an observation, and no line says a day was missed.
 */

/** The day as the player reads it, in the UTC calendar the seed is keyed by. */
export const dailyDateLabel = (dateKey: string): string => {
    const ms = dailyDateKeyToUtcMs(dateKey);
    if (ms === null) return dateKey;
    const locale = getActiveLocale();
    try {
        return new Intl.DateTimeFormat(locale === 'en-XA' ? 'en' : locale, { day: 'numeric', month: 'long', timeZone: 'UTC', year: 'numeric' }).format(ms);
    } catch {
        return new Date(ms).toISOString().slice(0, 10);
    }
};

const score = (value: number): string => value.toLocaleString('en');

export const DAILY_SEED_COPY = {
    title: (): string => tr.s("Today's descent"),
    /** The line under the entry: what the day is, before it is played. */
    blurb: (): string => tr.s('One board for every player today, in the UTC day. Your first descent counts for the day; any after it plays the same board without counting.'),
    dateNote: (dateKey: string): string => `${dailyDateLabel(dateKey)} · UTC`,
    start: (): string => tr.s('Descend'),
    again: (): string => tr.s('Play it again'),
    /** The entry once the day's attempt is spent. */
    playedNote: (floor: number, total: number, ended: boolean): string =>
        ended ? tr`Counted: floor ${floor}, ${score(total)} score` : tr.s('Counted: the descent was left unfinished'),
    /** The results screen's heading line for any run on the day's seed. */
    resultHeading: (dateKey: string): string => tr`Today's descent · ${dailyDateLabel(dateKey)}`,
    resultCounted: (): string => tr.s("This was the day's counted descent."),
    resultRank: (rank: number, entries: number): string =>
        entries > 0 ? tr`Ranked ${score(rank)} of ${score(entries)} on the day's Steam leaderboard.` : tr`Ranked ${score(rank)} on the day's Steam leaderboard.`,
    resultLocal: (): string => tr.s('Kept in this profile.'),
    resultAssisted: (): string => tr.s('With seen marks on: kept in this profile, not posted to a leaderboard.'),
    resultReplay: (): string => tr.s("Not counted for the day: today's descent was already played."),
    /** Today's board in the game (`DailyBoard.tsx`): the day's top five, friends, and the player's place. */
    boardLabel: (): string => tr.s("Today's leaderboard"),
    boardLoading: (): string => tr.s("Reading today's leaderboard…"),
    /** Outside Steam (the browser, a phone, a machine without the client): said once, quietly, never as an error. */
    boardOffSteam: (): string => tr.s("Today's leaderboard is on Steam."),
    boardEmpty: (): string => tr.s("No one has posted today's descent yet."),
    boardFriendsEmpty: (): string => tr.s("None of your friends has posted today's descent yet."),
    boardPlace: (rank: number, entries: number): string =>
        entries > 0 ? tr`Your place today: ${score(rank)} of ${score(entries)}` : tr`Your place today: ${score(rank)}`,
    /** The profile's one line about the days played. */
    profileLine: (summary: DailySummary): string => {
        const days = plural(summary.daysPlayed, { one: '{0} day played', other: '{0} days played' });
        const best = summary.best ? tr` · best ${score(summary.best.score)}` : '';
        const inARow = summary.daysInARow >= 2 ? ` · ${plural(summary.daysInARow, { one: '{0} day in a row', other: '{0} days in a row' })}` : '';
        return tr`Today's descent: ${days}${best}${inARow}`;
    }
} as const;
