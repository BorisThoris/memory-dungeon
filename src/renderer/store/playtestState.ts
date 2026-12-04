import type { RelicId, RunState, SaveData } from '../../shared/contracts';
import type { PlaytestFloorAnswer, PlaytestModePersisted, PlaytestPredictionPersisted } from '../../shared/playtest-answers';

/**
 * What the self-guided playtest's screens read off the save and the run (`playtest-answers.ts`, ST-8). Read through
 * a loose view so the screens do not depend on how the save types spell the fields; the shapes are the contract's.
 */
interface PlaytestStatsView {
    playtestMode?: PlaytestModePersisted;
    playtestPredictions?: PlaytestPredictionPersisted[];
}

const statsView = (save: SaveData): PlaytestStatsView => (save.playerStats ?? {}) as unknown as PlaytestStatsView;

/** Whether this profile is in the playtest (`?playtest=1` turned it on; Settings' "End playtest" turns it off). */
export const playtestModeOn = (save: SaveData): boolean => statsView(save).playtestMode !== undefined;

export const playtestPredictionsOf = (save: SaveData): PlaytestPredictionPersisted[] => statsView(save).playtestPredictions ?? [];

export const playtestFloorAnswersOf = (run: RunState): PlaytestFloorAnswer[] =>
    (run as unknown as { playtestFloorAnswers?: PlaytestFloorAnswer[] }).playtestFloorAnswers ?? [];

/** A counted run end the R8 and ST-8 questions are about: the instant its playtest record was written with, and its relics. */
export interface PlaytestRunEnd {
    endedAtMs: number;
    relicIds: RelicId[];
}
