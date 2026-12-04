import { describe, expect, it } from 'vitest';
import type { PlaytestRunRecordPersisted, RelicId, RunState, SaveData } from '../../shared/contracts';
import { createNewRun } from '../../shared/game-core';
import { createDefaultSaveData } from '../../shared/save-data';
import {
    withPlaytestFloorAnswerOnRun,
    withPlaytestModeOff,
    withPlaytestModeOn,
    withPlaytestPredictionSaved,
    withPlaytestRunEndAnswers
} from './playtestAnswerHooks';
import { withPlaytestRun } from './replayRecordHooks';

const record = (endedAtMs: number, extra: Partial<PlaytestRunRecordPersisted> = {}): PlaytestRunRecordPersisted => ({
    endedAtMs,
    rulesVersion: 116,
    floorsReached: 3,
    endReason: 'quit',
    relics: [],
    triggers: [],
    ...extra
});

const withRuns = (runs: PlaytestRunRecordPersisted[]): SaveData => {
    const save = createDefaultSaveData();
    return { ...save, playerStats: { bestFloorNoPowers: 0, encorePairKeysLastRun: [], ...save.playerStats, playtestRuns: runs } };
};

describe('the self-guided playtest save hooks', () => {
    it('turns the playtest on once: the boot that finds it on keeps its first instant and writes nothing', () => {
        const on = withPlaytestModeOn(createDefaultSaveData(), 1000);
        expect(on.playerStats?.playtestMode).toEqual({ sinceMs: 1000 });
        expect(withPlaytestModeOn(on, 5000)).toBe(on);
    });

    it('turns it off and keeps the answers; off again is no change', () => {
        const save = withPlaytestPredictionSaved(withPlaytestModeOn(createDefaultSaveData(), 1000), { id: 'tallow_candle', said: 'lights cards', floor: 3, atMs: 2 });
        const off = withPlaytestModeOff(save);
        expect('playtestMode' in off.playerStats!).toBe(false);
        expect(off.playerStats?.playtestPredictions).toHaveLength(1);
        expect(withPlaytestModeOff(off)).toBe(off);
    });

    it('keeps one R4 prediction per relic, the first answer, squashed', () => {
        let save = withPlaytestPredictionSaved(createDefaultSaveData(), { id: 'tallow_candle', said: '  lights   cards ', floor: 3, atMs: 1 });
        save = withPlaytestPredictionSaved(save, { id: 'tallow_candle', said: 'something else', floor: 6, atMs: 2 });
        save = withPlaytestPredictionSaved(save, { id: 'second_wind', said: '', floor: 6, atMs: 3, skipped: true });
        expect(save.playerStats?.playtestPredictions).toEqual([
            { id: 'tallow_candle', said: 'lights cards', floor: 3, atMs: 1 },
            { id: 'second_wind', said: '', floor: 6, atMs: 3, skipped: true }
        ]);
    });

    it('puts an R6 answer on the run without touching the old one; the same floor answered again replaces it', () => {
        const run: RunState = createNewRun(0, { runSeed: 5, gameMode: 'endless' });
        expect(run.playtestFloorAnswers).toBeUndefined();
        const once = withPlaytestFloorAnswerOnRun(run, { floor: 2, named: ['tallow_candle'], none: false });
        expect(run.playtestFloorAnswers).toBeUndefined();
        const twice = withPlaytestFloorAnswerOnRun(once, { floor: 2, named: [], none: true, said: 'nothing' });
        const thrice = withPlaytestFloorAnswerOnRun(twice, { floor: 3, named: ['second_wind'], none: false });
        expect(thrice.playtestFloorAnswers).toEqual([
            { floor: 2, named: [], none: true, said: 'nothing' },
            { floor: 3, named: ['second_wind'], none: false }
        ]);
    });

    it('the run end writes the run’s floor answers into its playtest record (withPlaytestRun)', () => {
        const run = withPlaytestFloorAnswerOnRun(
            { ...createNewRun(0, { runSeed: 7, gameMode: 'endless' }), relics: ['tallow_candle'] },
            { floor: 1, named: ['tallow_candle'], none: false }
        );
        const saved = withPlaytestRun(createDefaultSaveData(), { ...run, status: 'gameOver', runEndReason: 'quit' }, 42);
        expect(saved.playerStats?.playtestRuns?.at(-1)).toMatchObject({ endedAtMs: 42, answers: { floors: [{ floor: 1, named: ['tallow_candle'], none: false }], ratings: [] } });
    });

    it('a new run starts with no floor answers', () => {
        expect(createNewRun(0, { runSeed: 6, gameMode: 'endless' }).playtestFloorAnswers).toBeUndefined();
    });

    it('puts R8 and ST-8 on the run that ended at that instant, beside its floor answers, and nowhere else', () => {
        const floors = [{ floor: 2, named: ['tallow_candle' as RelicId], none: false }];
        const save = withRuns([record(10), record(20, { answers: { floors, ratings: [] } })]);
        const after = withPlaytestRunEndAnswers(save, 20, {
            ratings: [
                { id: 'tallow_candle', fun: 3.6, power: 2 },
                { id: 'second_wind', fun: 9, power: 2 },
                { id: 'not_a_relic' as RelicId, fun: 3, power: 3 }
            ],
            builtAround: { id: 'tallow_candle', why: 'took risks on big floors' }
        });
        const [first, second] = after.playerStats!.playtestRuns!;
        expect(first).toEqual(record(10));
        expect(second!.answers).toEqual({
            floors,
            ratings: [{ id: 'tallow_candle', fun: 4, power: 2 }],
            builtAround: { id: 'tallow_candle', why: 'took risks on big floors' }
        });
    });

    it('creates the answers on a run that had no floor answers', () => {
        const after = withPlaytestRunEndAnswers(withRuns([record(10)]), 10, { ratings: [], builtAround: { id: null, why: 'none really' } });
        expect(after.playerStats!.playtestRuns![0]!.answers).toEqual({ floors: [], ratings: [], builtAround: { id: null, why: 'none really' } });
    });

    it('leaves the save as it was when the run is not recorded (test pace, or fallen off the cap)', () => {
        const save = withRuns([record(10)]);
        expect(withPlaytestRunEndAnswers(save, 99, { ratings: [{ id: 'tallow_candle', fun: 5, power: 5 }] })).toBe(save);
        const none = createDefaultSaveData();
        expect(withPlaytestRunEndAnswers(none, 99, { ratings: [] })).toBe(none);
    });

    it('answered again: the ratings replace the old ones, a missing ST-8 answer keeps the old one', () => {
        let save = withPlaytestRunEndAnswers(withRuns([record(10)]), 10, {
            ratings: [{ id: 'tallow_candle', fun: 5, power: 4 }],
            builtAround: { id: 'tallow_candle', why: 'it helps' }
        });
        save = withPlaytestRunEndAnswers(save, 10, { ratings: [{ id: 'second_wind', fun: 3, power: 2 }] });
        expect(save.playerStats!.playtestRuns![0]!.answers).toEqual({
            floors: [],
            ratings: [{ id: 'second_wind', fun: 3, power: 2 }],
            builtAround: { id: 'tallow_candle', why: 'it helps' }
        });
    });
});
