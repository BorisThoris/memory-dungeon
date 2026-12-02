import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, isGone, isStanding, missesAre, room, turnsAre } from '../../shared/test-hall-kit';
import { crucibleTargetTileId } from '../../shared/crucible-rules';

/** Crucible Charge Inventory's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'crucible',
        title: 'The crucible',
        mechanic: 'Flip a card and use the crucible: its pair melts with no miss, turn or score, and every other face-down pair of its element is recast as the element it puts out, new faces in the same cells.',
        graphMechanicIds: ['inventory.crucible_charge'],
        tryThis: 'Flip a Fire card and press Crucible. Its pair melts, and the other Fire pair turns to Frost with faces you have never seen.',
        build: () => room(['a:e b:t c:e d:m', 'c:e d:m a:e b:t'], { run: { crucibleCharges: 1 } }),
        script: [
            { step: { do: 'flip', tileId: 'a-1' }, says: 'one card face up readies the crucible', expect: (r) => (crucibleTargetTileId(r) === 'a-1' ? null : 'the crucible is not aimed at the flipped card') },
            {
                step: { do: 'crucible' },
                says: 'pair a melts; pair c is Frost now, under new faces; Water and Grove stand untouched',
                expect: expectAll(isGone('a'), isStanding('b'), isStanding('d'), missesAre(3), turnsAre(0), (r) => {
                    const tiles = r.board?.tiles ?? [];
                    if (tiles.some((t) => t.state === 'hidden' && t.suit === 'ember')) return 'a Fire card is still face down';
                    const recast = tiles.filter((t) => t.pairKey.includes('crucible'));
                    if (recast.length !== 2 || recast.some((t) => t.suit !== 'bone' || t.state !== 'hidden')) return `recast ${recast.map((t) => t.suit).join(',')}`;
                    if (recast.some((t) => t.symbol === 'C')) return 'the recast pair kept its old face';
                    return r.crucibleCharges === 0 && r.board?.matchedPairs === 1 ? null : `crucibles ${r.crucibleCharges}, matched ${r.board?.matchedPairs}`;
                })
            }
        ]
    }
];
