import { describe, expect, it } from 'vitest';
import { MATCH_DELAY_MS } from './contracts';
import { createNewRun } from './game-core';
import { pairsForFloor } from './pair-curve';
import {
    calculateMatchScore,
    calculateRating,
    computeFlipResolveDelayMs,
    getMemorizeDuration,
    getMemorizeDurationForRun,
    getMemorizePerTileBudget,
    getPresentationMutatorMatchPenalty,
    isMissHeldForPlayer,
    MISS_DECISION_HOLD_MS,
    tilesArePairMatch
} from './scoring-rules';

describe('scoring-rules', () => {
    it('calculates memorize duration and run modifiers', () => {
        // Per-tile budget × the curve's default board: 8 tiles at floor 1, 14 at floor 3, 38 at
        // floor 29, which the tempered curve keeps under the cap.
        expect(getMemorizeDuration(1)).toBe(2600);
        expect(getMemorizeDuration(1.9)).toBe(2600);
        expect(getMemorizeDuration(3)).toBe(4214);
        expect(getMemorizeDuration(29)).toBe(4180);
        expect(getMemorizeDuration(29)).toBe(getMemorizePerTileBudget(29) * pairsForFloor(29) * 2);
        // A real board wins over the default size: a 10-tile floor 3 gets its own budget.
        expect(getMemorizeDuration(3, 10)).toBe(3010);
        expect(getMemorizeDuration(Number.NaN)).toBe(2600);
        expect(getMemorizeDuration(Number.POSITIVE_INFINITY)).toBe(2600);

        // Run modifiers apply on top of the real board's budget (the level-1 board carries a wild tile).
        const short = createNewRun(0, { activeMutators: ['short_memorize'] });
        const shortBase = getMemorizeDuration(1, short.board!.tiles.length);
        expect(getMemorizeDurationForRun(short, 1)).toBe(shortBase - 350);

        // Calm pacing, the setup sheet's replacement for the Meditation card.
        const calm = createNewRun(0, { resolveDelayMultiplier: 1.35 });
        expect(getMemorizeDurationForRun(calm, 1)).toBe(
            Math.floor(getMemorizeDuration(1, calm.board!.tiles.length) * 1.55)
        );
    });



    it('calculates ratings and the match score', () => {
        expect(calculateRating(0)).toBe('S++');
        expect(calculateRating(1)).toBe('S');
        expect(calculateRating(9)).toBe('F');
        expect(calculateMatchScore(2, 3, 1.5)).toBe(82);
    });

    it('matches regular and wild pair keys', () => {
        const tile = (id: string, pairKey: string) => ({ id, pairKey, symbol: id, label: id, state: 'hidden' as const });

        expect(tilesArePairMatch(tile('a', 'p'), tile('b', 'p'))).toBe(true);
        expect(tilesArePairMatch(tile('a', '__wild__'), tile('b', 'p'))).toBe(true);
        expect(tilesArePairMatch(tile('a', 'p'), tile('b', 'q'))).toBe(false);
    });

    it('computes mismatch resolve delay from run tiles and echo setting', () => {
        const run = createNewRun(0, { fixedBoard: null });
        const [first, second] = run.board!.tiles.filter((tile) => tile.pairKey !== run.board!.tiles[0]!.pairKey);
        const mismatched = {
            ...run,
            // No tool that acts on a miss, so the plain resolve applies (the hold is tested below).
            gambitAvailableThisFloor: false,
            undoUsesThisFloor: 0,
            board: run.board && {
                ...run.board,
                tiles: run.board.tiles.map((tile, index) =>
                    index === 0
                        ? { ...tile, id: 'first', pairKey: 'first' }
                        : index === 1
                          ? { ...tile, id: 'second', pairKey: 'second' }
                          : tile
                )
            }
        };

        expect(first).toBeDefined();
        expect(second).toBeDefined();
        expect(
            computeFlipResolveDelayMs(mismatched, ['first', 'second'], {
                resolveDelayMultiplier: 2,
                echoFeedbackEnabled: true
            })
        ).toBe(MATCH_DELAY_MS * 2 + 380);
        // With the Gambit or Undo in hand the miss holds long enough to use them, at the same speed scale.
        for (const withTool of [{ gambitAvailableThisFloor: true, gambitThirdFlipUsed: false }, { undoUsesThisFloor: 1 }]) {
            expect(
                computeFlipResolveDelayMs({ ...mismatched, ...withTool }, ['first', 'second'], {
                    resolveDelayMultiplier: 2,
                    echoFeedbackEnabled: false
                })
            ).toBe(MISS_DECISION_HOLD_MS * 2);
        }
        // Wait for me on a miss: with a tool in hand there is no clock at all, and the held turn reads as held.
        for (const withTool of [{ gambitAvailableThisFloor: true, gambitThirdFlipUsed: false }, { undoUsesThisFloor: 1 }]) {
            const waiting = { ...mismatched, ...withTool, waitOnMiss: true };
            expect(
                computeFlipResolveDelayMs(waiting, ['first', 'second'], { resolveDelayMultiplier: 1, echoFeedbackEnabled: true })
            ).toBeNull();
            const held = {
                ...waiting,
                status: 'resolving' as const,
                board: { ...waiting.board!, flippedTileIds: ['first', 'second'] },
                timerState: { ...waiting.timerState, resolveRemainingMs: null }
            };
            expect(isMissHeldForPlayer(held)).toBe(true);
            // A running clock, or the option off, is not a held miss.
            expect(isMissHeldForPlayer({ ...held, timerState: { ...held.timerState, resolveRemainingMs: 500 } })).toBe(false);
            expect(isMissHeldForPlayer({ ...held, waitOnMiss: false })).toBe(false);
        }
        // With nothing in hand the option changes nothing: the miss resolves on the plain clock.
        expect(
            computeFlipResolveDelayMs({ ...mismatched, waitOnMiss: true }, ['first', 'second'], {
                resolveDelayMultiplier: 2,
                echoFeedbackEnabled: true
            })
        ).toBe(MATCH_DELAY_MS * 2 + 380);
    });

    it('returns no resolve delay for malformed flipped tile ids', () => {
        const run = createNewRun(0, { fixedBoard: null });

        expect(
            computeFlipResolveDelayMs(run, Number.NaN as unknown as string[], {
                resolveDelayMultiplier: 2,
                echoFeedbackEnabled: true
            })
        ).toBe(0);
    });

    it('sums presentation mutator match penalties', () => {
        const run = createNewRun(0, { activeMutators: ['wide_recall', 'silhouette_twist', 'distraction_channel'] });
        expect(getPresentationMutatorMatchPenalty(run)).toBe(14);
    });
});
