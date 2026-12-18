import { getActiveLocale, plural, tr } from '../../shared/i18n';
import { trialPeriodOf, weeklyWeekKeyToUtcMs, type DailySummary } from '../../shared/daily-seed';
import { DAILY_SEED_COPY, dailyDateLabel } from './dailySeedCopy';

/**
 * What the game says about the weekly trial and the authored challenges (`daily-seed.ts`, `trial-modifiers.ts`,
 * `authored-challenges.ts`). The daily's voice: factual, never loss-framed (thesis §25.1.3 and .9), no countdown.
 */

const score = (value: number): string => value.toLocaleString('en');

/** The week as the player reads it: its Monday and Sunday, in the UTC calendar the seed is keyed by. */
export const weekRangeLabel = (weekKey: string): string => {
    const monday = weeklyWeekKeyToUtcMs(weekKey);
    if (monday === null) return weekKey;
    const locale = getActiveLocale();
    try {
        const format = new Intl.DateTimeFormat(locale === 'en-XA' ? 'en' : locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        return `${format.format(monday)} – ${format.format(monday + 6 * 86_400_000)}`;
    } catch {
        return weekKey;
    }
};

export const WEEKLY_TRIAL_COPY = {
    title: (): string => tr.s("This week's trial"),
    blurb: (): string => tr.s('One run for every player this week, with the same modifiers. Your first descent counts for the week; any after it plays the same run without counting.'),
    weekNote: (weekKey: string): string => `${weekRangeLabel(weekKey)} · UTC`,
    modifiersLabel: (): string => tr.s('Modifiers'),
    playedNote: (floor: number, total: number, ended: boolean): string =>
        ended ? tr`Counted: floor ${floor}, ${score(total)} score` : tr.s('Counted: the descent was left unfinished'),
    resultHeading: (weekKey: string): string => tr`This week's trial · ${weekRangeLabel(weekKey)}`,
    resultCounted: (): string => tr.s("This was the week's counted descent."),
    resultRank: (rank: number, entries: number): string =>
        entries > 0 ? tr`Ranked ${score(rank)} of ${score(entries)} on the week's Steam leaderboard.` : tr`Ranked ${score(rank)} on the week's Steam leaderboard.`,
    resultReplay: (): string => tr.s("Not counted for the week: this week's trial was already played."),
    resultLocal: (): string => DAILY_SEED_COPY.resultLocal(),
    resultAssisted: (): string => DAILY_SEED_COPY.resultAssisted(),
    boardLabel: (): string => tr.s("This week's leaderboard"),
    boardLoading: (): string => tr.s("Reading this week's leaderboard…"),
    boardOffSteam: (): string => tr.s("This week's leaderboard is on Steam."),
    boardEmpty: (): string => tr.s("No one has posted this week's trial yet."),
    boardFriendsEmpty: (): string => tr.s("None of your friends has posted this week's trial yet."),
    boardPlace: (rank: number, entries: number): string =>
        entries > 0 ? tr`Your place this week: ${score(rank)} of ${score(entries)}` : tr`Your place this week: ${score(rank)}`,
    /** The profile's line: weeks played and the best week's score. */
    profileLine: (summary: DailySummary): string => {
        const weeks = plural(summary.daysPlayed, { one: '{0} week played', other: '{0} weeks played' });
        const best = summary.best ? tr` · best ${score(summary.best.score)}` : '';
        const thisWeek = summary.today?.ended ? tr` · this week ${score(summary.today.score)}` : '';
        return tr`Weekly trial: ${weeks}${best}${thisWeek}`;
    }
} as const;

/** The daily's modifier of the day on its entry (from 2026-12-19 UTC). */
export const dailyModifierNote = (line: string): string => tr`Today: ${line}`;

/** The copy for a trial key, the day's or the week's: one shape, so the board and the results read either. */
export const trialCopyFor = (key: string) => (trialPeriodOf(key) === 'week' ? WEEKLY_TRIAL_COPY : DAILY_SEED_COPY);

/** A trial's results heading, the day's or the week's. */
export const trialResultHeading = (key: string): string =>
    trialPeriodOf(key) === 'week' ? WEEKLY_TRIAL_COPY.resultHeading(key) : DAILY_SEED_COPY.resultHeading(key);

/** The trial's name and date for the run details. */
export const trialRunLabel = (key: string): string =>
    trialPeriodOf(key) === 'week' ? `${WEEKLY_TRIAL_COPY.title()} · ${weekRangeLabel(key)}` : `${DAILY_SEED_COPY.title()} · ${dailyDateLabel(key)}`;

export const CHALLENGE_COPY = {
    title: (): string => tr.s('Challenges'),
    blurb: (): string => tr.s('Hand-made runs with a fixed setup on a fresh board. Fell the Warden to complete one; a few name a title.'),
    progress: (done: number, total: number): string => tr`${done} of ${total} completed`,
    open: (): string => tr.s('Open'),
    sheetSubtitle: (): string => tr.s('Fell the Warden under the setup to complete a challenge. Nothing here changes any other run.'),
    start: (): string => tr.s('Begin'),
    completed: (): string => tr.s('Completed'),
    reward: (title: string): string => tr`Title: ${title}`,
    close: (): string => tr.s('Close'),
    runLabel: (name: string): string => tr`Challenge: ${name}`,
    resultCompleted: (name: string): string => tr`Challenge completed: ${name}.`,
    resultOpen: (name: string): string => tr`Challenge: ${name}. Fell the Warden to complete it.`
} as const;
