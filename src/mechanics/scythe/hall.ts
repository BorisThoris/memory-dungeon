import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { HARVEST_POOL_FROM } from '../../shared/relic-pool-harvest';

/**
 * Twelve pairs on a checkerboard of grove and frost, so a match takes its own pair and nothing else at the start of a floor;
 * no pair lies in one row or column. Nearest the B cards (cells 1 and 8), with the A pair turned, lies the E pair (4, 7).
 */
const SCYTHE_FLOOR = ['a:m b:b c:m d:b e:m f:b', 'f:b e:m b:b a:m d:b c:m', 'g:m h:b i:m j:b k:m l:b', 'l:b k:m h:b g:m j:b i:m'];

const gone = (run: RunState, pairKey: string): boolean => (run.board?.tiles ?? []).filter((tile) => tile.pairKey === pairKey).every((tile) => tile.state === 'removed' || tile.state === 'matched');

/** The Scythe after a turn: null when it reaped exactly the pair `pairKey` (none when null), and the board was told. */
const reaped = (run: RunState, before: RunState, pairKey: string | null): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'scythe');
    if (pairKey == null) return fired.length === 0 ? null : `reaped ${JSON.stringify(fired)}`;
    return fired.length === 1 && fired[0]!.effect === 'pop' && gone(run, pairKey) ? null : `triggers ${JSON.stringify(fired)}, ${pairKey} gone: ${gone(run, pairKey)}`;
};

/** The Scythe's room in the test hall (rules 126, `relic-pool-harvest.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'scythe',
        title: 'Scythe: every second match reaps a pair you have not turned',
        mechanic: 'From rules 126, while the Scythe is held, every second match the player makes on a floor takes the nearest pair neither of whose cards has been turned since the study off the board, with no turn and no score, up to three times a floor.',
        graphMechanicIds: ['inventory.scythe', 'core.board_turn_resolution'],
        tryThis: 'You hold the Scythe. Take the A pair: nothing happens. Take the B pair, your second match: the Scythe reaps the E pair, the pair nearest the B cards that you have not turned. Take the C pair, your third match: nothing is reaped.',
        build: () => room(SCYTHE_FLOOR, { misses: 4, run: { relics: ['scythe'], runRulesVersion: HARVEST_POOL_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'the floor’s first match: nothing is reaped', expect: (r, b) => reaped(r, b, null) },
            { step: { do: 'turn', a: 'b-1', b: 'b-2' }, says: 'the second match: the Scythe takes the E pair, the nearest pair not turned since the study, and the board is told', expect: (r, b) => reaped(r, b, 'e') },
            { step: { do: 'turn', a: 'c-1', b: 'c-2' }, says: 'the third match is off the beat: nothing is reaped', expect: (r, b) => reaped(r, b, null) }
        ]
    }
];
