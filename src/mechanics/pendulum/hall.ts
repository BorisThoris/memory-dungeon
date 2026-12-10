import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { LOOM_POOL_FROM, PENDULUM_EVERY, PENDULUM_PER_FLOOR } from '../../shared/relic-pool-loom';

/** A 4x2 floor, one pair to an element, so no match takes a second pair of its element with it. */
const PENDULUM_FLOOR = ['a:e b:t c:m d:b', 'b:t a:e d:b c:m'];

/** The Pendulum on this step: null when exactly `ids` were lit by it (and the board told), or nothing at all when `ids` is empty. */
const pendulumShown = (run: RunState, before: RunState, ids: readonly string[]): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'pendulum');
    const lit = [...(run.lanternLitTileIds ?? [])].filter((id) => !(before.lanternLitTileIds ?? []).includes(id)).sort();
    const seen = `lit ${lit.join(',') || 'none'}, triggers ${JSON.stringify(fired)}`;
    if (ids.length === 0) return fired.length === 0 && lit.length === 0 ? null : seen;
    return fired.length === 1 && fired[0]!.effect === 'reveal' && JSON.stringify(lit) === JSON.stringify([...ids].sort()) ? null : seen;
};

const pairsOf = (run: RunState): number => run.board?.matchedPairs ?? 0;

/** One more pair matched on this step, and the Pendulum still. */
const matched = (run: RunState, before: RunState): string | null =>
    pairsOf(run) === pairsOf(before) + 1 ? pendulumShown(run, before, []) : `matched ${pairsOf(before)} -> ${pairsOf(run)}`;

/** A miss on this step, with the Pendulum lighting exactly `lit` (nothing when empty). */
const missed = (lit: readonly string[]) => (run: RunState, before: RunState): string | null =>
    pairsOf(run) === pairsOf(before) ? pendulumShown(run, before, lit) : `the turn matched (${pairsOf(before)} -> ${pairsOf(run)})`;

/** The Pendulum's room in the test hall (rules 123, built as 121; `relic-pool-loom.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'pendulum',
        title: 'Pendulum: every third card turned shows its partner',
        mechanic: `From rules ${LOOM_POOL_FROM}, while the Pendulum is held, every ${PENDULUM_EVERY === 3 ? 'third' : `${PENDULUM_EVERY}th`} card turned on a floor lights its partner until the next flip, up to ${PENDULUM_PER_FLOOR} times a floor: on a turn's first card or its second, on a match or a miss. The beat after the fourth shows nothing.`,
        graphMechanicIds: ['inventory.pendulum'],
        tryThis: 'You hold the Pendulum. Turn A and B: they miss. Turn C, the third card: the other C lights; take it. Turn A then D: D is the sixth card, so the other D lights though the turn misses. Turn B and A: a miss. Turn D, the ninth card: its partner lights again; take it. Turn A then B: B, the twelfth, lights the other B. Take the A pair, then turn B, the fifteenth card: nothing lights, since the Pendulum has swung four times this floor.',
        build: () => room(PENDULUM_FLOOR, { misses: 5, run: { relics: ['pendulum'], runRulesVersion: LOOM_POOL_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'b-1' }, says: 'cards one and two miss, and the Pendulum is still', expect: missed([]) },
            { step: { do: 'flip', tileId: 'c-1' }, says: 'the third card turned: the Pendulum lights its partner', expect: (r, b) => pendulumShown(r, b, ['c-2']) },
            { step: { do: 'turn', a: 'c-1', b: 'c-2' }, says: 'the lit partner is taken (card four, off the beat)', expect: matched },
            { step: { do: 'turn', a: 'a-1', b: 'd-1' }, says: 'the sixth card is D: its partner lights though the turn misses', expect: missed(['d-2']) },
            { step: { do: 'turn', a: 'b-1', b: 'a-1' }, says: 'cards seven and eight miss, off the beat', expect: missed([]) },
            { step: { do: 'flip', tileId: 'd-1' }, says: 'the ninth card, D: its partner lights again, the third swing', expect: (r, b) => pendulumShown(r, b, ['d-2']) },
            { step: { do: 'turn', a: 'd-1', b: 'd-2' }, says: 'the D pair is taken', expect: matched },
            { step: { do: 'turn', a: 'a-1', b: 'b-1' }, says: 'the twelfth card is B: the other B lights, the fourth swing', expect: missed(['b-2']) },
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'the A pair is taken (cards thirteen and fourteen)', expect: matched },
            { step: { do: 'flip', tileId: 'b-1' }, says: 'the fifteenth card falls on the beat, but the Pendulum has swung four times this floor: nothing lights', expect: (r, b) => (r.board?.tiles.find((t) => t.id === 'b-1')?.state === 'flipped' ? pendulumShown(r, b, []) : 'b-1 was not turned') }
        ]
    }
];
