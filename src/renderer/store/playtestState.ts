import type { RelicId, RunState, SaveData } from '../../shared/contracts';
import type { PlaytestFloorAnswer, PlaytestPredictionPersisted } from '../../shared/playtest-answers';

/** What the self-guided playtest's screens read off the save and the run (`playtest-answers.ts`, ST-8). */

/** Whether this profile is in the playtest (`?playtest=1` turned it on; Settings' "End playtest" turns it off). */
export const playtestModeOn = (save: SaveData): boolean => save.playerStats?.playtestMode !== undefined;

export const playtestPredictionsOf = (save: SaveData): PlaytestPredictionPersisted[] => save.playerStats?.playtestPredictions ?? [];

export const playtestFloorAnswersOf = (run: RunState): PlaytestFloorAnswer[] => run.playtestFloorAnswers ?? [];

/** A counted run end the R8 and ST-8 questions are about: the instant its playtest record was written with, and its relics. */
export interface PlaytestRunEnd {
    endedAtMs: number;
    relicIds: RelicId[];
}
