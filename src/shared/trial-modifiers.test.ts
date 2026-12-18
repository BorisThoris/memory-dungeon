import { describe, expect, it } from 'vitest';
import { GAME_RULES_VERSION, type SaveData } from './contracts';
import {
    DAILY_MODIFIERS_FROM,
    dailyAttemptUsed,
    dailyLeaderboardName,
    dailyModifiers,
    dailyShareKey,
    dailySeedForDateKey,
    isCountedDailyRun,
    isCountedWeeklyRun,
    isWeeklyWeekKey,
    recordDailyAttemptEnd,
    recordDailyAttemptStart,
    summarizeDailyRecord,
    trialPeriodsBetween,
    weeklyLeaderboardName,
    weeklySeedForWeekKey,
    weeklyShareKey,
    weeklyWeekKeyToUtcMs,
    weeklyWeekKeyUtc
} from './daily-seed';
import { DAILY_MODIFIER_POOL, trialModifierCode, weeklyTrialModifiers } from './trial-modifiers';
import { createRunFromShareKey } from './run-from-share-key';
import { encodeRunShareKey, parseRunShareKey } from './run-share-key';
import { createDefaultSaveData, normalizeSaveData } from './save-data';
import { normalizeSteamDailyRun, steamDailyDayOpen } from './steam-leaderboards';
import { recordDescent } from './descent-record';

const save = (): SaveData => createDefaultSaveData();
const WEEK_MS = 7 * 86_400_000;

describe('the ISO week', () => {
    it('keys the week by ISO 8601 in UTC: Monday starts it, the year is its Thursday’s', () => {
        expect(weeklyWeekKeyUtc(Date.parse('2026-12-14T00:00:00Z'))).toBe('2026W51');
        expect(weeklyWeekKeyUtc(Date.parse('2026-12-20T23:59:59Z'))).toBe('2026W51');
        expect(weeklyWeekKeyUtc(Date.parse('2026-12-21T00:00:00Z'))).toBe('2026W52');
        // 2027-01-01 is a Friday: it belongs to 2026's last week (2026 has 53).
        expect(weeklyWeekKeyUtc(Date.parse('2027-01-01T12:00:00Z'))).toBe('2026W53');
        expect(weeklyWeekKeyUtc(Date.parse('2027-01-04T00:00:00Z'))).toBe('2027W01');
        // One instant in three zones is one week.
        expect(weeklyWeekKeyUtc(Date.parse('2026-12-20T19:00:00-05:00'))).toBe('2026W52');
    });

    it('reads only real weeks, and a week key round-trips through its Monday', () => {
        expect(isWeeklyWeekKey('2026W53')).toBe(true);
        expect(isWeeklyWeekKey('2027W53')).toBe(false);
        expect(isWeeklyWeekKey('2026W00')).toBe(false);
        expect(isWeeklyWeekKey('20261214')).toBe(false);
        expect(weeklyWeekKeyToUtcMs('2026W51')).toBe(Date.UTC(2026, 11, 14));
        const start = weeklyWeekKeyToUtcMs('2026W51')!;
        const keys = Array.from({ length: 260 }, (_, index) => weeklyWeekKeyUtc(start + index * WEEK_MS));
        expect(new Set(keys).size).toBe(260);
        for (const key of keys) expect(weeklyWeekKeyUtc(weeklyWeekKeyToUtcMs(key)!)).toBe(key);
        expect(trialPeriodsBetween('2026W52', '2027W01')).toBe(2);
    });

    it('has one seed a week, distinct from the week before and from the daily of its Monday', () => {
        const seeds = new Set(Array.from({ length: 104 }, (_, index) => weeklySeedForWeekKey(weeklyWeekKeyUtc(Date.UTC(2027, 0, 4) + index * WEEK_MS))));
        expect(seeds.size).toBe(104);
        expect(weeklySeedForWeekKey('2026W51')).not.toBe(dailySeedForDateKey('20261214'));
    });
});

describe('the week’s modifiers', () => {
    it('draws two or three a week: a kit, one rule piece, and sometimes a Depth no deeper than 3', () => {
        const start = weeklyWeekKeyToUtcMs('2026W51')!;
        const counts = new Set<number>();
        for (let index = 0; index < 104; index += 1) {
            const set = weeklyTrialModifiers(weeklyWeekKeyUtc(start + index * WEEK_MS));
            counts.add(set.length);
            expect(set[0]?.kind).toBe('kit');
            expect(['wild', 'vow']).toContain(set[1]?.kind);
            const depth = set[2];
            if (depth) expect(depth.kind === 'depth' && depth.depth >= 1 && depth.depth <= 3).toBe(true);
        }
        expect([...counts].sort()).toEqual([2, 3]);
    });

    it('is a share key: the week’s run carries its set, and a pasted key replays the same board', () => {
        // Pinned: a change to the draw must be a new `v` string, never a quiet reshuffle of old weeks.
        expect(weeklyTrialModifiers('2026W52')).toEqual([{ kind: 'kit', kit: 'seer' }, { kind: 'vow', vow: 'pin_vow' }, { kind: 'depth', depth: 3 }]);
        const key = weeklyShareKey('2026W52', GAME_RULES_VERSION);
        expect(key).toMatchObject({ variant: 'pin_vow', startingKit: 'seer', depth: 3, seed: weeklySeedForWeekKey('2026W52') });
        const run = createRunFromShareKey(key, 0);
        expect(run.startingKit).toBe('seer');
        expect(run.depth).toBe(3);
        const pasted = createRunFromShareKey(parseRunShareKey(encodeRunShareKey(key))!, 0);
        expect(pasted.board?.tiles.map((tile) => tile.pairKey)).toEqual(run.board?.tiles.map((tile) => tile.pairKey));
        expect(weeklyLeaderboardName('2026W52', 127)).toBe('WEEKLY_2026W52_R127_K0PD3');
    });
});

