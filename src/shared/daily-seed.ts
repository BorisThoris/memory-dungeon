import type { DailyDayPersisted, DailyRecordPersisted, RunState, SaveData } from './contracts';
import { hashStringToSeed } from './rng';
import { runNonNegativeInteger } from './run-number-guards';
import type { RunShareKey } from './run-share-key';
import { dailyModifierForDateKey, trialModifierCode, weeklyTrialModifiers, withTrialModifiers, type TrialModifier } from './trial-modifiers';

/**
 * Today's descent: a daily **seed**, never a mode (thesis Appendix C.7 and §95; the owner's ruling of
 * 2026-12-11 built it before the N11 playtest data). Everyone who starts it on one UTC day plays the
 * same board in the one mode, Classic, at the default setup. The design note is
 * `docs/product/DAILY_SEED_2026-12-11.md`.
 *
 * - **The day** is the UTC calendar day, written `YYYYMMDD` (`dailyDateKeyUtc`). A run keeps the day
 *   it started on: one begun at 23:59 and finished after midnight is still that day's.
 * - **The seed** is `hashStringToSeed('memory-dungeon:daily:v1:' + day)` (FNV-1a, 32 bits) folded into
 *   31 bits, the range `createNewRun` draws a random seed from. No network and no secret: every build
 *   knows every day's seed, which also means a player can know tomorrow's. The `v1` is there so a
 *   change to the derivation is a new string, never a quiet reinterpretation of an old day.
 * - **The run** is the share key `md1:classic:<rules>:<seed>`: today's rules, no bans, Depth 0, no camp.
 *   A shared seed plays the first omens and takes nothing from the profile (`runStartState.ts`), so the
 *   board, the schedule and the shelves are the same for everyone on one rules version.
 * - **One attempt counts per day**: the first one started. It is written to the save as it starts, so
 *   leaving it, closing the game or losing it all spend the day. Later starts play the same board and
 *   count nothing (`counted: false`). Local only: a player who wipes the save can try again.
 * - **The board** is a Steam leaderboard per day and rules version, `DAILY_<YYYYMMDD>_R<rules>`, created
 *   by the client on its first upload. The rules version is in the name because two builds on one day
 *   deal different games. Outside Steam the record stays on the device.
 * - **Assists** follow the global record's rule (`runAssist.ts`): a run with seen-card marks on is
 *   played and kept in the history as assisted, and does not post. Pacing (resolve delay, Echo) is the
 *   player's, as on the global record; the two shuffle settings that change the board or the score
 *   are pinned to their defaults for the daily.
 * - **No streak that breaks** (thesis §25.1.3): the record shows days played, the best day and the
 *   days in a row as an observation. Nothing is lost by missing a day, and no copy says so.
 */

export const DAILY_SEED_DERIVATION_PREFIX = 'memory-dungeon:daily:v1:';
/** The weekly trial's seed derivation (`weeklySeedForWeekKey`), the daily's with its own name. */
export const WEEKLY_SEED_DERIVATION_PREFIX = 'memory-dungeon:weekly:v1:';

/**
 * The first UTC day the daily carries a modifier of the day (`dailyModifierForDateKey`). Gated on a date so no day
 * already played changes: every day before it is dealt exactly as it was, and its board keeps its name.
 */
export const DAILY_MODIFIERS_FROM = '20261219';

/** Weeks kept in the weekly trial's history; the total keeps counting past it. */
export const WEEKLY_HISTORY_LIMIT = 60;

/** Days kept in the history; the totals keep counting past it. */
export const DAILY_HISTORY_LIMIT = 60;

const DATE_KEY_PATTERN = /^(\d{4})(\d{2})(\d{2})$/u;

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

/** The UTC calendar day of an instant, as `YYYYMMDD`. */
export const dailyDateKeyUtc = (nowMs: number): string => {
    const date = new Date(nowMs);
    return `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`;
};

/** Midnight UTC of a day key, or null when the key is not a real calendar day. */
export const dailyDateKeyToUtcMs = (key: string): number | null => {
    const match = DATE_KEY_PATTERN.exec(key);
    if (!match) return null;
    const [, y = '', m = '', d = ''] = match;
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
    return dailyDateKeyUtc(ms) === key ? ms : null;
};

export const isDailyDateKey = (value: unknown): value is string => typeof value === 'string' && dailyDateKeyToUtcMs(value) !== null;

/** The seed of a day: the same on every machine and in every time zone. */
export const dailySeedForDateKey = (key: string): number => {
    const seed = hashStringToSeed(`${DAILY_SEED_DERIVATION_PREFIX}${key}`) & 0x7fffffff;
    return seed === 0 ? 1 : seed;
};

