/**
 * TEMP: replaced by the data agent's module at merge. Only the five names and signatures the UI calls, written over
 * loosely typed saves and runs so this branch compiles before the save fields exist in `contracts.ts`.
 */
import type { RelicId, RunState, SaveData } from '../../shared/contracts';
import {
    withPlaytestFloorAnswer,
    withPlaytestPrediction,
    type PlaytestFloorAnswer,
    type PlaytestPredictionPersisted,
    type PlaytestRunAnswers
} from '../../shared/playtest-answers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const stats = (save: SaveData): any => ({ bestFloorNoPowers: 0, encorePairKeysLastRun: [], ...(save.playerStats as any) });

export const withPlaytestModeOn = (save: SaveData, nowMs: number): SaveData =>
    ({ ...save, playerStats: { ...stats(save), playtestMode: { sinceMs: nowMs } } }) as SaveData;

export const withPlaytestModeOff = (save: SaveData): SaveData => {
    const { playtestMode: _off, ...rest } = stats(save);
    return { ...save, playerStats: rest } as SaveData;
};

export const withPlaytestPredictionSaved = (save: SaveData, prediction: PlaytestPredictionPersisted): SaveData =>
    ({ ...save, playerStats: { ...stats(save), playtestPredictions: withPlaytestPrediction(stats(save).playtestPredictions ?? [], prediction) } }) as SaveData;

export const withPlaytestRunEndAnswers = (
    save: SaveData,
    endedAtMs: number,
    answers: { ratings: PlaytestRunAnswers['ratings']; builtAround?: { id: RelicId | null; why: string } }
): SaveData => {
    const runs: any[] = stats(save).playtestRuns ?? [];
    return {
        ...save,
        playerStats: {
            ...stats(save),
            playtestRuns: runs.map((record) =>
                record.endedAtMs === endedAtMs
                    ? { ...record, answers: { floors: record.answers?.floors ?? [], ratings: answers.ratings, ...(answers.builtAround ? { builtAround: answers.builtAround } : {}) } }
                    : record
            )
        }
    } as SaveData;
};

export const withPlaytestFloorAnswerOnRun = (run: RunState, answer: PlaytestFloorAnswer): RunState =>
    ({ ...run, playtestFloorAnswers: withPlaytestFloorAnswer((run as any).playtestFloorAnswers ?? [], answer) }) as RunState;
