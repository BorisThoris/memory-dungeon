import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { WORKSHOP_POOL_FROM } from '../../shared/relic-pool-workshop';

/**
 * Four Ember pairs (a, b, c, d), each kept apart from the others by cards of other elements (corners too), so no match's
 * pop reaches another; the d pair lies nearer the b pair than the c pair does.
 */
const SPADE_FLOOR = ['a:e a:e x:t c:e c:e', 'y:m z:b x:t w:b v:m', 'b:e b:e y:m z:b w:b', 'v:m u:t u:t d:e d:e'];

const gone = (run: RunState, pairKey: string): boolean => (run.board?.tiles ?? []).filter((tile) => tile.pairKey === pairKey).every((tile) => tile.state === 'removed');

/** The Spade after a turn: null when it dug exactly the pair `pairKey` (none when null), and the board was told. */
const dug = (run: RunState, before: RunState, pairKey: string | null): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'gravediggers_spade');
    if (pairKey == null) return fired.length === 0 ? null : `dug ${JSON.stringify(fired)}`;
    return fired.length === 1 && fired[0]!.effect === 'pop' && gone(run, pairKey) ? null : `triggers ${JSON.stringify(fired)}, ${pairKey} gone: ${gone(run, pairKey)}`;
};

/** The Gravedigger's Spade's room in the test hall (rules 120, `relic-pool-workshop.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'gravediggers-spade',
        title: 'Gravedigger’s Spade: two of one element in a row dig a third',
        mechanic: 'From rules 120, while the Gravedigger’s Spade is held, two matches in a row of one element take the nearest pair of that element whose cards are both face down off the board, with no turn and no score, up to twice a floor. A miss or the dig itself starts the row again.',
        graphMechanicIds: ['inventory.gravediggers_spade', 'core.board_turn_resolution'],
        tryThis: 'You hold the Gravedigger’s Spade. Take the A pair, then the B pair, both Ember: the Spade takes the D pair, the Ember pair nearest the B cards. Then take the C pair: it starts a new row, so nothing is dug.',
        build: () => room(SPADE_FLOOR, { misses: 4, run: { relics: ['gravediggers_spade'], runRulesVersion: WORKSHOP_POOL_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'the first Ember match starts the row: nothing is dug', expect: (r, b) => dug(r, b, null) },
            { step: { do: 'turn', a: 'b-1', b: 'b-2' }, says: 'a second Ember match in a row: the Spade takes the D pair, the nearest Ember pair, and the board is told', expect: (r, b) => dug(r, b, 'd') },
            { step: { do: 'turn', a: 'c-1', b: 'c-2' }, says: 'the dig started the row again: this Ember match digs nothing', expect: (r, b) => dug(r, b, null) }
        ]
    }
];
