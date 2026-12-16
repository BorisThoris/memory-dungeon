import { DEPTH_STUDY_SHARE, depthHas } from './depth-rules';
import {
    MATCH_DELAY_MS,
    MEMORIZE_BASE_MS,
    MEMORIZE_DECAY_EVERY_N_LEVELS,
    MEMORIZE_MAX_MS,
    MEMORIZE_MIN_MS,
    MEMORIZE_PER_TILE_BASE_MS,
    MEMORIZE_PER_TILE_MIN_MS,
    MEMORIZE_PER_TILE_STEP_MS,
    MEMORIZE_STEP_MS,
    type Rating,
    type RunState,
    type Tile
} from './contracts';
import { hasMutator } from './mutators';
import { relicRank, LONG_LOOK_MS } from './run-relic-rules';
import { relicRework } from './relic-rework-rules';
import { runFiniteNumber, runFiniteNumberOrFallback, runNonNegativeInteger } from './run-number-guards';
import { pairsForFloor } from './pair-curve';
import { isWildPairKey } from './tile-identity';
import { applyRealmSmokeToStudy } from './realm-carryover-rules';

const ECHO_EXTRA_RESOLVE_MS = 380;

/** Documented in `docs/BALANCE_NOTES.md` (presentation mutator match penalties). */
export const PRESENTATION_MUTATOR_MATCH_PENALTIES = {
    wide_recall: 5,
    silhouette_twist: 5,
    distraction_channel: 4
} as const;

export const getPresentationMutatorMatchPenalty = (run: RunState): number => {
    let penalty = 0;
    if (hasMutator(run, 'wide_recall')) {
        penalty += PRESENTATION_MUTATOR_MATCH_PENALTIES.wide_recall;
    }
    if (hasMutator(run, 'silhouette_twist')) {
        penalty += PRESENTATION_MUTATOR_MATCH_PENALTIES.silhouette_twist;
    }
    if (hasMutator(run, 'distraction_channel')) {
        penalty += PRESENTATION_MUTATOR_MATCH_PENALTIES.distraction_channel;
    }
    return penalty;
};

/**
 * The pre-2026-09 curve: a total that decays with level regardless of board size. Kept so the
 * simulations can compare the two shapes; gameplay uses {@link getMemorizeDuration}.
 */
export const getLegacyMemorizeDuration = (level: number): number => {
    const safeLevel = Math.max(1, runNonNegativeInteger(level));
    const decaySteps = Math.floor((safeLevel - 1) / MEMORIZE_DECAY_EVERY_N_LEVELS);
    return Math.max(MEMORIZE_MIN_MS, MEMORIZE_BASE_MS - MEMORIZE_STEP_MS * decaySteps);
};

/** Milliseconds of memorize time each revealed tile earns on a given floor. */
export const getMemorizePerTileBudget = (level: number): number => {
    const safeLevel = Math.max(1, runNonNegativeInteger(level));
    return Math.max(MEMORIZE_PER_TILE_MIN_MS, MEMORIZE_PER_TILE_BASE_MS - MEMORIZE_PER_TILE_STEP_MS * (safeLevel - 1));
};

/** Tile count a floor builds by default: the pair curve's pairs for the floor, two tiles each. */
export const getDefaultTileCount = (level: number): number => pairsForFloor(Math.max(1, runNonNegativeInteger(level))) * 2;

/**
 * Memorize window for a floor: per-tile budget × tiles, clamped to [MEMORIZE_MIN_MS, MEMORIZE_MAX_MS].
 * Pass the real tile count when a board exists; the default board size is used otherwise.
 */
export const getMemorizeDuration = (level: number, tileCount?: number): number => {
    const tiles = tileCount != null && runNonNegativeInteger(tileCount) > 0 ? runNonNegativeInteger(tileCount) : getDefaultTileCount(level);
    const raw = getMemorizePerTileBudget(level) * tiles;
    return Math.min(MEMORIZE_MAX_MS, Math.max(MEMORIZE_MIN_MS, Math.round(raw)));
};

export const getMemorizeDurationForRun = (run: RunState, level: number): number => {
    let ms = getMemorizeDuration(level, run.board?.tiles.length);
    if (hasMutator(run, 'short_memorize')) {
        ms = Math.max(MEMORIZE_MIN_MS, ms - 350);
    }
    // Depth 1 (`depth-rules.ts`): the study window a quarter shorter.
    if (depthHas(run, 'short_study')) {
        ms = Math.max(MEMORIZE_MIN_MS, Math.round(ms * DEPTH_STUDY_SHARE));
    }
    /*
     * Calm pacing, the setup sheet's replacement for the Meditation card. `resolveDelayMultiplier`
     * is the only field the sheet raises above 1, so it is what a calm run is recognised by.
     */
    if (Number.isFinite(run.resolveDelayMultiplier) && run.resolveDelayMultiplier > 1) {
        ms = Math.floor(ms * 1.55);
    }
    // Long Look (`run-relic-rules.ts`), bought in the store: a second more on every floor, through rules 109; from
    // rules 110 it lights a miss's partners instead (`relic-rework-rules.ts`).
    if (relicRank(run, 'long_look') > 0 && !relicRework(run)) {
        ms += LONG_LOOK_MS * relicRank(run, 'long_look');
    }
    // The smoke of fires that burnt out on the floor before hangs in this one (`realm-carryover-rules.ts`).
    return applyRealmSmokeToStudy(ms, run.realmSmoke, MEMORIZE_MIN_MS);
};

