import type { DailyDayPersisted, SaveData } from './contracts';
import {
    DAILY_HISTORY_LIMIT,
    WEEKLY_HISTORY_LIMIT,
    dailyDateKeyToUtcMs,
    dailyDateKeyUtc,
    dailyModifiers,
    normalizeDailyRecord,
    normalizeWeeklyRecord,
    summarizeDailyRecord,
    trialPeriodOf,
    weeklyWeekKeyToUtcMs,
    weeklyWeekKeyUtc,
    type DailySummary
} from './daily-seed';
import { weeklyTrialModifiers, type TrialModifier } from './trial-modifiers';

/**
 * The trials' calendar (`docs/product/COMPETITOR_REFRESH_2026-12-18.md`, gap 4): the daily's last sixty UTC days as month
 * grids and the weekly trial's weeks as a list, read off the records the save already keeps (`daily-seed.ts`). Nothing
 * here writes or changes a rule; it is how the Profile's calendar sheet and the trial boards read time.
 *
 * Every date is UTC, the calendar the seeds are keyed by: a player in UTC-8 sees the day turn at 16:00 local, as the
 * daily itself does. Weeks start on Monday (ISO), as the weekly trial's keys do.
 */

const DAY_MS = 86_400_000;

/** When a trial's period ends (the next UTC midnight for a day, the next Monday 00:00 UTC for a week); null for no key. */
export const trialPeriodEndMs = (key: string): number | null => {
    const period = trialPeriodOf(key);
    if (period === 'day') {
        const start = dailyDateKeyToUtcMs(key);
        return start === null ? null : start + DAY_MS;
    }
    if (period === 'week') {
        const start = weeklyWeekKeyToUtcMs(key);
        return start === null ? null : start + 7 * DAY_MS;
    }
    return null;
};

/** A place on a trial's board: still moving until its period ends (UTC), then final. */
export type TrialStanding = 'provisional' | 'final';

export const trialStanding = (key: string, nowMs: number): TrialStanding | null => {
    const end = trialPeriodEndMs(key);
    return end === null ? null : nowMs < end ? 'provisional' : 'final';
};

/** One day of the daily's window. */
export interface TrialCalendarDay {
    readonly dateKey: string;
    readonly dayOfMonth: number;
    /** 0 Monday to 6 Sunday. */
    readonly weekday: number;
    readonly isToday: boolean;
    /** The counted attempt, when the day was played. */
    readonly entry: DailyDayPersisted | null;
    /** The day's modifier: one from `DAILY_MODIFIERS_FROM` on, none before. */
    readonly modifiers: readonly TrialModifier[];
    /** How the day's place reads: provisional on today, final before. */
    readonly standing: TrialStanding;
}

/** A month's cell: a day of the window, or a date of the month outside it (before the window, or still to come). */
export interface TrialCalendarCell {
    readonly dateKey: string;
    readonly dayOfMonth: number;
    readonly day: TrialCalendarDay | null;
}

export interface TrialCalendarMonth {
    /** `YYYYMM`. */
    readonly monthKey: string;
    readonly year: number;
    /** 1 to 12. */
    readonly month: number;
    /**
     * Monday-first rows of seven, only the weeks holding a day of the window: `null` pads a row before the 1st and after the
     * month's last day; a date of a kept row outside the window is a cell with no day.
     */
    readonly weeks: readonly (readonly (TrialCalendarCell | null)[])[];
}

export interface DailyCalendar {
    readonly todayKey: string;
    /** The window: today and the days before it, `DAILY_HISTORY_LIMIT` in all, oldest first. */
    readonly days: readonly TrialCalendarDay[];
    /** The months the window touches, oldest first. */
    readonly months: readonly TrialCalendarMonth[];
    /** Days played (all time), the days in a row and the longest run of them: an observation, never a penalty. */
    readonly summary: DailySummary;
    /** Days of the window that were played. */
    readonly playedInWindow: number;
}

const monthKeyOf = (dateKey: string): string => dateKey.slice(0, 6);

