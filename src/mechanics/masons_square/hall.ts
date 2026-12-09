import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { WAYFINDING_118_FROM } from '../../shared/relic-pool-wayfinding';

/**
 * A 4x2 floor, one pair to a suit so a match pops no neighbour: `a` lies at the top-left corner and one row down one
 * column in, so its rectangle's other corners hold the two `b` cards; `c` and `d` each lie on one column.
 */
const SQUARE_FLOOR = ['a:e b:t c:m d:b', 'b:t a:e c:m d:b'];

/** Mason's Square's light after a turn: null when exactly `ids` were lit by it, and the board told. */
const squareLit = (run: RunState, before: RunState, ids: readonly string[]): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'masons_square');
    const lit = [...(run.lanternLitTileIds ?? [])].sort();
    if (ids.length === 0) return fired.length === 0 ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
    return fired.length === 1 && fired[0]!.effect === 'light' && JSON.stringify(lit) === JSON.stringify([...ids].sort()) ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
};

/** Mason's Square's room in the test hall (rules 118, `relic-pool-wayfinding.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'masons-square',
        title: 'Mason’s Square: a match lights the other corners of its rectangle',
        mechanic: 'From rules 118, while Mason’s Square is held, a match lights the two face-down cards at the other corners of the rectangle its two cards make, until the next flip; a pair on one row or column makes no rectangle and lights nothing.',
        graphMechanicIds: ['inventory.masons_square', 'board.lantern_light'],
        tryThis: 'You hold Mason’s Square. Take the two A cards: the cards at the rectangle’s other corners light, and they are the two B cards. Take them. Then take the C pair, which lies on one column: nothing lights.',
        build: () => room(SQUARE_FLOOR, { misses: 4, run: { relics: ['masons_square'], runRulesVersion: WAYFINDING_118_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'a match on two rows and two columns: the other two corners light, and the board is told', expect: (r, b) => squareLit(r, b, ['b-1', 'b-2']) },
            { step: { do: 'turn', a: 'b-1', b: 'b-2' }, says: 'the lit pair is taken; its own corners are the A cells, already empty, so nothing lights', expect: (r, b) => ((r.board?.matchedPairs ?? 0) === (b.board?.matchedPairs ?? 0) + 1 ? squareLit(r, b, []) : `matched ${b.board?.matchedPairs} -> ${r.board?.matchedPairs}`) },
            { step: { do: 'turn', a: 'c-1', b: 'c-2' }, says: 'a pair on one column makes no rectangle: nothing lights', expect: (r, b) => squareLit(r, b, []) }
        ]
    }
];
