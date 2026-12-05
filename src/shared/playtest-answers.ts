/**
 * **The self-guided playtest** (ST-8 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, chosen by the owner on
 * 2026-12-04 over a facilitated session): a tester opens the normal build with `?playtest=1`, plays on their own, and
 * the game itself asks the kit's questions (`docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`) at the moments a facilitator
 * would have asked them. The answers join the playtest report the tester copies at the end, so the tally
 * (`scripts/playtest-tally.ts`) reads them like a score sheet.
 *
 * - **R4, predict a relic from its text:** at a stop, before buying, for each relic on the shelf this profile has not
 *   predicted yet (at most `PLAYTEST_PREDICTIONS_PER_STOP`): "Without buying it, what do you think this does in play?
 *   When would you see it work?" Free text, scored later by a person (right / half / wrong).
 * - **R6, notice a relic firing:** after a floor clear while relics are held (`shouldAskFloorQuestion`), whether or not
 *   one fired, so a false alarm can be counted too: "Did any of your relics do something on that floor? Which, and
 *   what?" The held relics as choices, plus "None".
 * - **R8 and the ST-8 question:** after the run ends, once the player has already chosen Play again or the menu (so
 *   the questions never stand between a finished run and the next one: R13's number stays honest), fun and power 1-5
 *   per relic held, and "Which relic did you build around, and why? What did it change?"
 *
 * Pure rules and the stored shapes only; the save, the report and the screens use them.
 */
import type { RelicId } from './contracts';

export const PLAYTEST_URL_PARAM = 'playtest';
/** R4: the kit asks about the three relics on the first shelf, and then any not seen yet. */
export const PLAYTEST_PREDICTIONS_PER_STOP = 3;
/** Every relic the shelf can show is predicted once per profile; kept bounded for a damaged save. */
export const PLAYTEST_PREDICTION_LIMIT = 48;
/** R6 is asked on every floor clear up to this floor while relics are held, then on every third floor. */
export const PLAYTEST_FLOOR_QUESTION_EVERY_FLOOR_UNTIL = 9;
export const PLAYTEST_FLOOR_QUESTION_EVERY = 3;
export const PLAYTEST_FLOOR_ANSWER_LIMIT = 40;
/** A typed answer is a sentence or two, not an essay; longer text is cut, never refused. */
export const PLAYTEST_TEXT_MAX = 280;

/** On the profile while the tester is in the playtest; cleared by "End playtest" in Settings. */
export interface PlaytestModePersisted {
    sinceMs: number;
}

/** R4: one relic's prediction, made at a stop before buying. */
export interface PlaytestPredictionPersisted {
    id: RelicId;
    said: string;
    /** The floor of the stop it was asked at. */
    floor: number;
    atMs: number;
    /** True when the tester chose "Skip" rather than answering; `said` then keeps whatever they had typed. */
    skipped?: boolean;
}

/** R6: the answer after one floor clear. `named` empty with `none` true is "None". */
export interface PlaytestFloorAnswer {
    floor: number;
    named: RelicId[];
    none: boolean;
    said?: string;
}

/** What the tester answered about one run, stored on that run's playtest record (`playtest-run-log.ts`). */
export interface PlaytestRunAnswers {
    floors: PlaytestFloorAnswer[];
    /** R8, per relic held: 1 to 5. Either half may be null when the tester gave only the other; a row with neither is dropped. */
    ratings: PlaytestRating[];
    /** The ST-8 question; `id` null when the tester names none. Absent until asked. */
    builtAround?: { id: RelicId | null; why: string };
    /** True when the tester chose "Skip" on the R8 and ST-8 questions, told apart from never asked. */
    runEndSkipped?: true;
}

/** R8: one relic's rating. Both keys are always present; null is "not given". */
export interface PlaytestRating {
    id: RelicId;
    fun: number | null;
    power: number | null;
}

export const clipPlaytestText = (value: unknown): string =>
    typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim().slice(0, PLAYTEST_TEXT_MAX) : '';

/** Whether the URL asks for the playtest (`?playtest=1`, `?playtest=true`, or a bare `?playtest`). */
export const playtestRequestedInSearch = (search: string): boolean => {
    const value = new URLSearchParams(search).get(PLAYTEST_URL_PARAM);
    return value !== null && value !== '0' && value.toLowerCase() !== 'false';
};

/** R4: the relics on this shelf to ask about, in shelf order. */
export const relicsToPredict = (shelfRelicIds: readonly RelicId[], predictions: readonly PlaytestPredictionPersisted[]): RelicId[] => {
    const asked = new Set(predictions.map((prediction) => prediction.id));
    return [...new Set(shelfRelicIds)].filter((id) => !asked.has(id)).slice(0, PLAYTEST_PREDICTIONS_PER_STOP);
};

