import type { DailyDayPersisted, DailyRecordPersisted, RunState, SaveData } from './contracts';
import { hashStringToSeed } from './rng';
import { runNonNegativeInteger } from './run-number-guards';
import type { RunShareKey } from './run-share-key';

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

/** The run a day deals, as a share key: Classic, the given rules, nothing else. */
export const dailyShareKey = (key: string, rulesVersion: number): RunShareKey => ({
    variant: 'classic',
    rulesVersion,
    seed: dailySeedForDateKey(key)
});

/** The day's Steam board. One per day and rules version: two builds on one day deal different games. */
export const dailyLeaderboardName = (key: string, rulesVersion: number): string => `DAILY_${key}_R${Math.floor(rulesVersion)}`;

/** How many whole days `later` is after `earlier`; null when either is not a day key. */
export const dailyDaysBetween = (earlier: string, later: string): number | null => {
    const a = dailyDateKeyToUtcMs(earlier);
    const b = dailyDateKeyToUtcMs(later);
    if (a === null || b === null) return null;
    return Math.round((b - a) / 86_400_000);
};

export const emptyDailyRecord = (): DailyRecordPersisted => ({ daysPlayed: 0, days: [] });

const normalizeDay = (input: unknown): DailyDayPersisted | null => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const source = input as Record<string, unknown>;
    if (!isDailyDateKey(source.dateKey)) return null;
    const rulesVersion = runNonNegativeInteger(source.rulesVersion);
    if (rulesVersion <= 0) return null;
    return {
        dateKey: source.dateKey,
        rulesVersion,
        score: runNonNegativeInteger(source.score),
        floor: runNonNegativeInteger(source.floor),
        ended: source.ended === true,
        ...(source.assisted === true ? { assisted: true } : {}),
        ...(runNonNegativeInteger(source.rank) > 0 ? { rank: runNonNegativeInteger(source.rank) } : {})
    };
};

/** A stored record read back whole: a damaged day is dropped, one entry per day, newest last, the history capped. */
export const normalizeDailyRecord = (input: unknown): DailyRecordPersisted => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return emptyDailyRecord();
    const source = input as Record<string, unknown>;
    const byDay = new Map<string, DailyDayPersisted>();
    for (const raw of Array.isArray(source.days) ? source.days.slice(-DAILY_HISTORY_LIMIT * 2) : []) {
        const day = normalizeDay(raw);
        if (day && !byDay.has(day.dateKey)) byDay.set(day.dateKey, day);
    }
    const days = [...byDay.values()].sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0)).slice(-DAILY_HISTORY_LIMIT);
    return { daysPlayed: Math.max(runNonNegativeInteger(source.daysPlayed), days.length), days };
};

const dailyRecordOf = (save: Pick<SaveData, 'playerStats'>): DailyRecordPersisted => normalizeDailyRecord(save.playerStats?.dailySeed);

/** Whether this profile has already started the day's counted attempt. */
export const dailyAttemptUsed = (save: Pick<SaveData, 'playerStats'>, key: string): boolean =>
    dailyRecordOf(save).days.some((day) => day.dateKey === key);

/** The day's entry, if the profile has one. */
export const dailyDayOf = (save: Pick<SaveData, 'playerStats'>, key: string): DailyDayPersisted | null =>
    dailyRecordOf(save).days.find((day) => day.dateKey === key) ?? null;

const withDailyRecord = (save: SaveData, daily: DailyRecordPersisted): SaveData => ({
    ...save,
    playerStats: { ...(save.playerStats ?? { bestFloorNoPowers: 0, encorePairKeysLastRun: [] }), dailySeed: daily }
});

/**
 * The day's attempt, spent as it starts. A second call for the same day changes nothing, so the first
 * attempt is the one that counts however the player gets back to the menu.
 */
export const recordDailyAttemptStart = (save: SaveData, key: string, rulesVersion: number): SaveData => {
    const before = dailyRecordOf(save);
    if (before.days.some((day) => day.dateKey === key)) return save;
    const day: DailyDayPersisted = { dateKey: key, rulesVersion, score: 0, floor: 0, ended: false };
    return withDailyRecord(save, normalizeDailyRecord({ daysPlayed: before.daysPlayed + 1, days: [...before.days, day] }));
};

/** The counted attempt as it ended. Only the day's own entry changes, and only once. */
export const recordDailyAttemptEnd = (
    save: SaveData,
    key: string,
    result: { score: number; floor: number; assisted: boolean }
): SaveData => {
    const before = dailyRecordOf(save);
    const index = before.days.findIndex((day) => day.dateKey === key);
    const current = before.days[index];
    if (!current || current.ended) return save;
    const ended: DailyDayPersisted = {
        ...current,
        score: runNonNegativeInteger(result.score),
        floor: runNonNegativeInteger(result.floor),
        ended: true,
        ...(result.assisted ? { assisted: true } : {})
    };
    const days = before.days.map((day, at) => (at === index ? ended : day));
    return withDailyRecord(save, { ...before, days });
};

/** The rank Steam gave the day's upload, kept beside the day. */
export const recordDailyRank = (save: SaveData, key: string, rank: number): SaveData => {
    const before = dailyRecordOf(save);
    if (rank <= 0 || !before.days.some((day) => day.dateKey === key)) return save;
    return withDailyRecord(save, { ...before, days: before.days.map((day) => (day.dateKey === key ? { ...day, rank: Math.floor(rank) } : day)) });
};

export interface DailySummary {
    readonly daysPlayed: number;
    /** Consecutive days up to today or yesterday: an observation, never a penalty (thesis §25.1.3). */
    readonly daysInARow: number;
    readonly longestDaysInARow: number;
    readonly best: DailyDayPersisted | null;
    readonly today: DailyDayPersisted | null;
}

export const summarizeDailyRecord = (save: Pick<SaveData, 'playerStats'>, todayKey: string): DailySummary => {
    const { daysPlayed, days } = dailyRecordOf(save);
    let longest = 0;
    let run = 0;
    let previous: string | null = null;
    for (const day of days) {
        run = previous !== null && dailyDaysBetween(previous, day.dateKey) === 1 ? run + 1 : 1;
        longest = Math.max(longest, run);
        previous = day.dateKey;
    }
    const last = days.at(-1);
    const gap = last ? dailyDaysBetween(last.dateKey, todayKey) : null;
    const current = gap !== null && gap >= 0 && gap <= 1 ? run : 0;
    const best = days.filter((day) => day.ended && !day.assisted).reduce<DailyDayPersisted | null>(
        (top, day) => (top === null || day.score > top.score ? day : top),
        null
    );
    return { daysPlayed, daysInARow: current, longestDaysInARow: longest, best, today: days.find((day) => day.dateKey === todayKey) ?? null };
};

/** What a run knows of the day it belongs to. */
export type DailyRunMark = NonNullable<RunState['dailySeed']>;

/** Whether this run is the day's counted attempt and may write to the day's record. */
export const isCountedDailyRun = (run: Pick<RunState, 'dailySeed' | 'descentPace' | 'passAndPlay'>): boolean =>
    run.dailySeed?.counted === true && run.descentPace !== 'fast' && !run.passAndPlay;