/** The day's modifier (`trial-modifiers.ts`): one from `DAILY_MODIFIERS_FROM` on, none before it. */
export const dailyModifiers = (key: string): TrialModifier[] => (key >= DAILY_MODIFIERS_FROM && isDailyDateKey(key) ? [dailyModifierForDateKey(key)] : []);

/** The run a day deals, as a share key: Classic, the given rules, and the day's modifier from `DAILY_MODIFIERS_FROM` on. */
export const dailyShareKey = (key: string, rulesVersion: number): RunShareKey =>
    withTrialModifiers({ variant: 'classic', rulesVersion, seed: dailySeedForDateKey(key) }, dailyModifiers(key));

/**
 * The day's Steam board. One per day and rules version: two builds on one day deal different games. A day with a
 * modifier names it too (`_K2`), so a build from before the modifiers never posts a plain board beside it.
 */
export const dailyLeaderboardName = (key: string, rulesVersion: number): string => {
    const code = trialModifierCode(dailyModifiers(key));
    return `DAILY_${key}_R${Math.floor(rulesVersion)}${code ? `_${code}` : ''}`;
};

/*
 * The weekly trial: one seed per ISO week (UTC, weeks start on Monday, week 1 holds the year's first Thursday),
 * keyed `YYYYWww`, with a fixed set of two or three modifiers drawn by the week (`weeklyTrialModifiers`). It is
 * the daily's machinery with a week for a day: the same share key, the same first-attempt-counts record, the
 * same Steam board shape (`WEEKLY_<YYYYWww>_R<rules>_<modifiers>`).
 */
const WEEK_KEY_PATTERN = /^(\d{4})W(\d{2})$/u;
const DAY_MS = 86_400_000;

/** The ISO week (UTC) of an instant, as `YYYYWww`. */
export const weeklyWeekKeyUtc = (nowMs: number): string => {
    const date = new Date(nowMs);
    const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const weekday = (date.getUTCDay() + 6) % 7;
    const thursday = midnight + (3 - weekday) * DAY_MS;
    const year = new Date(thursday).getUTCFullYear();
    const week = 1 + Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY_MS / 7);
    return `${pad(year, 4)}W${pad(week, 2)}`;
};

/** Monday 00:00 UTC of a week key, or null when the key is not a real ISO week. */
export const weeklyWeekKeyToUtcMs = (key: string): number | null => {
    const match = WEEK_KEY_PATTERN.exec(key);
    if (!match) return null;
    const year = Number(match[1]);
    const week = Number(match[2]);
    const jan4 = Date.UTC(year, 0, 4);
    const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY_MS + (week - 1) * 7 * DAY_MS;
    return week >= 1 && weeklyWeekKeyUtc(monday) === key ? monday : null;
};

export const isWeeklyWeekKey = (value: unknown): value is string => typeof value === 'string' && weeklyWeekKeyToUtcMs(value) !== null;

/** The week's seed: the same on every machine and in every time zone. */
export const weeklySeedForWeekKey = (key: string): number => {
    const seed = hashStringToSeed(`${WEEKLY_SEED_DERIVATION_PREFIX}${key}`) & 0x7fffffff;
    return seed === 0 ? 1 : seed;
};

/** The run a week deals: Classic at the given rules with the week's modifiers. */
export const weeklyShareKey = (key: string, rulesVersion: number): RunShareKey =>
    withTrialModifiers({ variant: 'classic', rulesVersion, seed: weeklySeedForWeekKey(key) }, weeklyTrialModifiers(key));

/** The week's Steam board, named in the daily's style with the week's modifiers. */
export const weeklyLeaderboardName = (key: string, rulesVersion: number): string =>
    `WEEKLY_${key}_R${Math.floor(rulesVersion)}_${trialModifierCode(weeklyTrialModifiers(key))}`;

/** What a trial key names: a day (the daily) or an ISO week (the weekly trial). */
export type TrialPeriod = 'day' | 'week';

export const trialPeriodOf = (key: unknown): TrialPeriod | null => (isDailyDateKey(key) ? 'day' : isWeeklyWeekKey(key) ? 'week' : null);

export const isTrialKey = (value: unknown): value is string => trialPeriodOf(value) !== null;

/** A trial's modifiers, whichever period it is. */
export const trialModifiers = (key: string): TrialModifier[] =>
    trialPeriodOf(key) === 'week' ? weeklyTrialModifiers(key) : trialPeriodOf(key) === 'day' ? dailyModifiers(key) : [];

/** A trial's share key, whichever period it is. */
export const trialShareKey = (key: string, rulesVersion: number): RunShareKey =>
    trialPeriodOf(key) === 'week' ? weeklyShareKey(key, rulesVersion) : dailyShareKey(key, rulesVersion);

/** A trial's Steam board, whichever period it is. */
export const trialLeaderboardName = (key: string, rulesVersion: number): string =>
    trialPeriodOf(key) === 'week' ? weeklyLeaderboardName(key, rulesVersion) : dailyLeaderboardName(key, rulesVersion);