/** R6: whether to ask after clearing `floor` while holding `heldRelicCount` relics. */
export const shouldAskFloorQuestion = (floor: number, heldRelicCount: number): boolean =>
    heldRelicCount > 0 &&
    floor > 0 &&
    (floor <= PLAYTEST_FLOOR_QUESTION_EVERY_FLOOR_UNTIL || floor % PLAYTEST_FLOOR_QUESTION_EVERY === 0);

/** R8 and ST-8 are asked about a run only if it held a relic. */
export const shouldAskRunEndQuestions = (heldRelicIds: readonly RelicId[]): boolean => heldRelicIds.length > 0;

const rating = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 5 ? Math.round(value) : null;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const normalizePlaytestMode = (input: unknown): PlaytestModePersisted | undefined =>
    isRecord(input) && typeof input.sinceMs === 'number' && Number.isFinite(input.sinceMs) && input.sinceMs >= 0 ? { sinceMs: input.sinceMs } : undefined;

export const normalizePlaytestPredictions = (input: unknown, isRelic: (value: unknown) => value is RelicId): PlaytestPredictionPersisted[] => {
    const seen = new Set<RelicId>();
    const out: PlaytestPredictionPersisted[] = [];
    for (const entry of Array.isArray(input) ? input : []) {
        if (!isRecord(entry) || !isRelic(entry.id) || seen.has(entry.id)) continue;
        const atMs = typeof entry.atMs === 'number' && Number.isFinite(entry.atMs) && entry.atMs >= 0 ? entry.atMs : 0;
        const floor = typeof entry.floor === 'number' && Number.isFinite(entry.floor) && entry.floor > 0 ? Math.floor(entry.floor) : 0;
        seen.add(entry.id);
        out.push({ id: entry.id, said: clipPlaytestText(entry.said), floor, atMs, ...(entry.skipped === true ? { skipped: true } : {}) });
    }
    return out.slice(-PLAYTEST_PREDICTION_LIMIT);
};

export const normalizePlaytestFloorAnswers = (input: unknown, isRelic: (value: unknown) => value is RelicId): PlaytestFloorAnswer[] =>
    (Array.isArray(input) ? input : [])
        .flatMap((entry): PlaytestFloorAnswer[] => {
            if (!isRecord(entry) || typeof entry.floor !== 'number' || !Number.isFinite(entry.floor) || entry.floor <= 0) return [];
            const named = [...new Set((Array.isArray(entry.named) ? entry.named : []).filter(isRelic))];
            const said = clipPlaytestText(entry.said);
            return [{ floor: Math.floor(entry.floor), named, none: named.length === 0 && entry.none === true, ...(said ? { said } : {}) }];
        })
        .slice(-PLAYTEST_FLOOR_ANSWER_LIMIT);

export const normalizePlaytestRunAnswers = (input: unknown, isRelic: (value: unknown) => value is RelicId): PlaytestRunAnswers | undefined => {
    if (!isRecord(input)) return undefined;
    const ratings = (Array.isArray(input.ratings) ? input.ratings : []).flatMap((entry) => {
        if (!isRecord(entry) || !isRelic(entry.id)) return [];
        const fun = rating(entry.fun);
        const power = rating(entry.power);
        return fun === null && power === null ? [] : [{ id: entry.id, fun, power }];
    });
    const built = isRecord(input.builtAround) ? input.builtAround : null;
    return {
        floors: normalizePlaytestFloorAnswers(input.floors, isRelic),
        ratings,
        ...(built ? { builtAround: { id: isRelic(built.id) ? built.id : null, why: clipPlaytestText(built.why) } } : {}),
        ...(input.runEndSkipped === true ? { runEndSkipped: true as const } : {})
    };
};

/** The predictions with one more, the relic's earlier entry (if any) kept: a relic is predicted once. A skip keeps the text typed. */
export const withPlaytestPrediction = (
    predictions: readonly PlaytestPredictionPersisted[],
    prediction: PlaytestPredictionPersisted
): PlaytestPredictionPersisted[] =>
    predictions.some((entry) => entry.id === prediction.id)
        ? [...predictions]
        : [...predictions, { ...prediction, said: clipPlaytestText(prediction.said) }].slice(-PLAYTEST_PREDICTION_LIMIT);

/** The run's floor answers with one more; a second answer for the same floor replaces the first. */
export const withPlaytestFloorAnswer = (answers: readonly PlaytestFloorAnswer[], answer: PlaytestFloorAnswer): PlaytestFloorAnswer[] => {
    const said = clipPlaytestText(answer.said);
    const named = [...new Set(answer.named)];
    const next: PlaytestFloorAnswer = { floor: answer.floor, named, none: named.length === 0 && answer.none, ...(said ? { said } : {}) };
    return [...answers.filter((entry) => entry.floor !== answer.floor), next].slice(-PLAYTEST_FLOOR_ANSWER_LIMIT);
};
