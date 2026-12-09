import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { WORKSHOP_POOL_FROM } from '../../shared/relic-pool-workshop';

/** A 4x2 floor, one pair to a suit, so no match pops a neighbour and every partner lies apart from its card. */
const LOUPE_FLOOR = ['a:e b:t c:m d:b', 'b:t a:e d:b c:m'];

/** The Loupe after a peek: null when exactly `ids` were shown by it (and the board told), or nothing at all when `ids` is empty. */
const loupeShown = (run: RunState, before: RunState, ids: readonly string[]): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'jewelers_loupe');
    const lit = [...(run.lanternLitTileIds ?? [])].filter((id) => !(before.lanternLitTileIds ?? []).includes(id)).sort();
    if (ids.length === 0) return fired.length === 0 && lit.length === 0 ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
    return fired.length === 1 && fired[0]!.effect === 'reveal' && JSON.stringify(lit) === JSON.stringify([...ids].sort()) ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
};

/** The Jeweler's Loupe's room in the test hall (rules 120, `relic-pool-workshop.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'jewelers-loupe',
        title: 'Jeweler’s Loupe: a peek shows the partner too',
        mechanic: 'From rules 120, while the Jeweler’s Loupe is held, the first two peeks of each floor also show the peeked card’s partner until the next flip. A third peek shows only its own card.',
        graphMechanicIds: ['inventory.jewelers_loupe', 'power.peek'],
        tryThis: 'You hold the Jeweler’s Loupe and three peeks. Peek at an A card: the other A lights. Take the pair. Peek at a B card: the other B lights. Take it. Peek at a C card: only the C card shows, since the Loupe has shown two partners this floor.',
        build: () => room(LOUPE_FLOOR, { misses: 4, run: { relics: ['jewelers_loupe'], runRulesVersion: WORKSHOP_POOL_FROM, peekCharges: 3 } }),
        script: [
            { step: { do: 'peek', tileId: 'a-1' }, says: 'the peek shows the A card, and the Loupe lights its partner', expect: (r, b) => loupeShown(r, b, ['a-2']) },
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'the pair the peek found is taken', expect: (r, b) => ((r.board?.matchedPairs ?? 0) === (b.board?.matchedPairs ?? 0) + 1 ? null : `matched ${b.board?.matchedPairs} -> ${r.board?.matchedPairs}`) },
            { step: { do: 'peek', tileId: 'b-1' }, says: 'the second peek of the floor shows the B card’s partner too', expect: (r, b) => loupeShown(r, b, ['b-2']) },
            { step: { do: 'turn', a: 'b-1', b: 'b-2' }, says: 'the B pair is taken', expect: (r, b) => ((r.board?.matchedPairs ?? 0) === (b.board?.matchedPairs ?? 0) + 1 ? null : `matched ${b.board?.matchedPairs} -> ${r.board?.matchedPairs}`) },
            { step: { do: 'peek', tileId: 'c-1' }, says: 'a third peek shows only its own card: the Loupe has shown its two this floor', expect: (r, b) => ((r.peekRevealedTileIds ?? []).includes('c-1') ? loupeShown(r, b, []) : 'the peek did not show c-1') }
        ]
    }
];
