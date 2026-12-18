import { describe, expect, it } from 'vitest';
import type { DailyDayPersisted, SaveData } from './contracts';
import { DAILY_HISTORY_LIMIT, DAILY_MODIFIERS_FROM, WEEKLY_HISTORY_LIMIT } from './daily-seed';
import { buildDailyCalendar, buildWeeklyCalendar, trialPeriodEndMs, trialStanding } from './trial-calendar';
import { dailyModifierForDateKey, weeklyTrialModifiers } from './trial-modifiers';

const day = (dateKey: string, extra: Partial<DailyDayPersisted> = {}): DailyDayPersisted => ({
    dateKey,
    rulesVersion: 130,
    score: 1000,
    floor: 12,
    ended: true,
    ...extra
});

const saveWith = (days: DailyDayPersisted[], weeks: DailyDayPersisted[] = []): Pick<SaveData, 'playerStats'> => ({
    playerStats: {
        bestFloorNoPowers: 0,
        encorePairKeysLastRun: [],
        dailySeed: { daysPlayed: days.length, days },
        ...(weeks.length > 0 ? { weeklyTrial: { daysPlayed: weeks.length, days: weeks } } : {})
    }
});

const at = (iso: string): number => Date.parse(iso);

describe('the daily calendar', () => {
    it('holds exactly the last sixty UTC days, oldest first, today last', () => {
        const calendar = buildDailyCalendar(saveWith([]), at('2026-12-24T12:00:00Z'));
        expect(calendar.days).toHaveLength(DAILY_HISTORY_LIMIT);
        expect(calendar.todayKey).toBe('20261224');
        expect(calendar.days.at(-1)).toMatchObject({ dateKey: '20261224', isToday: true, standing: 'provisional' });
        expect(calendar.days[0]).toMatchObject({ dateKey: '20261026', isToday: false, standing: 'final' });
        expect(calendar.days.filter((entry) => entry.isToday)).toHaveLength(1);
    });

    it('leaves a day played before the window off the grid, and an unplayed day in it empty', () => {
        const calendar = buildDailyCalendar(saveWith([day('20261020'), day('20261026'), day('20261224', { ended: false, score: 0, floor: 0 })]), at('2026-12-24T08:00:00Z'));
        expect(calendar.days.some((entry) => entry.dateKey === '20261020')).toBe(false);
        expect(calendar.days[0]?.entry?.dateKey).toBe('20261026');
        expect(calendar.days.find((entry) => entry.dateKey === '20261101')?.entry).toBeNull();
        expect(calendar.playedInWindow).toBe(2);
        // Days played counts everything the record holds, the day before the window included.
        expect(calendar.summary.daysPlayed).toBe(3);
    });

    it('turns the day at UTC midnight, wherever the player is', () => {
        const before = buildDailyCalendar(saveWith([]), at('2026-12-24T23:59:59.999Z'));
        const after = buildDailyCalendar(saveWith([]), at('2026-12-25T00:00:00Z'));
        expect(before.todayKey).toBe('20261224');
        expect(after.todayKey).toBe('20261225');
        // 16:00 in UTC-8 on the 24th is already the 25th in UTC.
        expect(buildDailyCalendar(saveWith([]), at('2026-12-24T16:00:00-08:00')).todayKey).toBe('20261225');
        expect(after.days[0]?.dateKey).toBe('20261027');
    });

    it('carries the modifier of the day from 2026-12-19 on, and none before', () => {
        const calendar = buildDailyCalendar(saveWith([]), at('2026-12-24T12:00:00Z'));
        const eve = calendar.days.find((entry) => entry.dateKey === '20261218');
        const first = calendar.days.find((entry) => entry.dateKey === DAILY_MODIFIERS_FROM);
        expect(eve?.modifiers).toEqual([]);
        expect(first?.modifiers).toEqual([dailyModifierForDateKey(DAILY_MODIFIERS_FROM)]);
        expect(calendar.days.filter((entry) => entry.modifiers.length > 0).map((entry) => entry.dateKey)).toEqual([
            '20261219',
            '20261220',
            '20261221',
            '20261222',
            '20261223',
            '20261224'
        ]);
    });

    it('lays the window out as Monday-first month grids, with dates outside it present but empty', () => {
        const calendar = buildDailyCalendar(saveWith([day('20261201', { wardenFelled: true })]), at('2026-12-24T12:00:00Z'));
        expect(calendar.months.map((month) => month.monthKey)).toEqual(['202610', '202611', '202612']);
        const december = calendar.months[2]!;
        // 1 December 2026 is a Tuesday: one pad before it.
        expect(december.weeks[0]?.[0]).toBeNull();
        expect(december.weeks[0]?.[1]).toMatchObject({ dateKey: '20261201', dayOfMonth: 1 });
        expect(december.weeks[0]?.[1]?.day?.entry?.wardenFelled).toBe(true);
        // The 25th to the 27th are still to come: in today's week, not in the window; the week after is left off.
        const dates = december.weeks.flat().filter((cell) => cell !== null);
        expect(dates).toHaveLength(27);
        expect(dates.filter((cell) => cell.day === null).map((cell) => cell.dayOfMonth)).toEqual([25, 26, 27]);
        for (const month of calendar.months) for (const week of month.weeks) expect(week).toHaveLength(7);
        // October keeps only the week the window starts in: the 26th to the 31st, a pad for 1 November.
        expect(calendar.months[0]!.weeks).toHaveLength(1);
        expect(calendar.months[0]!.weeks[0]!.map((cell) => cell?.dayOfMonth ?? null)).toEqual([26, 27, 28, 29, 30, 31, null]);
        expect(calendar.months[1]!.weeks).toHaveLength(6);
    });

    it('reads the days in a row as an observation, up to today or yesterday', () => {
        const calendar = buildDailyCalendar(saveWith([day('20261220'), day('20261221'), day('20261222'), day('20261223')]), at('2026-12-24T12:00:00Z'));
        expect(calendar.summary.daysInARow).toBe(4);
        expect(calendar.summary.longestDaysInARow).toBe(4);
        const later = buildDailyCalendar(saveWith([day('20261220'), day('20261221')]), at('2026-12-24T12:00:00Z'));
        expect(later.summary.daysInARow).toBe(0);
        expect(later.summary.longestDaysInARow).toBe(2);
    });
});