export const calculateRating = (tries: number): Rating => {
    if (tries === 0) return 'S++';
    if (tries === 1) return 'S';
    if (tries === 2) return 'A';
    if (tries <= 4) return 'B';
    if (tries <= 6) return 'C';
    if (tries <= 8) return 'D';
    return 'F';
};

export const calculateMatchScore = (
    level: number,
    currentStreak: number,
    multiplier: number = 1
): number => {
    const levelOffset = Math.max(runFiniteNumber(level) - 1, 0);
    const streak = Math.max(runFiniteNumber(currentStreak), 0);
    const scoreMultiplier = Math.max(0, runFiniteNumberOrFallback(multiplier, 1));
    return Math.floor((20 + 5 * levelOffset + 10 * streak) * scoreMultiplier);
};

/** Exported for UI resolving highlights (gambit 3-flip) - keep in sync with `resolveGambitThree`. */
export const tilesArePairMatch = (a: Tile, b: Tile): boolean => {
    if (a.pairKey === b.pairKey) {
        return true;
    }
    if (isWildPairKey(a.pairKey) && !isWildPairKey(b.pairKey)) {
        return true;
    }
    if (isWildPairKey(b.pairKey) && !isWildPairKey(a.pairKey)) {
        return true;
    }
    return false;
};

/**
 * How long a miss waits when the player holds a tool that works on it.
 *
 * The Gambit (a third card) and Undo can only be used while a missed pair is still face up, and
 * that was the plain 850ms resolve: long enough to see the miss, not to notice it, decide, and reach
 * a third card or the Undo button - so neither tool was usable in practice, least of all on a phone.
 * When one of them is actually available the miss holds this long instead, and tapping either missed
 * card goes on at once (`pressTile`), so a player who does not want the tool is not held up.
 */
export const MISS_DECISION_HOLD_MS = 2400;

/** True while a tool that works on a face-up miss (the Gambit's third card, or Undo) is in hand. */
export const missDecisionToolAvailable = (run: Pick<RunState, 'gambitAvailableThisFloor' | 'gambitThirdFlipUsed' | 'undoUsesThisFloor'>): boolean =>
    (Boolean(run.gambitAvailableThisFloor) && !run.gambitThirdFlipUsed) || Number(run.undoUsesThisFloor) > 0;

/**
 * Wait for me on a miss (2026-12-16, Steam's "Playable at Your Own Pace"). With `RunState.waitOnMiss` on
 * (the setting, or a Calm run), a miss made while the Gambit or Undo is in hand does not resolve on a clock:
 * `computeFlipResolveDelayMs` gives no delay (null), the turn stays `resolving` with
 * `timerState.resolveRemainingMs` null, and it goes on only when the player acts - plays the Gambit or Undo,
 * taps a missed card, or presses Go on. Pause, suspend and restore keep it held, since a null resolve
 * schedules nothing.
 */
export const isMissHeldForPlayer = (run: RunState): boolean => {
    if (run.status !== 'resolving' || run.waitOnMiss !== true || !run.board) {
        return false;
    }
    if (run.board.flippedTileIds.length !== 2 || run.timerState?.resolveRemainingMs != null) {
        return false;
    }
    return missDecisionToolAvailable(run);
};

/**
 * Effective delay after two tiles are flipped (0 if immediate match). Null when the miss waits for the
 * player (`isMissHeldForPlayer`): there is no clock to run.
 */
export const computeFlipResolveDelayMs = (
    run: RunState,
    flippedTileIds: string[],
    opts: { resolveDelayMultiplier: number; echoFeedbackEnabled: boolean }
): number | null => {
    if (!Array.isArray(flippedTileIds) || flippedTileIds.length !== 2 || !run.board) {
        return 0;
    }
    const [firstId, secondId] = flippedTileIds;
    const firstTile = run.board.tiles.find((t) => t.id === firstId);
    const secondTile = run.board.tiles.find((t) => t.id === secondId);
    if (!firstTile || !secondTile) {
        return 0;
    }
    if (tilesArePairMatch(firstTile, secondTile)) {
        return 0;
    }
    let ms = MATCH_DELAY_MS * opts.resolveDelayMultiplier;
    if (opts.echoFeedbackEnabled) {
        ms += ECHO_EXTRA_RESOLVE_MS;
    }
    if (missDecisionToolAvailable(run)) {
        if (run.waitOnMiss === true) {
            return null;
        }
        ms = Math.max(ms, MISS_DECISION_HOLD_MS * opts.resolveDelayMultiplier);
    }
    return ms;
};
