import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room, statusIs } from '../../shared/test-hall-kit';
import type { RunState } from '../../shared/contracts';

/** The Warden's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'warden-redeal',
        title: 'The Warden re-deals on turn five',
        mechanic: "On the Warden's floor every fifth turn deals the face-down cards again among their cells; a pinned card stays where it is.",
        graphMechanicIds: ['hazard.warden'],
        tryThis: 'Pin a-1 and miss once on the fifth turn: the face-down cards are dealt again, the pin holds a-1 in place.',
        build: () =>
            room(['a:e b:t c:m d:b', 'c:m d:b a:e b:t'], { level: 60, misses: 4, board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' }, run: { turnsThisFloor: 4 } }),
        script: [
            { step: { do: 'pin', tileId: 'a-1' }, says: 'a-1 carries a pin', expect: (r) => (r.pinnedTileIds.includes('a-1') ? null : 'a-1 is not pinned') },
            {
                step: { do: 'missAny' },
                says: 'the fifth turn re-deals the face-down cards, and the pinned card stays',
                expect: (r, b) => {
                    if (r.wardenRedealsThisFloor !== 1) return `re-deals ${String(r.wardenRedealsThisFloor)}`;
                    const at = (run: RunState) => run.board?.tiles.findIndex((t) => t.id === 'a-1');
                    return at(r) === at(b) ? null : `a-1 moved from ${at(b)} to ${at(r)}`;
                }
            }
        ]
    },
    {
        id: 'warden-deals-again',
        title: 'Behind the wild door the Warden deals again',
        mechanic: 'Met behind the wild or raging door, the Warden is not beaten by an empty board: it deals fresh pairs into the cleared cells, and the floor goes on.',
        graphMechanicIds: ['hazard.warden'],
        tryThis: 'Clear both pairs of this wild Warden: two fresh pairs are dealt into their cells, and the floor is still yours to finish.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 60, misses: 4, board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' }, run: { realmSeverity: 'wild' } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'one pair taken', expect: statusIs('playing') },
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'the board is empty, and the Warden deals again',
                expect: (r) => {
                    const hidden = (r.board?.tiles ?? []).filter((t) => t.state === 'hidden').length;
                    return r.status === 'playing' && r.wardenDealsAgainThisFloor === 1 && hidden === 4 ? null : `status ${r.status}, dealt ${String(r.wardenDealsAgainThisFloor)}, hidden ${hidden}`;
                }
            }
        ]
    }
];
