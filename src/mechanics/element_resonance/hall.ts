import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, isGone, isStanding, reactedOnce, realmRun, resonanceIs, room, SIX_ELEMENTS, statusIs, streakIs } from '../../shared/test-hall-kit';

/** Elemental Resonance's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'featured-amplified-reaction', title: 'Featured elemental circuit',
        mechanic: 'Two matching element pairs prime a reaction; the catalyst secures the featured score reward.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Match a, then c, then b: Fire, Fire, Water.',
        build: () => room(SIX_ELEMENTS, { board: { featuredObjectiveId: 'amplified_reaction' }, run: realmRun('storm', 'calm') }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'first primer', expect: streakIs('ember', 1) },
            { step: { do: 'match', pairKey: 'c' }, says: 'second primer', expect: streakIs('ember', 2) },
            { step: { do: 'match', pairKey: 'b' }, says: 'goal secured by Steam', expect: r => r.amplifiedGoalThisFloor ? null : 'goal not secured' },
            { step: { do: 'clear' }, says: 'featured reward pays on clear', expect: r => r.lastLevelResult?.featuredObjectiveCompleted ? null : 'featured reward missing' }
        ]
    },
    {
        id: 'featured-calm-reaction', title: 'Featured Water and Ice ribbon',
        mechanic: 'Water, Water, Ice makes Freeze-over and secures the calm-hazards featured score reward.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Match a, then c, then b: Water, Water, Ice.',
        build: () => room(SIX_ELEMENTS.map(row => row.replace(/:e/g, ':t').replace(/b:t/g, 'b:b').replace(/d:t/g, 'd:b')), { board: { featuredObjectiveId: 'calm_reaction' }, run: realmRun('storm', 'calm') }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'first Water primer', expect: streakIs('tide', 1) },
            { step: { do: 'match', pairKey: 'c' }, says: 'second Water primer', expect: streakIs('tide', 2) },
            { step: { do: 'match', pairKey: 'b' }, says: 'Freeze-over calms hazards', expect: r => r.calmGoalThisFloor && (r.realmStillTurns ?? 0) > 0 ? null : 'realm not calmed' },
            { step: { do: 'clear' }, says: 'featured reward pays on clear', expect: r => r.lastLevelResult?.featuredObjectiveCompleted ? null : 'featured reward missing' }
        ]
    },
    {
        id: 'element-resonance',
        title: 'Resonance: the elements stack',
        mechanic: 'Every pair matched of an element is a stack of it for the run, with no cap; a plain match takes its own pair and nothing else, and is one link of the streak. A missed card sheds a stack of its element and loses its charge, and the miss breaks the streak.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Water already stands at 40 stacks. Match a (fire): one pair, one stack, one link, and nothing pops with it. Miss a water card: water sheds a stack and the streak is gone. Match water: it climbs again, past forty.',
        build: () => room(SIX_ELEMENTS, { misses: 4, run: realmRun('storm', 'calm', { elementResonance: { tide: 40 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the match is a stack of fire and a link in hand, and the other fire pair stands: nothing pops without a reaction', expect: expectAll(isStanding('c'), resonanceIs('ember', 1), streakIs('ember', 1)) },
            { step: { do: 'miss', a: 'b-1', b: 'e-1' }, says: 'the missed water card sheds a stack of water, and the streak breaks', expect: expectAll(resonanceIs('tide', 39), resonanceIs('ember', 1), streakIs(null)) },
            { step: { do: 'match', pairKey: 'b' }, says: 'water stacks on, with no cap to stop at', expect: expectAll(isStanding('d'), resonanceIs('tide', 40), streakIs('tide', 1)) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-steam',
        title: 'Steam: fire meets water',
        mechanic: 'Two matches of one element in a row prime the streak. A different element matched next spends it: the two react, with a potency of the links in hand plus half the spent element\'s tier, and the reaction bursts that many of the nearest pairs of each of its two elements - the only pop there is. Fire and water make Steam: that many face-down cards nearest the match also show their faces until the next flip.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'One fire match is in hand from the floor above. Match fire again (a): nothing pops. Then a water pair (b): Steam bursts the other fire pair and the other water pair, and two cards beside the match show their faces.',
        build: () => room(SIX_ELEMENTS, { run: realmRun('storm', 'calm', { elementStreak: { suit: 'ember', links: 1 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'two links: the streak is primed, nothing has reacted, and nothing popped', expect: expectAll(streakIs('ember', 2), isStanding('c'), (r) => ((r.elementReactionsThisFloor ?? 0) === 0 ? null : 'reacted early')) },
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'water on the primed fire is Steam at potency two: the other fire pair and the other water pair burst, two faces lit, and the hand is water now',
                expect: expectAll(reactedOnce('steam', 2), isGone('c'), isGone('d'), streakIs('tide', 1), (r) => ((r.realmLitTileIds ?? []).length >= 2 ? null : `lit ${(r.realmLitTileIds ?? []).length}`))
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-flood',
        title: 'Flood: water meets grove',
        mechanic: 'Water and grove make a Flood: both elements gain its potency in resonance. The potency is the links in hand plus half the spent element\'s tier, so deep water floods deeper.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Two water matches are in hand and water stands at six stacks (tier two). Match the grove pair (e): the Flood is potency three, it bursts both water pairs, and both elements rise by three.',
        build: () => room(SIX_ELEMENTS, { run: realmRun('storm', 'calm', { elementStreak: { suit: 'tide', links: 2 }, elementResonance: { tide: 6, moss: 1 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'e' }, says: 'water rises by three and by the two pairs the Flood burst, and grove by its pair and three', expect: expectAll(reactedOnce('flood', 3), isGone('b'), isGone('d'), resonanceIs('tide', 11), resonanceIs('moss', 5)) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    }
];