/** The daily's calendar at an instant: the last sixty UTC days and the months they fall in. */
export const buildDailyCalendar = (save: Pick<SaveData, 'playerStats'>, nowMs: number): DailyCalendar => {
    const todayKey = dailyDateKeyUtc(nowMs);
    const todayMs = dailyDateKeyToUtcMs(todayKey) ?? nowMs;
    const record = normalizeDailyRecord(save.playerStats?.dailySeed);
    const entries = new Map(record.days.map((entry) => [entry.dateKey, entry]));
    const days: TrialCalendarDay[] = [];
    for (let back = DAILY_HISTORY_LIMIT - 1; back >= 0; back -= 1) {
        const ms = todayMs - back * DAY_MS;
        const dateKey = dailyDateKeyUtc(ms);
        const date = new Date(ms);
        days.push({
            dateKey,
            dayOfMonth: date.getUTCDate(),
            weekday: (date.getUTCDay() + 6) % 7,
            isToday: back === 0,
            entry: entries.get(dateKey) ?? null,
            modifiers: dailyModifiers(dateKey),
            standing: back === 0 ? 'provisional' : 'final'
        });
    }
    const byKey = new Map(days.map((day) => [day.dateKey, day]));
    const monthKeys = [...new Set(days.map((day) => monthKeyOf(day.dateKey)))];
    const months = monthKeys.map((monthKey): TrialCalendarMonth => {
        const year = Number(monthKey.slice(0, 4));
        const month = Number(monthKey.slice(4, 6));
        const first = Date.UTC(year, month - 1, 1);
        const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const cells: (TrialCalendarCell | null)[] = Array.from({ length: (new Date(first).getUTCDay() + 6) % 7 }, () => null);
        for (let dayOfMonth = 1; dayOfMonth <= length; dayOfMonth += 1) {
            const dateKey = dailyDateKeyUtc(Date.UTC(year, month - 1, dayOfMonth));
            cells.push({ dateKey, dayOfMonth, day: byKey.get(dateKey) ?? null });
        }
        while (cells.length % 7 !== 0) cells.push(null);
        // A week with no day of the window in it is left off: the first and last month show only the weeks the window reaches.
        const weeks = Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7)).filter((week) =>
            week.some((cell) => cell?.day)
        );
        return { monthKey, year, month, weeks };
    });
    return {
        todayKey,
        days,
        months,
        summary: summarizeDailyRecord(save, todayKey),
        playedInWindow: days.filter((day) => day.entry !== null).length
    };
};

/** One week of the weekly trial's list. */
export interface TrialCalendarWeek {
    readonly weekKey: string;
    /** Monday 00:00 UTC. */
    readonly startMs: number;
    readonly isThisWeek: boolean;
    readonly entry: DailyDayPersisted | null;
    readonly modifiers: readonly TrialModifier[];
    readonly standing: TrialStanding;
}

export interface WeeklyCalendar {
    readonly thisWeekKey: string;
    /** Newest first: this week, then every week back to the first one played (at most `WEEKLY_HISTORY_LIMIT`). */
    readonly weeks: readonly TrialCalendarWeek[];
    readonly summary: DailySummary;
}

/** The weekly trial's weeks at an instant: this week and each one back to the oldest the record keeps. */
export const buildWeeklyCalendar = (save: Pick<SaveData, 'playerStats'>, nowMs: number): WeeklyCalendar => {
    const thisWeekKey = weeklyWeekKeyUtc(nowMs);
    const thisMonday = weeklyWeekKeyToUtcMs(thisWeekKey) ?? nowMs;
    const record = normalizeWeeklyRecord(save.playerStats?.weeklyTrial);
    const entries = new Map(record.days.map((entry) => [entry.dateKey, entry]));
    const oldest = record.days[0] ? weeklyWeekKeyToUtcMs(record.days[0].dateKey) : null;
    const span = oldest === null || oldest > thisMonday ? 1 : Math.round((thisMonday - oldest) / (7 * DAY_MS)) + 1;
    const weeks: TrialCalendarWeek[] = [];
    for (let back = 0; back < Math.min(span, WEEKLY_HISTORY_LIMIT); back += 1) {
        const startMs = thisMonday - back * 7 * DAY_MS;
        const weekKey = weeklyWeekKeyUtc(startMs);
        weeks.push({
            weekKey,
            startMs,
            isThisWeek: back === 0,
            entry: entries.get(weekKey) ?? null,
            modifiers: weeklyTrialModifiers(weekKey),
            standing: back === 0 ? 'provisional' : 'final'
        });
    }
    return { thisWeekKey, weeks, summary: summarizeDailyRecord(save, thisWeekKey) };
};