describe('the daily’s modifier of the day', () => {
    it('leaves every day before 2026-12-19 exactly as it was: seed, key and board', () => {
        expect(DAILY_MODIFIERS_FROM).toBe('20261219');
        expect(dailyModifiers('20261218')).toEqual([]);
        expect(dailyShareKey('20261218', GAME_RULES_VERSION)).toEqual({ variant: 'classic', rulesVersion: GAME_RULES_VERSION, seed: dailySeedForDateKey('20261218') });
        expect(dailyLeaderboardName('20261218', 127)).toBe('DAILY_20261218_R127');
    });

    it('gives each day from then one modifier from the pool, named on its board, the seed unchanged', () => {
        const seen = new Set<string>();
        for (let day = 0; day < 120; day += 1) {
            const key = new Date(Date.UTC(2026, 11, 19 + day)).toISOString().slice(0, 10).replaceAll('-', '');
            const [modifier, ...rest] = dailyModifiers(key);
            expect(rest).toEqual([]);
            expect(modifier).toBeDefined();
            seen.add(trialModifierCode([modifier!]));
            expect(dailyShareKey(key, GAME_RULES_VERSION).seed).toBe(dailySeedForDateKey(key));
            expect(dailyLeaderboardName(key, 127)).toBe(`DAILY_${key}_R127_${trialModifierCode([modifier!])}`);
        }
        expect(seen.size).toBe(DAILY_MODIFIER_POOL.length);
    });
});

describe('the week’s record', () => {
    it('is the daily’s machinery with a week for a day: its own record, first attempt counts, the Warden kept', () => {
        let data = recordDailyAttemptStart(save(), '2026W51', 127);
        expect(dailyAttemptUsed(data, '2026W51')).toBe(true);
        expect(dailyAttemptUsed(data, '20261214')).toBe(false);
        expect(data.playerStats?.dailySeed).toBeUndefined();
        data = recordDailyAttemptEnd(data, '2026W51', { score: 900, floor: 40, assisted: false, wardenFelled: true });
        expect(recordDailyAttemptEnd(data, '2026W51', { score: 99_999, floor: 41, assisted: false })).toBe(data);
        const reloaded = normalizeSaveData(JSON.parse(JSON.stringify(data)) as SaveData);
        expect(reloaded.playerStats?.weeklyTrial).toEqual({ daysPlayed: 1, days: [{ dateKey: '2026W51', rulesVersion: 127, score: 900, floor: 40, ended: true, wardenFelled: true }] });
        data = recordDailyAttemptStart(reloaded, '2026W52', 127);
        const summary = summarizeDailyRecord(data, '2026W52');
        expect(summary).toMatchObject({ daysPlayed: 2, daysInARow: 2, best: { dateKey: '2026W51', score: 900 } });
    });

    it('counts the week’s run for the week, never for the daily’s achievements', () => {
        const run = { dailySeed: { dateKey: '2026W51', counted: true } };
        expect(isCountedWeeklyRun(run)).toBe(true);
        expect(isCountedDailyRun(run)).toBe(false);
    });

    it('posts a week only this week or the last, and takes only real keys from the renderer', () => {
        const now = Date.parse('2026-12-21T10:00:00Z');
        expect(steamDailyDayOpen('2026W52', now)).toBe(true);
        expect(steamDailyDayOpen('2026W51', now)).toBe(true);
        expect(steamDailyDayOpen('2026W50', now)).toBe(false);
        expect(steamDailyDayOpen('2026W53', now)).toBe(false);
        const flags = { runKey: 'x', score: 5, floor: 2, testPace: false, sharedTable: false, practiceMode: false, assisted: false, debugUsed: false, achievementsEnabled: true };
        expect(normalizeSteamDailyRun({ ...flags, dateKey: '2026W52', rulesVersion: 127 })?.dateKey).toBe('2026W52');
        expect(normalizeSteamDailyRun({ ...flags, dateKey: '2026W99', rulesVersion: 127 })).toBeNull();
    });

    it('opens one Depth past the profile’s ladder at most when a trial’s Warden falls', () => {
        const run = { ...createRunFromShareKey(weeklyShareKey('2026W52', GAME_RULES_VERSION), 0), runEndReason: 'warden_cleared' as const, dailySeed: { dateKey: '2026W52', counted: true } };
        expect(recordDescent(save(), run).playerStats?.descent?.bestDepth).toBe(1);
        // A plain shared key keeps the ladder's old rule.
        expect(recordDescent(save(), { ...run, dailySeed: null }).playerStats?.descent?.bestDepth).toBe(4);
    });
});
