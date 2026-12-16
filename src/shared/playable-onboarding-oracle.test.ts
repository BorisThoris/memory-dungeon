import { describe, expect, it } from 'vitest';
import type { BoardState, FindableKind, RunState, Tile } from './contracts';
import { createNewRun, finishMemorizePhase } from './game-core';
import { getPlayableOnboardingScenario, getPlayableOnboardingStep } from './playable-onboarding';
import { createMulberry32, pickRngIndex } from './rng';
import { isSingletonUtilityPairKey, WILD_PAIR_KEY } from './tile-identity';

/*
 * The onboarding's marked pair, as it was found before 2026-12-16: a `find` over the whole board for
 * every tile, inside a loop over every tile (O(n²), 14% of a 1013-pair board's busy time in the
 * performance study, for a tutorial that was not running). Kept here as the oracle the linear pass
 * must agree with on every generated board.
 */
const oracleIsSafeOnboardingTile = (board: BoardState, pairKey: string, tileId: string): boolean => {
    const tile = board.tiles.find((candidate) => candidate.id === tileId);
    if (!tile || tile.state === 'matched' || tile.state === 'removed' || isSingletonUtilityPairKey(tile.pairKey)) {
        return false;
    }
    if (board.cursedPairKey === pairKey || board.wardPairKey === pairKey || board.bountyPairKey === pairKey) {
        return false;
    }
    return tile.findableKind == null;
};

const oracleFirstUnmatchedPair = (board: BoardState | null): string[] => {
    if (!board) {
        return [];
    }
    const byPair = new Map<string, string[]>();
    for (const tile of board.tiles) {
        if (!oracleIsSafeOnboardingTile(board, tile.pairKey, tile.id)) {
            continue;
        }
        byPair.set(tile.pairKey, [...(byPair.get(tile.pairKey) ?? []), tile.id]);
    }
    return (
        [...byPair.entries()].find(([pairKey, ids]) => ids.length === 2 && ids.every((id) => oracleIsSafeOnboardingTile(board, pairKey, id)))?.[1] ??
        []
    );
};

/** The step as it was decided: built from the whole scenario, then dropped when it is not one to show. */
const oracleStepShown = (run: RunState, onboardingDismissed: boolean): { id: string; targetTileIds: string[] } | null => {
    const scenario = getPlayableOnboardingScenario({ board: run.board, onboardingDismissed });
    const step = scenario.activeStep;
    if (scenario.completed || !step || step.id === 'handoff' || run.status !== 'playing') {
        return null;
    }
    return { id: step.id, targetTileIds: step.targetTileIds };
};

const FINDABLES: FindableKind[] = ['score_glint', 'meteor_shard', 'curio'];
const STATES: Tile['state'][] = ['hidden', 'hidden', 'hidden', 'flipped', 'matched', 'removed'];

/** A dealt board, then roughed up: states, findables, the cursed/ward/bounty pairs, wild cards, a third card of a pair, a repeated id. */
const roughBoard = (seed: number, level: number): RunState => {
    const run = finishMemorizePhase(createNewRun(0, { runSeed: seed, onboardingSafeFirstFloor: seed % 3 === 0 }));
    const rng = createMulberry32(seed * 7919 + level);
    const board = run.board!;
    const roughness = (seed % 5) / 4;
    let tiles: Tile[] = board.tiles.map((tile) => {
        const next: Tile = { ...tile };
        if (rng() < roughness * 0.5) next.state = STATES[pickRngIndex(rng, STATES.length)]!;
        if (rng() < roughness * 0.15) next.findableKind = FINDABLES[pickRngIndex(rng, FINDABLES.length)]!;
        if (rng() < roughness * 0.05) next.pairKey = WILD_PAIR_KEY;
        return next;
    });
    if (tiles.length > 2 && rng() < roughness) {
        // A third card with an earlier pair's key: that pair is no longer exactly two.
        const from = tiles[pickRngIndex(rng, tiles.length)]!;
        const at = pickRngIndex(rng, tiles.length);
        tiles[at] = { ...tiles[at]!, pairKey: from.pairKey };
    }
    if (tiles.length > 2 && rng() < roughness * 0.5) {
        // Two cards sharing an id: the first of them is the one the id names.
        const at = pickRngIndex(rng, tiles.length);
        const twin = pickRngIndex(rng, tiles.length);
        tiles[at] = { ...tiles[at]!, id: tiles[twin]!.id };
    }
    if (rng() < 0.2) tiles = [];
    const keyOf = (): string | null => (tiles.length > 0 && rng() < roughness ? tiles[pickRngIndex(rng, tiles.length)]!.pairKey : null);
    return {
        ...run,
        status: rng() < 0.85 ? 'playing' : 'levelComplete',
        board: {
            ...board,
            level,
            tiles,
            matchedPairs: rng() < 0.6 ? 0 : pickRngIndex(rng, 3),
            cursedPairKey: keyOf(),
            wardPairKey: keyOf(),
            bountyPairKey: keyOf()
        }
    };
};

describe('the onboarding\'s marked pair, found in one pass', () => {
    it('agrees with the old quadratic search on every generated board', () => {
        let compared = 0;
        let nonEmpty = 0;
        for (let seed = 1; seed <= 400; seed += 1) {
            for (const level of [1, 2, 3]) {
                const run = roughBoard(seed, level);
                for (const onboardingDismissed of [false, true]) {
                    const scenario = getPlayableOnboardingScenario({ board: run.board, onboardingDismissed });
                    const expected = oracleFirstUnmatchedPair(run.board);
                    expect(scenario.steps[0]!.targetTileIds).toEqual(expected);
                    expect(scenario.steps[1]!.targetTileIds).toEqual(expected);
                    const shown = getPlayableOnboardingStep(run, { onboardingDismissed, powersFtueSeen: false });
                    const oracle = oracleStepShown(run, onboardingDismissed);
                    expect(shown && { id: shown.id, targetTileIds: shown.targetTileIds }).toEqual(oracle);
                    compared += 1;
                    if (expected.length > 0) nonEmpty += 1;
                }
            }
        }
        // The boards cover both answers: a marked pair, and none.
        expect(compared).toBe(2400);
        expect(nonEmpty).toBeGreaterThan(600);
        expect(compared - nonEmpty).toBeGreaterThan(300);
    });

    it('agrees on a missing board and on a deep floor', () => {
        expect(getPlayableOnboardingScenario({ board: null, onboardingDismissed: false }).steps[0]!.targetTileIds).toEqual([]);
        const run = roughBoard(11, 40);
        expect(getPlayableOnboardingScenario({ board: run.board, onboardingDismissed: false }).steps[0]!.targetTileIds)
            .toEqual(oracleFirstUnmatchedPair(run.board));
        expect(getPlayableOnboardingStep(run, { onboardingDismissed: false, powersFtueSeen: false })).toBeNull();
    });
});
