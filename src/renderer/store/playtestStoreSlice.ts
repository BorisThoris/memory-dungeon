import type { RelicId, RunState, SaveData } from '../../shared/contracts';
import {
    shouldAskRunEndQuestions,
    type PlaytestFloorAnswer,
    type PlaytestPredictionPersisted,
    type PlaytestRunAnswers
} from '../../shared/playtest-answers';
import { runPersistenceInBackground } from './backgroundPersistence';
import {
    withPlaytestFloorAnswerOnRun,
    withPlaytestModeOff,
    withPlaytestModeOn,
    withPlaytestPredictionSaved,
    withPlaytestRunEndAnswers,
    withPlaytestRunEndSkipped
} from './playtestAnswerHooks';
import { isRelicId } from '../../shared/run-relic-rules';
import { playtestModeOn, type PlaytestRunEnd } from './playtestState';

/**
 * The store's part of the self-guided playtest (ST-8, `playtest-answers.ts`): turning the mode on and off, and keeping
 * each answer where the report reads it. The R8 and ST-8 questions wait for the player's own next step: the run's end
 * is held in `playtestLastRunEnd` while the results screen is up, and moves to `playtestRunEndAsk` only once Play
 * again, Rematch or the menu has been chosen (and the replay start recorded), so they never stand between a finished
 * run and the next one.
 */
export interface PlaytestStoreSlice {
    /** The newest counted run end, while its results screen is up; null once the player has moved on. */
    playtestLastRunEnd: PlaytestRunEnd | null;
    /** The run end whose R8 and ST-8 questions are showing now (over the menu, or before the next run's board). */
    playtestRunEndAsk: PlaytestRunEnd | null;
    /** True from the boot that turned the playtest on until its welcome is closed: the welcome shows once. */
    playtestWelcomeDue: boolean;
    dismissPlaytestWelcome: () => void;
    /** Turns the playtest on for this profile (and its welcome due); true when it was off before. */
    startPlaytest: () => boolean;
    /** Settings' "End playtest": the questions stop; the answers stay in the report. */
    endPlaytest: () => void;
    /** R4: one relic's prediction (or its skip), kept on the profile. */
    savePlaytestPrediction: (prediction: PlaytestPredictionPersisted) => void;
    /** R6: the answer after one floor clear, kept on the run and so on its playtest record. */
    answerPlaytestFloor: (answer: PlaytestFloorAnswer) => void;
    /** R8 and ST-8: the answers for `playtestRunEndAsk`, or null to skip; either way the questions close. */
    answerPlaytestRunEnd: (answers: { ratings: PlaytestRunAnswers['ratings']; builtAround?: { id: RelicId | null; why: string } } | null) => void;
}

interface PlaytestSliceState {
    saveData: SaveData;
    run: RunState | null;
    playtestLastRunEnd: PlaytestRunEnd | null;
    playtestRunEndAsk: PlaytestRunEnd | null;
    playtestWelcomeDue: boolean;
}

interface PlaytestSliceDeps<S extends PlaytestSliceState> {
    get: () => S;
    set: (patch: Partial<S>) => void;
    persistSaveData: (save: SaveData) => Promise<unknown>;
}

export const createPlaytestStoreSlice = <S extends PlaytestSliceState>({ get, set, persistSaveData }: PlaytestSliceDeps<S>): PlaytestStoreSlice => {
    const commit = (next: SaveData): void => {
        set({ saveData: next } as Partial<S>);
        runPersistenceInBackground(() => persistSaveData(next));
    };
    return {
        playtestLastRunEnd: null,
        playtestRunEndAsk: null,
        playtestWelcomeDue: false,
        dismissPlaytestWelcome: () => set({ playtestWelcomeDue: false } as Partial<S>),
        startPlaytest: () => {
            const { saveData } = get();
            if (playtestModeOn(saveData)) return false;
            commit(withPlaytestModeOn(saveData, Date.now()));
            set({ playtestWelcomeDue: true } as Partial<S>);
            return true;
        },
        endPlaytest: () => {
            const { saveData, playtestRunEndAsk } = get();
            if (!playtestModeOn(saveData)) return;
            // Questions showing when the playtest is ended count as skipped; any still owed stay "not asked" in the report.
            const off = withPlaytestModeOff(playtestRunEndAsk ? withPlaytestRunEndSkipped(saveData, playtestRunEndAsk.endedAtMs) : saveData);
            set({ playtestLastRunEnd: null, playtestRunEndAsk: null } as Partial<S>);
            commit(off);
        },
        savePlaytestPrediction: (prediction) => {
            commit(withPlaytestPredictionSaved(get().saveData, prediction));
        },
        answerPlaytestFloor: (answer) => {
            const { run } = get();
            if (!run) return;
            set({ run: withPlaytestFloorAnswerOnRun(run, answer) } as Partial<S>);
        },
        answerPlaytestRunEnd: (answers) => {
            const { playtestRunEndAsk: ask, saveData } = get();
            if (!ask) return;
            // The questions close and the record stops owing them in one update, so nothing reads the gap and asks again.
            const next = answers ? withPlaytestRunEndAnswers(saveData, ask.endedAtMs, answers) : withPlaytestRunEndSkipped(saveData, ask.endedAtMs);
            set({ playtestRunEndAsk: null, saveData: next } as Partial<S>);
            if (next !== saveData) runPersistenceInBackground(() => persistSaveData(next));
        }
    };
};

/**
 * The run-end questions still owed from an earlier page load (`answersPending` on the newest playtest record): a tester
 * who reloaded or closed the tab on the results screen is asked at the next menu instead of losing them. Only over the
 * menu with no run in hand and no ask already pending or up, so never mid-run or over the results screen; only the
 * newest record, and only while the playtest is on. Null when there is nothing to ask.
 */
export const playtestPendingRunEndAsk = (
    state: Pick<PlaytestSliceState, 'saveData' | 'run' | 'playtestLastRunEnd' | 'playtestRunEndAsk'> & { view: string }
): Partial<PlaytestSliceState> | null => {
    if (state.view !== 'menu' || state.run !== null || state.playtestLastRunEnd !== null || state.playtestRunEndAsk !== null) return null;
    if (!playtestModeOn(state.saveData)) return null;
    const newest = state.saveData.playerStats?.playtestRuns?.at(-1);
    if (!newest || newest.answersPending !== true) return null;
    const relicIds = newest.relics.map((relic) => relic.id).filter(isRelicId);
    if (!shouldAskRunEndQuestions(relicIds)) return null;
    return { playtestRunEndAsk: { endedAtMs: newest.endedAtMs, relicIds } };
};

/**
 * Called by the three ways off the results screen (Play again, a new run or Rematch, the menu), after the replay start
 * is recorded: the finished run's questions are asked now, if the playtest is on and the run held a relic.
 */
export const playtestRunEndAskAfterLeaving = (state: Pick<PlaytestSliceState, 'saveData' | 'playtestLastRunEnd'>): Partial<PlaytestSliceState> | null => {
    const ended = state.playtestLastRunEnd;
    if (!ended) return null;
    return {
        playtestLastRunEnd: null,
        playtestRunEndAsk: playtestModeOn(state.saveData) && shouldAskRunEndQuestions(ended.relicIds) ? ended : null
    };
};
