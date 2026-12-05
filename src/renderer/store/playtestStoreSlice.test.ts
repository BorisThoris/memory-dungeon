import { describe, expect, it } from 'vitest';
import type { RelicId, RunState, SaveData } from '../../shared/contracts';
import { createNewRun } from '../../shared/game-core';
import { createDefaultSaveData, normalizeSaveData } from '../../shared/save-data';
import { withPlaytestModeOff, withPlaytestModeOn, withPlaytestRunEndAnswers, withPlaytestRunEndSkipped } from './playtestAnswerHooks';
import { playtestPendingRunEndAsk, playtestRunEndAskAfterLeaving } from './playtestStoreSlice';
import { withPlaytestRun } from './replayRecordHooks';

const endedRun = (runSeed: number, relics: RelicId[]): RunState => ({
    ...createNewRun(0, { runSeed, gameMode: 'endless' }),
    relics,
    status: 'gameOver',
    runEndReason: 'quit'
});

/** A save after a JSON round trip through the loader: what the next boot reads. */
const reload = (save: SaveData): SaveData => normalizeSaveData(JSON.parse(JSON.stringify(save)));

const atMenu = { run: null, view: 'menu', playtestLastRunEnd: null, playtestRunEndAsk: null } as const;

/** Run-end questions a reload or a closed tab left owed are asked at the next menu (ST-8). */
describe('playtestPendingRunEndAsk', () => {
    const on = withPlaytestModeOn(createDefaultSaveData(), 500);
    const reloaded = reload(withPlaytestRun(on, endedRun(7, ['tallow_candle']), 1_000));

    it('reload on the results screen, then the boot asks the questions', () => {
        expect(reloaded.playerStats?.playtestRuns?.at(-1)?.answersPending).toBe(true);
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: reloaded })).toEqual({
            playtestRunEndAsk: { endedAtMs: 1_000, relicIds: ['tallow_candle'] }
        });
    });

    it('never asks mid-run, over the results screen, over another ask, or with the playtest off', () => {
        const ask = { endedAtMs: 1_000, relicIds: ['tallow_candle' as const] };
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: reloaded, view: 'gameOver' })).toBeNull();
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: reloaded, view: 'playing' })).toBeNull();
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: reloaded, run: endedRun(9, []) })).toBeNull();
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: reloaded, playtestLastRunEnd: ask })).toBeNull();
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: reloaded, playtestRunEndAsk: ask })).toBeNull();
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: withPlaytestModeOff(reloaded) })).toBeNull();
    });

    it('answered or skipped, the record no longer owes them and nothing is asked', () => {
        const skipped = withPlaytestRunEndSkipped(reloaded, 1_000);
        const answered = withPlaytestRunEndAnswers(reloaded, 1_000, { ratings: [{ id: 'tallow_candle', fun: 4, power: null }] });
        for (const save of [skipped, answered]) {
            expect('answersPending' in save.playerStats!.playtestRuns!.at(-1)!).toBe(false);
            expect(playtestPendingRunEndAsk({ ...atMenu, saveData: reload(save) })).toBeNull();
        }
        expect(skipped.playerStats!.playtestRuns!.at(-1)!.answers).toEqual({ floors: [], ratings: [], runEndSkipped: true });
    });

    it('asks only the newest record: a later run with no relic leaves the older one unasked', () => {
        const later = reload(withPlaytestRun(reloaded, endedRun(8, []), 2_000));
        expect(later.playerStats!.playtestRuns!.map((record) => record.answersPending === true)).toEqual([true, false]);
        expect(playtestPendingRunEndAsk({ ...atMenu, saveData: later })).toBeNull();
    });

    it('a run that ends with the playtest off owes nothing', () => {
        const off = withPlaytestRun(createDefaultSaveData(), endedRun(7, ['tallow_candle']), 1_000);
        expect('answersPending' in off.playerStats!.playtestRuns!.at(-1)!).toBe(false);
    });
});

/** The self-guided playtest's R8 and ST-8 questions wait for the player to leave the results screen (ST-8). */
describe('playtestRunEndAskAfterLeaving', () => {
    const ended = { endedAtMs: 1_000, relicIds: ['tallow_candle' as const] };
    const on = withPlaytestModeOn(createDefaultSaveData(), 500);

    it('does nothing when no counted run has just ended', () => {
        expect(playtestRunEndAskAfterLeaving({ saveData: on, playtestLastRunEnd: null })).toBeNull();
    });

    it('asks about the run that just ended while the playtest is on', () => {
        expect(playtestRunEndAskAfterLeaving({ saveData: on, playtestLastRunEnd: ended })).toEqual({ playtestLastRunEnd: null, playtestRunEndAsk: ended });
    });

    it('lets the run go unasked when the playtest is off or the run held no relic', () => {
        expect(playtestRunEndAskAfterLeaving({ saveData: createDefaultSaveData(), playtestLastRunEnd: ended })).toEqual({
            playtestLastRunEnd: null,
            playtestRunEndAsk: null
        });
        expect(playtestRunEndAskAfterLeaving({ saveData: on, playtestLastRunEnd: { endedAtMs: 1_000, relicIds: [] } })).toEqual({
            playtestLastRunEnd: null,
            playtestRunEndAsk: null
        });
    });
});