describe('the weekly list', () => {
    it('lists this week first and every week back to the oldest played, gaps included', () => {
        const calendar = buildWeeklyCalendar(saveWith([], [day('2026W49', { rank: 7 }), day('2026W51', { wardenFelled: true })]), at('2026-12-24T12:00:00Z'));
        expect(calendar.thisWeekKey).toBe('2026W52');
        expect(calendar.weeks.map((week) => week.weekKey)).toEqual(['2026W52', '2026W51', '2026W50', '2026W49']);
        expect(calendar.weeks[0]).toMatchObject({ isThisWeek: true, entry: null, standing: 'provisional' });
        expect(calendar.weeks[1]?.entry?.wardenFelled).toBe(true);
        expect(calendar.weeks[2]?.entry).toBeNull();
        expect(calendar.weeks[3]).toMatchObject({ standing: 'final', entry: expect.objectContaining({ rank: 7 }) });
        expect(calendar.weeks[3]?.modifiers).toEqual(weeklyTrialModifiers('2026W49'));
    });

    it('is this week alone before any week is played, and never longer than the record keeps', () => {
        expect(buildWeeklyCalendar(saveWith([]), at('2026-12-24T12:00:00Z')).weeks.map((week) => week.weekKey)).toEqual(['2026W52']);
        const long = buildWeeklyCalendar(saveWith([], [day('2025W01')]), at('2026-12-24T12:00:00Z'));
        expect(long.weeks).toHaveLength(WEEKLY_HISTORY_LIMIT);
    });

    it('turns the week at Monday 00:00 UTC', () => {
        expect(buildWeeklyCalendar(saveWith([]), at('2026-12-27T23:59:59Z')).thisWeekKey).toBe('2026W52');
        expect(buildWeeklyCalendar(saveWith([]), at('2026-12-28T00:00:00Z')).thisWeekKey).toBe('2026W53');
    });
});

describe('a place on a trial board', () => {
    it('is provisional until the day ends at UTC midnight, then final', () => {
        expect(trialPeriodEndMs('20261224')).toBe(at('2026-12-25T00:00:00Z'));
        expect(trialStanding('20261224', at('2026-12-24T23:59:59.999Z'))).toBe('provisional');
        expect(trialStanding('20261224', at('2026-12-25T00:00:00Z'))).toBe('final');
    });

    it('is provisional until the week ends on Monday 00:00 UTC, then final', () => {
        expect(trialPeriodEndMs('2026W52')).toBe(at('2026-12-28T00:00:00Z'));
        expect(trialStanding('2026W52', at('2026-12-27T23:00:00Z'))).toBe('provisional');
        expect(trialStanding('2026W52', at('2026-12-28T00:00:00Z'))).toBe('final');
    });

    it('has no standing for a key that is no trial', () => {
        expect(trialPeriodEndMs('2026-12-24')).toBeNull();
        expect(trialStanding('nonsense', 0)).toBeNull();
    });
});
