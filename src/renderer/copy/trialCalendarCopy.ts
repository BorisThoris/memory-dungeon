import { getActiveLocale, plural, tr } from '../../shared/i18n';
import type { DailyDayPersisted } from '../../shared/contracts';
import { dailyDateKeyToUtcMs, type DailySummary } from '../../shared/daily-seed';
import { trialPeriodEndMs, type TrialCalendarDay, type TrialCalendarWeek, type TrialStanding } from '../../shared/trial-calendar';
import { trialModifiersLine } from '../../shared/trial-modifiers';
import { weekRangeLabel } from './trialsCopy';

/**
 * What the trials' calendar says (`trial-calendar.ts`, `TrialCalendarSheet.tsx`) and the boards' provisional line
 * (`DailyBoard.tsx`). The daily's voice: factual, never loss-framed (thesis §25.1.3): a day not played is "not
 * played", never "missed", and the place line names when the period closes rather than counting down to it.
 */

const score = (value: number): string => value.toLocaleString('en');

const intlLocale = (): string => {
    const locale = getActiveLocale();
    return locale === 'en-XA' ? 'en' : locale;
};

const formatUtc = (ms: number, options: Intl.DateTimeFormatOptions, fallback: string): string => {
    try {
        return new Intl.DateTimeFormat(intlLocale(), { ...options, timeZone: 'UTC' }).format(ms);
    } catch {
        return fallback;
    }
};

/** A day in full, for its accessible label and the detail line: "Thursday, 24 December 2026". */
export const calendarDayLabel = (dateKey: string): string => {
    const ms = dailyDateKeyToUtcMs(dateKey);
    return ms === null ? dateKey : formatUtc(ms, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, dateKey);
};

/** A month's heading: "December 2026". */
export const calendarMonthLabel = (year: number, month: number): string =>
    formatUtc(Date.UTC(year, month - 1, 1), { month: 'long', year: 'numeric' }, `${year}-${String(month).padStart(2, '0')}`);

/** The weekday heads, Monday first, short ("Mon"), and in full for a screen reader. */
export const calendarWeekdays = (): { short: string; long: string }[] =>
    Array.from({ length: 7 }, (_, index) => {
        // 5 January 1970 was a Monday.
        const ms = Date.UTC(1970, 0, 5 + index);
        return { short: formatUtc(ms, { weekday: 'short' }, String(index + 1)), long: formatUtc(ms, { weekday: 'long' }, String(index + 1)) };
    });

/** When a trial's period closes, in UTC: "25 December, 00:00 UTC" (a day), "Monday, 28 December, 00:00 UTC" (a week). */
export const trialClosesLabel = (key: string): string => {
    const end = trialPeriodEndMs(key);
    if (end === null) return key;
    const week = key.includes('W');
    const when = formatUtc(end, { ...(week ? { weekday: 'long' as const } : {}), day: 'numeric', month: 'long' }, new Date(end).toISOString().slice(0, 10));
    const time = formatUtc(end, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, '00:00');
    return `${when}, ${time} UTC`;
};

/** What an entry's attempt came to, in a few words. */
const entryResult = (entry: DailyDayPersisted, current: boolean): string => {
    if (!entry.ended) return current ? tr.s('started, not finished yet') : tr.s('left unfinished');
    const parts = [tr`floor ${entry.floor}`, tr`${score(entry.score)} score`];
    if (entry.wardenFelled) parts.push(tr.s('the Warden fell'));
    if (entry.assisted) parts.push(tr.s('with seen marks on'));
    return parts.join(', ');
};

/**
 * A stored place as the calendar reads it. The save keeps the rank the run was given when it posted, always while its
 * period was open, so after the period it is the place when posted, never a final standing (the board may have moved).
 */
const placeLine = (rank: number, standing: TrialStanding, key: string): string =>
    standing === 'provisional' ? tr`Place ${score(rank)}, provisional until ${trialClosesLabel(key)}` : tr`Place ${score(rank)} when posted`;

