import { describe, expect, it } from 'vitest';
import type { RunState } from './contracts';
import { rollStoreStock } from './run-store-rules';
import { relicShelvedAt } from './relic-rework-rules';
import {
    applyFrenzyDialChain,
    clearedOnStreak,
    DIAL_MATCHES_PER_LIFE,
    DIAL_MAX_LIVES_FROM_112,
    GAMBLERS_PURSE_EXTRA_COST,
    GAMBLERS_PURSE_LIVES,
    gamblersPurseExtraCost,
    gamblersPurseHeldNextFloor,
    gamblersPurseWin,
    RELIC_STREAK_FROM,
    relicStreak,
    streakRelicOffered,
    tallowCandleMatchesFrom112
} from './relic-streak-rules';

const at112 = { runRulesVersion: RELIC_STREAK_FROM };
const at111 = { runRulesVersion: RELIC_STREAK_FROM - 1 };

describe('relics on a streak (rules 112)', () => {
    it('starts at rules 112', () => {
        expect(relicStreak(at111)).toBe(false);
        expect(relicStreak(at112)).toBe(true);
    });

    it('shelves the Gambler’s Purse only at a stop on a streak, and never before rules 112 (R10)', () => {
        const draws = (rulesVersion: number, onStreak: boolean): number => {
            let seen = 0;
            for (let seed = 1; seed <= 300; seed += 1) if (rollStoreStock(seed * 7_919, 3 * (1 + (seed % 13)), [], rulesVersion, onStreak).includes('gamblers_purse')) seen += 1;
            return seen;
        };
        expect(draws(RELIC_STREAK_FROM, true)).toBeGreaterThan(0);
        expect(draws(RELIC_STREAK_FROM, false)).toBe(0);
        expect(draws(RELIC_STREAK_FROM - 1, true)).toBe(0);
        expect(streakRelicOffered('gamblers_purse', RELIC_STREAK_FROM, false)).toBe(false);
        expect(streakRelicOffered('second_wind', RELIC_STREAK_FROM, false)).toBe(true);
    });

    it('draws a stop off a streak as rules 111 did, but for the Frenzy Dial, which every stop may shelve again', () => {
        for (let seed = 1; seed <= 60; seed += 1) {
            const floor = 3 * (1 + (seed % 4));
            const old = rollStoreStock(seed * 31, floor, [], RELIC_STREAK_FROM - 1);
            if (!old.includes('frenzy_dial') && relicShelvedAt('frenzy_dial', floor, RELIC_STREAK_FROM - 1)) expect(rollStoreStock(seed * 31, floor, [], RELIC_STREAK_FROM, false)).toEqual(old);
        }
        expect(relicShelvedAt('frenzy_dial', 3, RELIC_STREAK_FROM - 1)).toBe(false);
        expect(relicShelvedAt('frenzy_dial', 3, RELIC_STREAK_FROM)).toBe(true);
    });

    it('reads a streak off the clear: a floor cleared without a miss', () => {
        expect(clearedOnStreak({ lastLevelResult: { perfect: true } as RunState['lastLevelResult'] })).toBe(true);
        expect(clearedOnStreak({ lastLevelResult: { perfect: false } as RunState['lastLevelResult'] })).toBe(false);
        expect(clearedOnStreak({})).toBe(false);
    });

    it('lights one match fewer with the Tallow Candle at every rank', () => {
        expect([0, 1, 2, 3].map(tallowCandleMatchesFrom112)).toEqual([0, 3, 4, 5]);
    });

    it('holds a Dial life for every third match in a row, up to its most a floor, and nothing before rules 112', () => {
        const run: Partial<RunState> = { ...at112, relics: ['frenzy_dial'] };
        const one = applyFrenzyDialChain(DIAL_MATCHES_PER_LIFE - 1, DIAL_MATCHES_PER_LIFE, run);
        expect(one.relicLivesHeldThisFloor?.frenzy_dial).toBe(1);
        expect(one.relicTriggers?.at(-1)).toMatchObject({ id: 'frenzy_dial', effect: 'life', amount: 1 });
        const many = applyFrenzyDialChain(0, DIAL_MATCHES_PER_LIFE * 5, run);
        expect(many.relicLivesHeldThisFloor?.frenzy_dial).toBe(DIAL_MAX_LIVES_FROM_112);
        expect(applyFrenzyDialChain(0, DIAL_MATCHES_PER_LIFE * 5, many)).toBe(many);
        expect(applyFrenzyDialChain(0, DIAL_MATCHES_PER_LIFE, { ...at111, relics: ['frenzy_dial'] } as Partial<RunState>).relicLivesHeldThisFloor).toBeUndefined();
    });

    it('wins the Purse’s lives only on a clear at Sharp or better, and carries them to the next floor', () => {
        const run = { ...at112, relics: ['gamblers_purse' as const] };
        expect(gamblersPurseWin(run, 'sharp')).toBe(GAMBLERS_PURSE_LIVES);
        expect(gamblersPurseWin(run, 'fever')).toBe(GAMBLERS_PURSE_LIVES);
        expect(gamblersPurseWin(run, 'clean')).toBe(0);
        expect(gamblersPurseWin({ ...at111, relics: ['gamblers_purse'] }, 'fever')).toBe(0);
        expect(gamblersPurseHeldNextFloor({ ...run, lastLevelResult: { gamblersPurseLives: GAMBLERS_PURSE_LIVES } as RunState['lastLevelResult'] })).toEqual({ gamblers_purse: GAMBLERS_PURSE_LIVES });
        expect(gamblersPurseHeldNextFloor({ ...run, relics: [], lastLevelResult: { gamblersPurseLives: GAMBLERS_PURSE_LIVES } as RunState['lastLevelResult'] })).toEqual({});
    });

    it('charges a life more only for a miss made with the combo at Sharp or better', () => {
        const base = { ...at112, relics: ['gamblers_purse' as const], chunkPairsThisChain: 0, skipMomentumThisChain: 0, board: { pairCount: 8 } as RunState['board'] };
        const withStreak = (currentStreak: number) => ({ ...base, stats: { currentStreak } as RunState['stats'] });
        expect(gamblersPurseExtraCost(withStreak(5))).toBe(GAMBLERS_PURSE_EXTRA_COST);
        expect(gamblersPurseExtraCost(withStreak(4))).toBe(0);
        expect(gamblersPurseExtraCost({ ...withStreak(9), relics: [] })).toBe(0);
        expect(gamblersPurseExtraCost({ ...withStreak(9), ...at111 })).toBe(0);
    });
});
