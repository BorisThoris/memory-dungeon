import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { COMPASS_NEEDLE_ZONE_GUARD_FROM, WAYFINDING_POOL_FROM } from '../../shared/relic-pool-wayfinding';

/**
 * A 4x4 floor whose pairs `g` and `h` lie in one column each (cells 6 and 10, 7 and 11), and `a`, `b` and `c` on no
 * line with their partners. The G pair is the only Bone pair, so taking it pops no neighbour.
 */
const COMPASS_FLOOR = ['a:e b:t c:m d:e', 'e:t f:m g:b h:m', 'b:t a:e g:b h:m', 'c:m d:e e:t f:m'];

/** The Needle's light after a flip: null when exactly `ids` were lit by it, and the board told. */
const needleLit = (run: RunState, before: RunState, ids: readonly string[]): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'compass_needle');
    const lit = [...(run.lanternLitTileIds ?? [])].sort();
    if (ids.length === 0) return fired.length === 0 && lit.length === 0 ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
    return fired.length === 1 && fired[0]!.effect === 'reveal' && JSON.stringify(lit) === JSON.stringify([...ids].sort()) ? null : `lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
};

/** Compass Needle's rooms in the test hall (rules 117, `relic-pool-wayfinding.ts`; the Zone's guard from rules 118). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'compass-needle',
        title: 'Compass Needle: a first card lights a partner on its row or column',
        mechanic: 'From rules 117, while the Compass Needle is held, the first card of a turn lights its partner until the next flip when the two share a row or a column; a partner off its lines stays dark, and a turn’s second card lights nothing.',
        graphMechanicIds: ['inventory.compass_needle', 'board.lantern_light'],
        tryThis: 'You hold the Compass Needle. Turn the G in the second row: the G below it lights. Take it. Then open a turn on the A in the corner: its partner is on no line with it, so nothing lights.',
        build: () => room(COMPASS_FLOOR, { misses: 4, run: { relics: ['compass_needle'], runRulesVersion: WAYFINDING_POOL_FROM } }),
        script: [
            { step: { do: 'flip', tileId: 'g-1' }, says: 'the first card of the turn: its partner in the same column lights, and the board is told', expect: (r, b) => needleLit(r, b, ['g-2']) },
            { step: { do: 'turn', a: 'g-1', b: 'g-2' }, says: 'the lit partner is taken: a match', expect: (r, b) => ((r.board?.matchedPairs ?? 0) === (b.board?.matchedPairs ?? 0) + 1 ? null : `matched ${b.board?.matchedPairs} -> ${r.board?.matchedPairs}`) },
            { step: { do: 'flip', tileId: 'a-1' }, says: 'a first card whose partner lies on no line with it: nothing lights', expect: (r, b) => needleLit(r, b, []) },
            { step: { do: 'turn', a: 'a-1', b: 'h-1' }, says: 'the second card, though its partner lies below it, lights nothing: only a first card points', expect: (r, b) => (newTriggers(r, b).some((entry) => entry.id === 'compass_needle') ? 'the Needle fired on a second card' : null) }
        ]
    },
    {
        id: 'compass-needle-every-turn',
        title: 'Compass Needle: no floor limit',
        mechanic: 'The Compass Needle has no limit a floor: every turn that opens on a card with its partner on its row or column lights that partner.',
        graphMechanicIds: ['inventory.compass_needle'],
        tryThis: 'You hold the Compass Needle. Open a turn on the G, then on the H: both partners light, one after the other.',
        build: () => room(COMPASS_FLOOR, { misses: 4, run: { relics: ['compass_needle'], runRulesVersion: WAYFINDING_POOL_FROM } }),
        script: [
            { step: { do: 'flip', tileId: 'g-1' }, says: 'the G lights its partner', expect: (r, b) => needleLit(r, b, ['g-2']) },
            { step: { do: 'turn', a: 'g-1', b: 'g-2' }, says: 'a match', expect: (r) => (r.status === 'playing' ? null : `status ${r.status}`) },
            { step: { do: 'flip', tileId: 'h-1' }, says: 'the H lights its partner too: the Needle is not spent', expect: (r, b) => needleLit(r, b, ['h-2']) }
        ]
    },
    {
        id: 'compass-needle-zone',
        title: 'Compass Needle: no light on a Zone’s replayed turns',
        mechanic: 'From rules 118 the Compass Needle stands aside while a Zone’s close replays the turns it held: those turns were decided in the Zone, so a light on them would show nothing the player could still use. Rules 117 lit there too.',
        graphMechanicIds: ['inventory.compass_needle', 'power.ignition_zone'],
        tryThis: 'You hold the Compass Needle and arrive at a combo of sixteen. Ignite the Zone, turn both G cards, both H cards, then an A and a B. As the Zone closes it plays the G and H pairs, each on one column: nothing lights.',
        build: () => room(COMPASS_FLOOR, { misses: 4, streak: 16, run: { relics: ['compass_needle'], runRulesVersion: COMPASS_NEEDLE_ZONE_GUARD_FROM } }),
        script: [
            { step: { do: 'ignite' }, says: 'the Zone opens for three pairs', expect: (r) => (r.zone?.pairs === 3 ? null : `zone ${JSON.stringify(r.zone)}`) },
            { step: { do: 'zoneFlip', tileId: 'g-1' }, says: 'a card turned in the Zone: nothing resolves, and the Needle shows nothing', expect: (r, b) => needleLit(r, b, []) },
            { step: { do: 'zoneFlip', tileId: 'g-2' }, says: 'its partner', expect: (r) => (r.board?.flippedTileIds.length === 2 ? null : `up ${r.board?.flippedTileIds.length}`) },
            { step: { do: 'zoneFlip', tileId: 'h-1' }, says: 'a third card', expect: (r) => (r.board?.flippedTileIds.length === 3 ? null : `up ${r.board?.flippedTileIds.length}`) },
            { step: { do: 'zoneFlip', tileId: 'h-2' }, says: 'a fourth', expect: (r) => (r.board?.flippedTileIds.length === 4 ? null : `up ${r.board?.flippedTileIds.length}`) },
            { step: { do: 'zoneFlip', tileId: 'a-1' }, says: 'a fifth', expect: (r) => (r.board?.flippedTileIds.length === 5 ? null : `up ${r.board?.flippedTileIds.length}`) },
            {
                step: { do: 'zoneFlip', tileId: 'b-1' },
                says: 'the last card closes the Zone: it plays the G and H pairs, each on one column, and the Needle lights neither',
                expect: (r, b) => (r.zone === null && (r.board?.matchedPairs ?? 0) >= 2 && r.zoneReplaying === undefined ? needleLit(r, b, []) : `zone ${JSON.stringify(r.zone)}, matched ${r.board?.matchedPairs}`)
            }
        ]
    }
];
