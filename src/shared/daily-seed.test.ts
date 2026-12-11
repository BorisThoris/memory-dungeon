import { describe, expect, it } from 'vitest';
import { GAME_RULES_VERSION, type SaveData } from './contracts';
import {
    DAILY_HISTORY_LIMIT,
    dailyAttemptUsed,
    dailyDateKeyUtc,
    dailyDayOf,
    dailyLeaderboardName,
    dailySeedForDateKey,
    dailyShareKey,
    isCountedDailyRun,
    isDailyDateKey,
    normalizeDailyRecord,
    recordDailyAttemptEnd,
    recordDailyAttemptStart,
    recordDailyRank,
    summarizeDailyRecord
} from './daily-seed';
import { createRunFromShareKey } from './run-from-share-key';
import { encodeRunShareKey, parseRunShareKey } from './run-share-key';
import { createDefaultSaveData, normalizeSaveData } from './save-data';
import { normalizeSteamDailyRun, steamDailyDayOpen } from './steam-leaderboards';

const save = (): SaveData => createDefaultSaveData();

describe('the day and its seed', () => {
    it('keys the day by the UTC calendar, whatever the local zone says', () => {
        // One instant written in three zones is one day; the minute either side of UTC midnight is two.
        expect(dailyDateKeyUtc(Date.parse('2026-12-11T00:00:00Z'))).toBe('20261211');
        expect(dailyDateKeyUtc(Date.parse('2026-12-11T09:30:00+09:30'))).toBe('20261211');
        expect(dailyDateKeyUtc(Date.parse('2026-12-10T19:00:00-05:00'))).toBe('20261211');
        expect(dailyDateKeyUtc(Date.parse('2026-12-10T23:59:59Z'))).toBe('20261210');
        expect(dailyDateKeyUtc(Date.parse('2026-12-11T23:59:59.999Z'))).toBe('20261211');
        expect(dailyDateKeyUtc(Date.parse('2027-01-01T00:00:00Z'))).toBe('20270101');
    });

    it('derives one fixed seed per day: the same on every machine, different from the day before', () => {
        // Pinned: a change to the derivation must be a new `v` string, never a quiet reshuffle of old days.
        expect(dailySeedForDateKey('20261211')).toBe(dailySeedForDateKey('20261211'));
        expect(dailySeedForDateKey('20261211')).toBe(2_128_301_846);
        expect(dailySeedForDateKey('20261212')).not.toBe(dailySeedForDateKey('20261211'));
        const seeds = new Set(Array.from({ length: 366 }, (_, day) => dailySeedForDateKey(dailyDateKeyUtc(Date.UTC(2027, 0, 1 + day)))));
        expect(seeds.size).toBe(366);
        for (const seed of seeds) {
            expect(Number.isSafeInteger(seed) && seed > 0 && seed <= 0x7fffffff).toBe(true);
        }
    });

    it('reads only real calendar days', () => {
        expect(isDailyDateKey('20261211')).toBe(true);
        expect(isDailyDateKey('20240229')).toBe(true);
        expect(isDailyDateKey('20250229')).toBe(false);
        expect(isDailyDateKey('20261341')).toBe(false);
        expect(isDailyDateKey('2026-12-11')).toBe(false);
        expect(isDailyDateKey(20261211)).toBe(false);
    });

    it('is a Classic share key at today\'s rules, which any player can paste and replay as the same board', () => {
        const key = dailyShareKey('20261211', GAME_RULES_VERSION);
        expect(key).toEqual({ variant: 'classic', rulesVersion: GAME_RULES_VERSION, seed: dailySeedForDateKey('20261211') });
        const text = encodeRunShareKey(key);
        expect(text).toBe(`md1:classic:${GAME_RULES_VERSION}:${dailySeedForDateKey('20261211')}`);
        expect(parseRunShareKey(text)).toEqual(key);
        const daily = createRunFromShareKey(key, 0);
        const pasted = createRunFromShareKey(parseRunShareKey(text)!, 9_999);
        expect(pasted.board?.tiles.map((tile) => tile.pairKey)).toEqual(daily.board?.tiles.map((tile) => tile.pairKey));
        // A pasted key is never the day's attempt: only the menu's entry marks a run as the daily.
        expect(pasted.dailySeed ?? null).toBeNull();
    });

    it('names a board per day and rules version', () => {
        expect(dailyLeaderboardName('20261211', 123)).toBe('DAILY_20261211_R123');
        expect(dailyLeaderboardName('20261211', 124)).not.toBe(dailyLeaderboardName('20261211', 123));
    });
});