export const TRIAL_CALENDAR_COPY = {
    open: (): string => tr.s('Calendar'),
    openAria: (): string => tr.s('Open the calendar of past trials'),
    title: (): string => tr.s('Past trials'),
    subtitle: (): string => tr.s('Days and weeks in UTC, as the trials are dealt. A day not played costs nothing.'),
    tabsLabel: (): string => tr.s('Daily or weekly'),
    tabDays: (): string => tr.s('Days'),
    tabWeeks: (): string => tr.s('Weeks'),
    gridLabel: (): string => tr.s("Today's descent, the last 60 days"),
    weeksLabel: (): string => tr.s('The weekly trial, week by week'),
    close: (): string => tr.s('Close'),
    /** The line over the grid: days played, the days in a row and the longest run, as an observation. */
    streakLine: (summary: DailySummary, playedInWindow: number): string => {
        const played = plural(playedInWindow, { one: '{0} of the last 60 days played', other: '{0} of the last 60 days played' });
        const inARow = summary.daysInARow >= 1 ? ` · ${plural(summary.daysInARow, { one: '{0} day in a row', other: '{0} days in a row' })}` : '';
        const longest = summary.longestDaysInARow >= 2 && summary.longestDaysInARow > summary.daysInARow ? ` · ${tr`longest run ${summary.longestDaysInARow}`}` : '';
        return `${played}${inARow}${longest}`;
    },
    weeksLine: (summary: DailySummary): string => {
        const played = plural(summary.daysPlayed, { one: '{0} week played', other: '{0} weeks played' });
        const inARow = summary.daysInARow >= 2 ? ` · ${plural(summary.daysInARow, { one: '{0} week in a row', other: '{0} weeks in a row' })}` : '';
        return `${played}${inARow}`;
    },
    legendPlayed: (): string => tr.s('Played'),
    legendUnfinished: (): string => tr.s('Left unfinished'),
    legendWarden: (): string => tr.s('The Warden fell'),
    legendToday: (): string => tr.s('Today'),
    /** A day's accessible name: the date, then how it went, the modifier and the place. */
    dayAria: (day: TrialCalendarDay): string => {
        const parts = [calendarDayLabel(day.dateKey)];
        if (day.isToday) parts.push(tr.s('today'));
        parts.push(day.entry ? entryResult(day.entry, day.isToday) : tr.s('not played'));
        if (day.modifiers.length > 0) parts.push(tr`modifier: ${trialModifiersLine(day.modifiers)}`);
        if (day.entry?.rank) parts.push(placeLine(day.entry.rank, day.standing, day.dateKey));
        return parts.join('. ');
    },
    /** The detail under the grid for the day in focus. */
    dayHeading: (day: TrialCalendarDay): string => (day.isToday ? tr`${calendarDayLabel(day.dateKey)} (today)` : calendarDayLabel(day.dateKey)),
    dayResult: (day: TrialCalendarDay): string => (day.entry ? entryResult(day.entry, day.isToday) : day.isToday ? tr.s('Not played yet') : tr.s('Not played')),
    dayModifier: (day: TrialCalendarDay): string =>
        day.modifiers.length > 0 ? tr`Modifier: ${trialModifiersLine(day.modifiers)}` : tr.s('No modifier: a plain Classic board'),
    place: (entry: DailyDayPersisted | null, standing: TrialStanding, key: string): string | null => (entry?.rank ? placeLine(entry.rank, standing, key) : null),
    /** A week's row in the list. */
    weekHeading: (week: TrialCalendarWeek): string =>
        week.isThisWeek ? tr`${weekRangeLabel(week.weekKey)} (this week)` : weekRangeLabel(week.weekKey),
    weekResult: (week: TrialCalendarWeek): string =>
        week.entry ? entryResult(week.entry, week.isThisWeek) : week.isThisWeek ? tr.s('Not played yet') : tr.s('Not played'),
    weekModifiers: (week: TrialCalendarWeek): string => tr`Modifiers: ${trialModifiersLine(week.modifiers)}`,
    /** The trial boards (`DailyBoard.tsx`): the player's place still moves until the period closes. */
    boardProvisional: (key: string): string => tr`Provisional until ${trialClosesLabel(key)}`,
    boardFinal: (): string => tr.s('Final: the period has closed')
} as const;