/** How many whole periods `later` is after `earlier` (days, or weeks); null unless both are keys of one period. */
export const trialPeriodsBetween = (earlier: string, later: string): number | null => {
    const period = trialPeriodOf(earlier);
    if (period === null || trialPeriodOf(later) !== period) return null;
    if (period === 'day') return dailyDaysBetween(earlier, later);
    const a = weeklyWeekKeyToUtcMs(earlier);
    const b = weeklyWeekKeyToUtcMs(later);
    return a === null || b === null ? null : Math.round((b - a) / (7 * DAY_MS));
};

/** How many whole days `later` is after `earlier`; null when either is not a day key. */
export const dailyDaysBetween = (earlier: string, later: string): number | null => {
    const a = dailyDateKeyToUtcMs(earlier);
    const b = dailyDateKeyToUtcMs(later);
    if (a === null || b === null) return null;
    return Math.round((b - a) / 86_400_000);
};

export const emptyDailyRecord = (): DailyRecordPersisted => ({ daysPlayed: 0, days: [] });

/**
 * A stored trial record read back whole: a damaged entry is dropped, one entry per period, newest last, the history
 * capped. The weekly trial's record has the daily's shape, its entries keyed by week (`dateKey` holds `YYYYWww`).
 */
const normalizeTrialRecord = (input: unknown, period: TrialPeriod): DailyRecordPersisted => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return emptyDailyRecord();
    const source = input as Record<string, unknown>;
    const limit = period === 'week' ? WEEKLY_HISTORY_LIMIT : DAILY_HISTORY_LIMIT;
    const byKey = new Map<string, DailyDayPersisted>();
    for (const raw of Array.isArray(source.days) ? source.days.slice(-limit * 2) : []) {
        const day = normalizeDay(raw, period);
        if (day && !byKey.has(day.dateKey)) byKey.set(day.dateKey, day);
    }
    const days = [...byKey.values()].sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0)).slice(-limit);
    return { daysPlayed: Math.max(runNonNegativeInteger(source.daysPlayed), days.length), days };
};

const normalizeDay = (input: unknown, period: TrialPeriod): DailyDayPersisted | null => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const source = input as Record<string, unknown>;
    if (trialPeriodOf(source.dateKey) !== period) return null;
    const rulesVersion = runNonNegativeInteger(source.rulesVersion);
    if (rulesVersion <= 0) return null;
    return {
        dateKey: source.dateKey as string,
        rulesVersion,
        score: runNonNegativeInteger(source.score),
        floor: runNonNegativeInteger(source.floor),
        ended: source.ended === true,
        ...(source.assisted === true ? { assisted: true } : {}),
        ...(runNonNegativeInteger(source.rank) > 0 ? { rank: runNonNegativeInteger(source.rank) } : {}),
        ...(source.wardenFelled === true ? { wardenFelled: true } : {})
    };
};

/** A stored daily record read back whole: a damaged day is dropped, one entry per day, newest last, the history capped. */
export const normalizeDailyRecord = (input: unknown): DailyRecordPersisted => normalizeTrialRecord(input, 'day');

/** The weekly trial's record read back whole, the daily's rules with a week for a day. */
export const normalizeWeeklyRecord = (input: unknown): DailyRecordPersisted => normalizeTrialRecord(input, 'week');

type TrialStats = Pick<SaveData, 'playerStats'>;

/** The record a trial key writes to: the daily's for a day, the weekly trial's for a week. */
const trialRecordOf = (save: TrialStats, key: string): DailyRecordPersisted =>
    trialPeriodOf(key) === 'week' ? normalizeWeeklyRecord(save.playerStats?.weeklyTrial) : normalizeDailyRecord(save.playerStats?.dailySeed);

/** Whether this profile has already started the trial's counted attempt (the day's, or the week's). */
export const dailyAttemptUsed = (save: TrialStats, key: string): boolean => trialRecordOf(save, key).days.some((day) => day.dateKey === key);

/** The trial's entry (the day's, or the week's), if the profile has one. */
export const dailyDayOf = (save: TrialStats, key: string): DailyDayPersisted | null =>
    trialRecordOf(save, key).days.find((day) => day.dateKey === key) ?? null;

const withTrialRecord = (save: SaveData, key: string, record: DailyRecordPersisted): SaveData => ({
    ...save,
    playerStats: {
        ...(save.playerStats ?? { bestFloorNoPowers: 0, encorePairKeysLastRun: [] }),
        ...(trialPeriodOf(key) === 'week' ? { weeklyTrial: record } : { dailySeed: record })
    }
});

const normalizeFor = (key: string, record: unknown): DailyRecordPersisted =>
    trialPeriodOf(key) === 'week' ? normalizeWeeklyRecord(record) : normalizeDailyRecord(record);