describe('one counted attempt a day', () => {
    it('spends the day as the attempt starts, and a second start the same day changes nothing', () => {
        const started = recordDailyAttemptStart(save(), '20261211', 123);
        expect(dailyAttemptUsed(started, '20261211')).toBe(true);
        expect(dailyAttemptUsed(started, '20261212')).toBe(false);
        expect(recordDailyAttemptStart(started, '20261211', 124)).toBe(started);
        expect(dailyDayOf(started, '20261211')).toEqual({ dateKey: '20261211', rulesVersion: 123, score: 0, floor: 0, ended: false });
    });

    it('keeps the first ending, so a replay of the board cannot rewrite the day', () => {
        const started = recordDailyAttemptStart(save(), '20261211', 123);
        const ended = recordDailyAttemptEnd(started, '20261211', { score: 4200, floor: 9, assisted: false });
        expect(dailyDayOf(ended, '20261211')).toMatchObject({ score: 4200, floor: 9, ended: true });
        expect(recordDailyAttemptEnd(ended, '20261211', { score: 99_999, floor: 40, assisted: false })).toBe(ended);
        // A day never started has nothing to end.
        expect(recordDailyAttemptEnd(save(), '20261211', { score: 1, floor: 1, assisted: false })).toEqual(save());
    });

    it('survives the save round trip, and a damaged day is dropped', () => {
        let data = recordDailyAttemptStart(save(), '20261210', 123);
        data = recordDailyAttemptEnd(data, '20261210', { score: 800, floor: 4, assisted: true });
        data = recordDailyRank(recordDailyAttemptStart(data, '20261211', 123), '20261211', 7);
        const reloaded = normalizeSaveData(JSON.parse(JSON.stringify(data)) as SaveData);
        expect(reloaded.playerStats?.dailySeed).toEqual(data.playerStats?.dailySeed);
        expect(dailyAttemptUsed(reloaded, '20261211')).toBe(true);
        expect(
            normalizeDailyRecord({
                daysPlayed: 'many',
                days: [{ dateKey: '20261399', rulesVersion: 1 }, { dateKey: '20261211' }, { dateKey: '20261211', rulesVersion: 123, score: -5 }, null]
            })
        ).toEqual({ daysPlayed: 1, days: [{ dateKey: '20261211', rulesVersion: 123, score: 0, floor: 0, ended: false }] });
    });

    it('keeps the last sixty days and keeps counting past them', () => {
        let data = save();
        for (let day = 0; day < DAILY_HISTORY_LIMIT + 5; day += 1) {
            data = recordDailyAttemptStart(data, dailyDateKeyUtc(Date.UTC(2026, 0, 1 + day)), 123);
        }
        expect(data.playerStats?.dailySeed?.days).toHaveLength(DAILY_HISTORY_LIMIT);
        expect(data.playerStats?.dailySeed?.daysPlayed).toBe(DAILY_HISTORY_LIMIT + 5);
    });

    it('counts only the marked, recorded attempt', () => {
        expect(isCountedDailyRun({ dailySeed: { dateKey: '20261211', counted: true } })).toBe(true);
        expect(isCountedDailyRun({ dailySeed: { dateKey: '20261211', counted: false } })).toBe(false);
        expect(isCountedDailyRun({ dailySeed: { dateKey: '20261211', counted: true }, descentPace: 'fast' })).toBe(false);
        expect(isCountedDailyRun({})).toBe(false);
    });
});

describe('the daily record (an observation, never a streak that breaks)', () => {
    const played = (keys: string[], scores: number[] = []): SaveData =>
        keys.reduce(
            (data, key, index) => recordDailyAttemptEnd(recordDailyAttemptStart(data, key, 123), key, { score: scores[index] ?? 100, floor: 3, assisted: false }),
            save()
        );

    it('counts the days in a row up to today or yesterday, and the longest run of days', () => {
        const data = played(['20261201', '20261202', '20261203', '20261209', '20261210'], [100, 900, 300, 200, 50]);
        expect(summarizeDailyRecord(data, '20261210')).toMatchObject({ daysPlayed: 5, daysInARow: 2, longestDaysInARow: 3 });
        expect(summarizeDailyRecord(data, '20261211').daysInARow).toBe(2);
        // Missing a day takes nothing away: the days played, the longest run and the best stay.
        expect(summarizeDailyRecord(data, '20261220')).toMatchObject({ daysPlayed: 5, daysInARow: 0, longestDaysInARow: 3 });
        expect(summarizeDailyRecord(data, '20261220').best).toMatchObject({ dateKey: '20261202', score: 900 });
    });

    it('leaves an assisted or unfinished day out of the best', () => {
        let data = recordDailyAttemptStart(save(), '20261210', 123);
        data = recordDailyAttemptEnd(data, '20261210', { score: 5000, floor: 9, assisted: true });
        data = recordDailyAttemptStart(data, '20261211', 123);
        expect(summarizeDailyRecord(data, '20261211')).toMatchObject({ best: null, today: { dateKey: '20261211', ended: false } });
    });
});

describe('the day\'s Steam board input', () => {
    it('reads only a real day and a rules version, and treats missing flags as disqualifying', () => {
        expect(normalizeSteamDailyRun({ runKey: 'k', score: 10, floor: 2, dateKey: '20261211', rulesVersion: 123 })).toMatchObject({
            dateKey: '20261211',
            rulesVersion: 123,
            assisted: true,
            achievementsEnabled: false
        });
        expect(normalizeSteamDailyRun({ runKey: 'k', score: 10, floor: 2, dateKey: '20261232', rulesVersion: 123 })).toBeNull();
        expect(normalizeSteamDailyRun({ runKey: 'k', score: 10, floor: 2, dateKey: '20261211', rulesVersion: 1.5 })).toBeNull();
        expect(normalizeSteamDailyRun({ score: 10, dateKey: '20261211', rulesVersion: 123 })).toBeNull();
    });

    it('opens a day\'s board on that day and the next, never before or long after', () => {
        const noon = Date.parse('2026-12-11T12:00:00Z');
        expect(steamDailyDayOpen('20261211', noon)).toBe(true);
        expect(steamDailyDayOpen('20261210', noon)).toBe(true);
        expect(steamDailyDayOpen('20261209', noon)).toBe(false);
        expect(steamDailyDayOpen('20261212', noon)).toBe(false);
    });
});
