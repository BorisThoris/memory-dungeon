import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { EIGHT_PAIRS, EIGHT_PAIRS_THAWED, expectAll, finishable, frostIs, order, positionOf, realmEventIs, realmRun, room, statusIs, tileById } from '../../shared/test-hall-kit';
import { tileCharge } from '../../shared/element-alchemy-rules';

/** Realm Weather's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'realm-frostbite',
        title: 'Frostbite',
        mechanic: 'In the Frozen Reach a miss can freeze at least two complete pairs together, with another pair free. New ice joins the current expiry.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss a against b, then try to turn a: it is frozen. Two more turns and the ice is gone.',
        build: () => room(['a:m b:t c:t d:m', 'e:e f:b a:m b:t', 'c:t d:m e:e f:b'], { misses: 4, run: realmRun('frost', 'calm') }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'both cards freeze for two turns, each with its partner: two whole pairs', expect: expectAll(frostIs('a-1', 2), frostIs('b-1', 2), realmEventIs('frostbite'), (r) => (r.realmFrozenThisFloor === 4 ? null : `frozen ${r.realmFrozenThisFloor}`)) },
            { step: { do: 'flip', tileId: 'a-1' }, says: 'a frozen card will not turn', expect: (r) => ((r.board?.flippedTileIds.length ?? 0) === 0 ? null : 'the frozen card turned') },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a turn later the ice is thinner', expect: expectAll(frostIs('a-1', 1), frostIs('c-1', 1)) },
            { step: { do: 'miss', a: 'e-1', b: 'f-1' }, says: 'and then it is gone', expect: expectAll(frostIs('a-1', undefined), frostIs('b-1', undefined)) }
        ]
    },
    {
        id: 'realm-frost-cohort',
        title: 'Frostbite takes whole pairs, and fire melts it',
        mechanic: 'A miss in the Frozen Reach freezes no Fire card (fire melts frost) and no Frost card (it drinks the cold); the ice it lays covers at least two complete pairs of the cards it can hold, never one lone card, with another pair free.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss the fire card a against the water card b: a stays free, and b freezes with its partner and the other water pair, all four for two turns. Miss frost against fire: neither freezes, and the frost card takes a charge.',
        build: () => room(['a:e b:t c:b d:e', 'e:t f:b a:e b:t', 'c:b d:e e:t f:b'], { misses: 5, run: realmRun('frost', 'calm') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the fire card melts the frost; the water card freezes, and the ice takes both water pairs whole',
                expect: expectAll(
                    frostIs('a-1', undefined),
                    frostIs('b-1', 2), frostIs('b-2', 2), frostIs('e-1', 2), frostIs('e-2', 2),
                    realmEventIs('frostbite'),
                    (r) => (r.realmFrozenThisFloor === 4 ? null : `frozen ${r.realmFrozenThisFloor}, expected the cohort's 4`),
                    (r) => ((r.board?.tiles ?? []).filter((t) => (t.frost ?? 0) > 0).every((t) => t.suit === 'tide') ? null : 'a card that is not water froze'),
                    (r) => ([...(r.lastRealmEvent?.tileIds ?? [])].sort().join() === 'b-1,b-2,e-1,e-2' ? null : `the frostbite named ${r.lastRealmEvent?.tileIds.join(',')}`)
                )
            },
            {
                step: { do: 'miss', a: 'c-1', b: 'd-1' },
                says: 'frost against fire: neither freezes, the frost card drinks the cold, and the water pairs\' ice thins',
                expect: expectAll(
                    frostIs('c-1', undefined), frostIs('d-1', undefined),
                    (r) => (tileCharge(tileById(r, 'c-1')!) === 1 ? null : `c-1 holds ${tileCharge(tileById(r, 'c-1')!)} charges, expected 1`),
                    frostIs('b-1', 1), frostIs('e-2', 1),
                    (r) => (r.realmFrozenThisFloor === 4 ? null : `frozen ${r.realmFrozenThisFloor}, expected still 4`)
                )
            },
            { step: { do: 'miss', a: 'f-1', b: 'd-2' }, says: 'a turn later the ice is gone', expect: expectAll(frostIs('b-1', undefined), frostIs('b-2', undefined), frostIs('e-1', undefined), frostIs('e-2', undefined)) },
            { step: { do: 'clear' }, says: 'every pair can be turned again, and the floor clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'realm-blizzard',
        title: 'Blizzard',
        mechanic: 'On a raging floor the realm keeps its own clock: every third turn in the Frozen Reach a blizzard slides one row of face-down cards with the wind and snows their backs over.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Take three turns on a raging floor and watch the third slide a row and bury its suits in snow.',
        build: () => room(EIGHT_PAIRS, { level: 6, misses: 5, run: realmRun('frost', 'raging') }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'turn one, no weather', expect: (r) => (r.realmWeatherThisFloor === 0 ? null : 'weather on turn one') },
            { step: { do: 'missAny' }, says: 'turn two, no weather', expect: (r) => (r.realmWeatherThisFloor === 0 ? null : 'weather on turn two') },
            {
                step: { do: 'miss', a: 'e-1', b: 'f-1' },
                says: 'turn three: a row slides and its backs are snowed over',
                expect: expectAll(realmEventIs('blizzard'), (r, b) => {
                    const snowed = (r.board?.tiles ?? []).map((t, index) => ({ t, index })).filter(({ t }) => t.snowed);
                    if (snowed.length < 2) return `${snowed.length} cards snowed`;
                    const cols = r.board!.columns;
                    if (new Set(snowed.map(({ index }) => Math.floor(index / cols))).size !== 1) return 'snow on more than one row';
                    return order(r) !== order(b) ? null : 'no card moved';
                })
            }
        ]
    },
    {
        id: 'realm-current',
        title: 'The current',
        mechanic: 'Every second turn on a raging Drowned Vault the tide runs one column of face-down cards down a step, the bottom card to the top, and sweeps across the room.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'One turn into a raging floor, match c: the tide runs the first column down a step.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 4, run: realmRun('tide', 'raging', { turnsThisFloor: 1 }) }),
        script: [
            {
                // Grove can hold a card, but the elemental current still moves this unanchored column.
                step: { do: 'match', pairKey: 'c' },
                says: 'turn two: the first column runs down a step, the bottom card to the top',
                expect: expectAll(realmEventIs('current'), (r, b) => {
                    const cols = b.board!.columns;
                    const column = b.board!.tiles.map((t, i) => ({ t, i })).filter(({ t, i }) => i % cols === 0 && t.state === 'hidden' && t.pairKey !== 'c');
                    return column.every(({ t }, k) => r.board!.tiles[column[(k + 1) % column.length]!.i]!.id === t.id)
                        ? null
                        : `column 0 reads ${[0, 4, 8].map((i) => r.board!.tiles[i]!.id).join(',')}`;
                })
            }
        ]
    },
    {
        id: 'realm-lightning',
        title: 'Lightning',
        mechanic: 'Every third turn on a raging Thunder Spire lightning strikes twice: two swaps of face-down cards, all four left lit until the next flip.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Two turns into a raging floor, match c: lightning swaps two pairs of cards, and they show where they landed.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 5, run: realmRun('storm', 'raging', { turnsThisFloor: 2 }) }),
        script: [
            {
                step: { do: 'match', pairKey: 'c' },
                says: 'turn three: four cards swap and stay lit',
                expect: expectAll(realmEventIs('lightning'), (r, b) => {
                    const lit = r.lastRealmEvent?.tileIds ?? [];
                    if (lit.length !== 4) return `${lit.length} lit`;
                    return lit.every((id) => positionOf(r, id) !== positionOf(b, id)) ? null : 'a lit card did not move';
                })
            },
            { step: { do: 'flip', tileId: 'd-1' }, says: 'the next flip puts the light out', expect: (r) => ((r.realmLitTileIds ?? []).length === 0 ? null : 'still lit') }
        ]
    },
    {
        id: 'realm-whiteout',
        title: 'Whiteout',
        mechanic: 'Every third weather of a floor is the realm\u2019s peak; the Frozen Reach\u2019s is a whiteout that snows over every face-down card.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Two blizzards have blown already. Take one turn: the whiteout buries every suit on the board.',
        build: () => room(EIGHT_PAIRS_THAWED, { level: 6, misses: 3, run: realmRun('frost', 'raging', { realmWeatherThisFloor: 2, turnsThisFloor: 2 }) }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the peak: every face-down card is snowed over',
                expect: expectAll(realmEventIs('whiteout'), (r) =>
                    (r.board?.tiles ?? []).filter((t) => t.state === 'hidden').every((t) => t.snowed) ? null : 'a face-down card has no snow', (r) =>
                    r.realmPeaksThisFloor === 1 ? null : `peaks ${r.realmPeaksThisFloor}`)
            }
        ]
    },
    {
        id: 'realm-thunderclap',
        title: 'Thunderclap',
        mechanic: 'The Thunder Spire\u2019s peak lights a whole row of face-down cards until the next flip, and moves nothing.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Two strikes have fallen. Take one turn: a whole row shows its faces. Read it before you flip.',
        build: () => room(EIGHT_PAIRS, { level: 6, misses: 3, run: realmRun('storm', 'raging', { realmWeatherThisFloor: 2, turnsThisFloor: 2 }) }),
        script: [
            {
                // A match, not a miss: a raging storm throws a miss's cards, and this peak moves nothing.
                step: { do: 'match', pairKey: 'a' },
                says: 'a whole row lit, and nothing moved',
                expect: expectAll(realmEventIs('thunderclap'), (r) => ((r.realmLitTileIds ?? []).length === 4 ? null : `${(r.realmLitTileIds ?? []).length} lit`), (r, b) =>
                    order(r) === order(b) ? null : 'a card moved')
            }
        ]
    },
    {
        id: 'realm-undertow',
        title: 'Undertow',
        mechanic: 'A raging Drowned Vault strikes back at a miss: the undertow drags each card it showed one cell down its column.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss a against b along the top row: each is dragged a cell down, and the cards below rise to take their places.',
        build: () => room(['a:e b:b c:m d:t', 'e:e f:b a:e b:b', 'c:m d:t e:e f:b'], { misses: 4, run: realmRun('tide', 'raging') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'both cards are dragged one cell down',
                expect: expectAll(realmEventIs('undertow'), (r, b) => {
                    const cols = b.board!.columns;
                    const a = positionOf(b, 'a-1');
                    const bb = positionOf(b, 'b-1');
                    if (positionOf(r, 'a-1') !== a + cols) return `a-1 at ${positionOf(r, 'a-1')}, expected ${a + cols}`;
                    if (positionOf(r, 'b-1') !== bb + cols) return `b-1 at ${positionOf(r, 'b-1')}, expected ${bb + cols}`;
                    return r.realmBacklashesThisFloor === 1 ? null : `backlashes ${r.realmBacklashesThisFloor}`;
                })
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'realm-static',
        title: 'Static',
        mechanic: 'A raging Thunder Spire strikes back at a miss: static throws each card it showed across the board, swapped with a card of another pair, and lights neither.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss a against b: both are thrown somewhere else, and nothing shows you where.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 4, run: realmRun('storm', 'raging') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'both cards are thrown elsewhere, unlit',
                expect: expectAll(realmEventIs('static'), (r, b) => {
                    if (positionOf(r, 'a-1') === positionOf(b, 'a-1') || positionOf(r, 'b-1') === positionOf(b, 'b-1')) return 'a missed card stayed put';
                    if ((r.realmLitTileIds ?? []).length > 0) return 'static lit a card';
                    const into = (id: string) => r.board!.tiles[positionOf(b, id)]!;
                    if (into('a-1').pairKey === 'a' || into('b-1').pairKey === 'b') return 'a card swapped with its own pair';
                    return null;
                }, finishable)
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    }
];
