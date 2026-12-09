import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { WAYFINDING_118_FROM } from '../../shared/relic-pool-wayfinding';

/** A 4x2 floor, one pair to a suit so a match pops no neighbour: the `c` cards lie on no shared row or column (cells 2 and 5). */
const LODESTONE_FLOOR = ['a:e b:t c:m d:b', 'b:t c:m a:e d:b'];

/** The Lodestone's light after a flip: null when exactly `ids` were shown by it, and the board told. */
const lodestoneLit = (run: RunState, before: RunState, ids: readonly string[]): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'lodestone');
    const lit = [...(run.lanternLitTileIds ?? [])].sort();
    if (ids.length === 0) return fired.length === 0 && lit.length === 0 ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
    return fired.length === 1 && fired[0]!.effect === 'reveal' && JSON.stringify(lit) === JSON.stringify([...ids].sort()) ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
};

/** The Lodestone's room in the test hall (rules 118, `relic-pool-wayfinding.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'lodestone',
        title: 'Lodestone: after a miss, your next first card shows its partner',
        mechanic: 'From rules 118, while the Lodestone is held, the floor’s first miss arms it, and the first card of the next turn lights its partner wherever it lies, until the next flip. Once a floor; the miss itself costs what it costs.',
        graphMechanicIds: ['inventory.lodestone', 'economy.miss_bank'],
        tryThis: 'You hold the Lodestone. Miss on the A and the D in the top row. Then open a turn on the C in the top row: the other C lights, though it shares no row or column with it. Take it. Miss again, and open on a B: nothing lights, the Lodestone is spent for the floor.',
        build: () => room(LODESTONE_FLOOR, { misses: 4, run: { relics: ['lodestone'], runRulesVersion: WAYFINDING_118_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'd-1' }, says: 'a miss: it costs one from the bank, and arms the Lodestone', expect: (r, b) => (r.board?.matchedPairs === b.board?.matchedPairs && r.relicPoolFloorState?.lodestone?.armed === true ? null : `armed ${JSON.stringify(r.relicPoolFloorState?.lodestone)}`) },
            { step: { do: 'flip', tileId: 'c-1' }, says: 'the next turn’s first card: its partner lights wherever it lies, and the board is told', expect: (r, b) => lodestoneLit(r, b, ['c-2']) },
            { step: { do: 'turn', a: 'c-1', b: 'c-2' }, says: 'the lit partner is taken: a match', expect: (r, b) => ((r.board?.matchedPairs ?? 0) === (b.board?.matchedPairs ?? 0) + 1 ? null : `matched ${b.board?.matchedPairs} -> ${r.board?.matchedPairs}`) },
            { step: { do: 'turn', a: 'a-1', b: 'd-1' }, says: 'a second miss on the floor does not arm it again', expect: (r) => (r.relicPoolFloorState?.lodestone?.armed === true ? 'armed again' : null) },
            { step: { do: 'flip', tileId: 'b-1' }, says: 'so the next first card lights nothing: once a floor', expect: (r, b) => lodestoneLit(r, b, []) }
        ]
    }
];
