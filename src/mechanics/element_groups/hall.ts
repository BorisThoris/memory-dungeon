import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, realmEventIs, realmRun, room, tileById } from '../../shared/test-hall-kit';

/** Elemental Groups's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'element-fire',
        title: 'Fire',
        mechanic: 'The suits are the elements, and a matched group casts its own. An ember group is Fire: it burns vines, ice and snow off the face-down cards within two steps of every card in the group, for nothing.',
        graphMechanicIds: ['board.element_groups'],
        tryThis: 'c-2 is vined and d-2 frozen, out of reach of a plain match. Match a: its pop takes e, and the fire from all four cards burns both clear.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], {
                run: realmRun('frost', 'calm'),
                tiles: (tiles) => tiles.map((t) => (t.id === 'c-2' ? { ...t, vined: true } : t.id === 'd-2' ? { ...t, frost: 3 } : t))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the fire group burns the vine and the ice away',
                expect: expectAll(realmEventIs('scorch'), (r) => (tileById(r, 'c-2')?.vined == null && tileById(r, 'd-2')?.frost == null ? null : `c-2 vined ${tileById(r, 'c-2')?.vined}, d-2 frost ${tileById(r, 'd-2')?.frost}`), (r) => ((r.elementCastsThisFloor ?? 0) === 1 ? null : `casts ${r.elementCastsThisFloor}`))
            }
        ]
    },
    {
        id: 'element-water',
        title: 'Water',
        mechanic: 'A tide group is Water: it puts out every fire within two steps of the group and washes the face-down cards it reaches one place along.',
        graphMechanicIds: ['board.element_groups'],
        tryThis: 'e-1, a fire card, is burning. Match b: the water puts the fire out and the cards around it drift.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: realmRun('tide', 'calm'), tiles: (tiles) => tiles.map((t) => (t.id === 'e-1' ? { ...t, fuse: 2 } : t)) }),
        script: [
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'the fire is out and the cards around the group have moved',
                expect: expectAll(realmEventIs('wash'), (r) => (tileById(r, 'e-1')?.fuse == null ? null : 'e-1 still burning'), (r, b) => {
                    const moved = (r.board?.tiles ?? []).filter((t, i) => t.state === 'hidden' && b.board!.tiles[i]?.id !== t.id);
                    return moved.length >= 2 ? null : `${moved.length} cards moved`;
                })
            }
        ]
    }
];