/**
 * The trial's attempt (the day's, or the week's), spent as it starts. A second call for the same key changes
 * nothing, so the first attempt is the one that counts however the player gets back to the menu.
 */
export const recordDailyAttemptStart = (save: SaveData, key: string, rulesVersion: number): SaveData => {
    if (trialPeriodOf(key) === null) return save;
    const before = trialRecordOf(save, key);
    if (before.days.some((day) => day.dateKey === key)) return save;
    const day: DailyDayPersisted = { dateKey: key, rulesVersion, score: 0, floor: 0, ended: false };
    return withTrialRecord(save, key, normalizeFor(key, { daysPlayed: before.daysPlayed + 1, days: [...before.days, day] }));
};

/** The counted attempt as it ended. Only the trial's own entry changes, and only once. */
export const recordDailyAttemptEnd = (
    save: SaveData,
    key: string,
    result: { score: number; floor: number; assisted: boolean; wardenFelled?: boolean }
): SaveData => {
    const before = trialRecordOf(save, key);
    const index = before.days.findIndex((day) => day.dateKey === key);
    const current = before.days[index];
    if (!current || current.ended) return save;
    const ended: DailyDayPersisted = {
        ...current,
        score: runNonNegativeInteger(result.score),
        floor: runNonNegativeInteger(result.floor),
        ended: true,
        ...(result.assisted ? { assisted: true } : {}),
        ...(result.wardenFelled ? { wardenFelled: true } : {})
    };
    const days = before.days.map((day, at) => (at === index ? ended : day));
    return withTrialRecord(save, key, { ...before, days });
};

/** The rank Steam gave the trial's upload, kept beside its entry. */
export const recordDailyRank = (save: SaveData, key: string, rank: number): SaveData => {
    const before = trialRecordOf(save, key);
    if (rank <= 0 || !before.days.some((day) => day.dateKey === key)) return save;
    return withTrialRecord(save, key, { ...before, days: before.days.map((day) => (day.dateKey === key ? { ...day, rank: Math.floor(rank) } : day)) });
};

export interface DailySummary {
    /** Days played (the daily), or weeks played (the weekly trial). */
    readonly daysPlayed: number;
    /** Consecutive periods up to this one or the last: an observation, never a penalty (thesis §25.1.3). */
    readonly daysInARow: number;
    readonly longestDaysInARow: number;
    readonly best: DailyDayPersisted | null;
    readonly today: DailyDayPersisted | null;
}

/** The record of the trial `todayKey` belongs to (a day: the daily; a week: the weekly trial), summed up. */
export const summarizeDailyRecord = (save: TrialStats, todayKey: string): DailySummary => {
    const { daysPlayed, days } = trialRecordOf(save, todayKey);
    let longest = 0;
    let run = 0;
    let previous: string | null = null;
    for (const day of days) {
        run = previous !== null && trialPeriodsBetween(previous, day.dateKey) === 1 ? run + 1 : 1;
        longest = Math.max(longest, run);
        previous = day.dateKey;
    }
    const last = days.at(-1);
    const gap = last ? trialPeriodsBetween(last.dateKey, todayKey) : null;
    const current = gap !== null && gap >= 0 && gap <= 1 ? run : 0;
    const best = days.filter((day) => day.ended && !day.assisted).reduce<DailyDayPersisted | null>(
        (top, day) => (top === null || day.score > top.score ? day : top),
        null
    );
    return { daysPlayed, daysInARow: current, longestDaysInARow: longest, best, today: days.find((day) => day.dateKey === todayKey) ?? null };
};

/** What a run knows of the trial it belongs to: its key (a day or a week) and whether it is the counted attempt. */
export type DailyRunMark = NonNullable<RunState['dailySeed']>;

/** Whether this run is a trial's counted attempt (the day's or the week's) and may write to its record and board. */
export const isCountedTrialRun = (run: Pick<RunState, 'dailySeed' | 'descentPace' | 'passAndPlay'>): boolean =>
    run.dailySeed?.counted === true && run.descentPace !== 'fast' && !run.passAndPlay;

/** Whether this run is the day's counted attempt: the daily's achievements read this, never a week's run. */
export const isCountedDailyRun = (run: Pick<RunState, 'dailySeed' | 'descentPace' | 'passAndPlay'>): boolean =>
    isCountedTrialRun(run) && trialPeriodOf(run.dailySeed?.dateKey) === 'day';

/** Whether this run is the week's counted attempt. */
export const isCountedWeeklyRun = (run: Pick<RunState, 'dailySeed' | 'descentPace' | 'passAndPlay'>): boolean =>
    isCountedTrialRun(run) && trialPeriodOf(run.dailySeed?.dateKey) === 'week';
