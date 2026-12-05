import type {
    PlaytestFloorAnswer,
    PlaytestPredictionPersisted,
    PlaytestRunAnswers
} from '../../shared/playtest-answers';
import {
    normalizePlaytestRunAnswers,
    withPlaytestFloorAnswer,
    withPlaytestPrediction
} from '../../shared/playtest-answers';
import type { PlayerStatsPersisted, RunState, SaveData } from '../../shared/contracts';
import { withoutAnswersPending } from '../../shared/playtest-run-log';
import { isRelicId } from '../../shared/run-relic-rules';

/**
 * The store's hooks into the self-guided playtest (`playtest-answers.ts`, ST-8): turning it on and off, keeping an R4
 * prediction, an R6 floor answer on the live run, and the R8 ratings and the ST-8 answer on the ended run's playtest
 * record (`playtest-run-log.ts`). Pure: each takes a save or a run and returns a new one; the screens decide when.
 */

const withPlayerStats = (save: SaveData, stats: (before: PlayerStatsPersisted) => PlayerStatsPersisted): SaveData => ({
    ...save,
    playerStats: stats({
        bestFloorNoPowers: save.playerStats?.bestFloorNoPowers ?? 0,
        encorePairKeysLastRun: save.playerStats?.encorePairKeysLastRun ?? [],
        ...save.playerStats
    })
});

/**
 * The save in the playtest from `nowMs`. The URL asks for it on every boot, so a profile already in it keeps its
 * first `sinceMs` and comes back as the same object (nothing to write).
 */
export const withPlaytestModeOn = (save: SaveData, nowMs: number = Date.now()): SaveData =>
    save.playerStats?.playtestMode
        ? save
        : withPlayerStats(save, (stats) => ({ ...stats, playtestMode: { sinceMs: Math.max(0, nowMs) } }));

/** The save out of the playtest ("End playtest"). The answers stay: they are the report. Unchanged when already out. */
export const withPlaytestModeOff = (save: SaveData): SaveData => {
    if (!save.playerStats?.playtestMode) return save;
    return withPlayerStats(save, (stats) => {
        const next = { ...stats };
        delete next.playtestMode;
        return next;
    });
};

/** The save with one more R4 prediction; a relic already predicted keeps its first answer. */
export const withPlaytestPredictionSaved = (save: SaveData, prediction: PlaytestPredictionPersisted): SaveData =>
    withPlayerStats(save, (stats) => ({ ...stats, playtestPredictions: withPlaytestPrediction(stats.playtestPredictions ?? [], prediction) }));

/** The run with the R6 answer for one floor clear; a second answer for the same floor replaces the first. */
export const withPlaytestFloorAnswerOnRun = (run: RunState, answer: PlaytestFloorAnswer): RunState => ({
    ...run,
    playtestFloorAnswers: withPlaytestFloorAnswer(run.playtestFloorAnswers ?? [], answer)
});

/**
 * The save with the R8 ratings and the ST-8 answer on the playtest record of the run that ended at `endedAtMs` (the
 * instant `withPlaytestRun` wrote it with), beside that run's R6 answers. Asked after the player has moved on, so the
 * record may be gone (a test-pace run is not recorded; a run fell off the cap): the save then comes back unchanged.
 * Ratings replace any given before; a missing `builtAround` keeps the one given before. The record no longer owes its
 * questions (`answersPending` cleared), and an earlier skip is forgotten.
 */
export const withPlaytestRunEndAnswers = (
    save: SaveData,
    endedAtMs: number,
    { ratings, builtAround }: { ratings: PlaytestRunAnswers['ratings']; builtAround?: PlaytestRunAnswers['builtAround'] }
): SaveData => {
    const runs = save.playerStats?.playtestRuns ?? [];
    const index = runs.findIndex((record) => record.endedAtMs === endedAtMs);
    if (index < 0) return save;
    const record = runs[index]!;
    const fresh = normalizePlaytestRunAnswers({ floors: [], ratings, ...(builtAround ? { builtAround } : {}) }, isRelicId)!;
    const kept = fresh.builtAround ?? record.answers?.builtAround;
    const answers: PlaytestRunAnswers = {
        floors: record.answers?.floors ?? [],
        ratings: fresh.ratings,
        ...(kept ? { builtAround: kept } : {})
    };
    const nextRuns = runs.map((entry, at) => (at === index ? { ...withoutAnswersPending(entry), answers } : entry));
    return withPlayerStats(save, (stats) => ({ ...stats, playtestRuns: nextRuns }));
};

/**
 * The save with the run that ended at `endedAtMs` marked as having had its R8 and ST-8 questions skipped: they are no
 * longer owed, and the report says "skipped" rather than "not asked yet". Its R6 answers stay. A record already
 * answered keeps its answers; a missing record leaves the save unchanged.
 */
export const withPlaytestRunEndSkipped = (save: SaveData, endedAtMs: number): SaveData => {
    const runs = save.playerStats?.playtestRuns ?? [];
    const index = runs.findIndex((record) => record.endedAtMs === endedAtMs);
    if (index < 0) return save;
    const record = runs[index]!;
    const answered = (record.answers?.ratings.length ?? 0) > 0 || record.answers?.builtAround !== undefined;
    if (answered && record.answersPending !== true) return save;
    const answers: PlaytestRunAnswers = answered
        ? record.answers!
        : { floors: record.answers?.floors ?? [], ratings: [], runEndSkipped: true };
    const nextRuns = runs.map((entry, at) => (at === index ? { ...withoutAnswersPending(entry), answers } : entry));
    return withPlayerStats(save, (stats) => ({ ...stats, playtestRuns: nextRuns }));
};
