import { describe, expect, it } from 'vitest';
import type { RunState } from '../../shared/contracts';
import { applyShuffle, applyTileSwap } from '../../shared/board-power-actions';
import { createNewRun, finishMemorizePhase } from '../../shared/game-core';
import { flipTile, resolveBoardTurn } from '../../shared/game';
import { EMPTY_SEEN_CARDS, nextSeenCards, SEEN_CARDS_COUNT_STUDY, type SeenCards } from './seenCards';

/** Walks the tracker along a run's states, the way the store subscription does. */
const walk = (states: RunState[], from: SeenCards = EMPTY_SEEN_CARDS): SeenCards => {
    let seen = from;
    let previous: RunState | null = null;
    for (const state of states) {
        seen = nextSeenCards(seen, previous, state);
        previous = state;
    }
    return seen;
};

const playing = (): RunState => {
    const run = finishMemorizePhase(createNewRun(0, { runSeed: 4242 }));
    return { ...run, shuffleCharges: 3, regionShuffleCharges: 3 };
};

/** Two face-down cards of different pairs: a sure miss. */
const twoOfDifferentPairs = (run: RunState): [string, string] => {
    const tiles = run.board!.tiles.filter((tile) => tile.state === 'hidden');
    const first = tiles[0]!;
    const second = tiles.find((tile) => tile.pairKey !== first.pairKey)!;
    return [first.id, second.id];
};

describe('the seen-card set', () => {
    it('keeps a card turned and missed, once it is face down again', () => {
        const start = playing();
        const [a, b] = twoOfDifferentPairs(start);
        const one = flipTile(start, a);
        const two = flipTile(one, b);
        const back = resolveBoardTurn(two);
        expect(back.board!.tiles.find((tile) => tile.id === a)?.state).toBe('hidden');
        const seen = walk([start, one, two, back]);
        expect(seen.ids).toEqual(expect.arrayContaining([a, b]));
        expect(seen.ids).toHaveLength(2);
    });

    it('belongs to the card, not its cell: a shuffle and a swap carry it with the card', () => {
        const start = playing();
        const [a, b] = twoOfDifferentPairs(start);
        const missed = resolveBoardTurn(flipTile(flipTile(start, a), b));
        const shuffled = applyShuffle(missed);
        const indexOf = (run: RunState, id: string): number => run.board!.tiles.findIndex((tile) => tile.id === id);
        // The shuffle moved the cards: the seen set is read by id, so it does not care where they went.
        expect(shuffled.board!.tiles.map((tile) => tile.id)).not.toEqual(missed.board!.tiles.map((tile) => tile.id));
        const unseen = shuffled.board!.tiles.find((tile) => tile.state === 'hidden' && tile.id !== a && tile.id !== b)!;
        const swapped = applyTileSwap({ ...shuffled, regionShuffleCharges: 3 }, a, unseen.id);
        expect(indexOf(swapped, a)).not.toBe(indexOf(shuffled, a));
        const seen = walk([start, flipTile(start, a), flipTile(flipTile(start, a), b), missed, shuffled, swapped]);
        expect(new Set(seen.ids)).toEqual(new Set([a, b]));
    });

    it('counts a peek and a lantern light, and starts empty on the next floor and the next run', () => {
        const start = playing();
        const [a, b] = twoOfDifferentPairs(start);
        const peeked: RunState = { ...start, peekRevealedTileIds: [a] };
        const lit: RunState = { ...peeked, peekRevealedTileIds: [], lanternLitTileIds: [b] };
        const cleared: RunState = { ...lit, lanternLitTileIds: [] };
        const seen = walk([start, peeked, lit, cleared]);
        expect(new Set(seen.ids)).toEqual(new Set([a, b]));
        const nextFloor: RunState = { ...cleared, board: { ...cleared.board!, level: 2 } };
        expect(nextSeenCards(seen, cleared, nextFloor).ids).toEqual([]);
        const over: RunState = { ...cleared, status: 'gameOver' };
        const fresh = playing();
        expect(nextSeenCards(seen, over, fresh).ids).toEqual([]);
    });

    it('counts the study window when the switch says so, and changes nothing when nothing new shows', () => {
        const study = createNewRun(0, { runSeed: 4242 });
        expect(study.status).toBe('memorize');
        const seen = walk([study]);
        expect(seen.ids.length).toBe(SEEN_CARDS_COUNT_STUDY ? study.board!.tiles.length : 0);
        const start = playing();
        const quiet = walk([start]);
        expect(nextSeenCards(quiet, start, { ...start })).toBe(quiet);
    });

    it('starts empty when a restart opens the same floor of the same seed straight from play', () => {
        const start = playing();
        const [a] = twoOfDifferentPairs(start);
        const seen = walk([start, flipTile(start, a)]);
        expect(seen.ids).toEqual([a]);
        const restarted = createNewRun(0, { runSeed: 4242 });
        expect(nextSeenCards(seen, flipTile(start, a), restarted).ids).toEqual(SEEN_CARDS_COUNT_STUDY ? restarted.board!.tiles.map((tile) => tile.id) : []);
    });

    it('reads a relic that revealed cards on this floor', () => {
        const start = playing();
        const [a] = twoOfDifferentPairs(start);
        const revealed: RunState = {
            ...start,
            relicTriggers: [{ seq: 1, id: 'long_look', floor: start.board!.level, effect: 'reveal', amount: 1, tileIds: [a] }]
        };
        expect(walk([start, revealed]).ids).toEqual([a]);
    });
});
