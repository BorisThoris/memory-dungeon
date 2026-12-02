import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Elemental Resonance: the elements stack without a cap a streak of one element primes and a different element matched next reacts with it.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.element_resonance',
    node: {
        label: 'Elemental Resonance',
        kind: 'board',
        role: 'the_elements_stack_without_a_cap_a_streak_of_one_element_primes_and_a_different_element_matched_next_reacts_with_it',
        evidence: [
            'src/shared/element-resonance-rules.ts',
            'src/shared/realm-weather-rules.ts',
            'src/shared/realm-carryover-rules.ts',
            'src/renderer/components/ElementResonanceStrip.tsx'
        ],
        reads: ['tileStates', 'realmId', 'elementResonance', 'elementStreak', 'realmStillTurns'],
        writes: [
            'tileStates',
            'gold',
            'elementResonance',
            'elementStreak',
            'elementReactionsThisFloor',
            'realmStillTurns',
            'realmLitTileIds',
            'lastRealmEvent'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'a-reaction-only-frees-lights-charges-or-pays',
            'realm-guard-frees-holds-that-leave-no-pair'
        ],
        tests: [
            'src/shared/element-resonance-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.element_resonance',
            kind: 'triggers',
            label: 'every match stacks its element and links the streak, a miss sheds a stack and breaks it'
        },
        {
            source: 'board.element_resonance',
            target: 'board.element_groups',
            kind: 'modifies',
            label: 'every tier of an element\'s resonance is a step of reach on its cast'
        },
        {
            source: 'board.element_resonance',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the resonance strip counts every element\'s stacks and the streak in hand, each reaction stamps its name and potency, and every card gives off its element'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 269,
        present: ['resonanceAfterMatch', 'resonanceAfterMiss', 'resonanceTier', 'STREAK_PRIMED', 'ELEMENT_REACTIONS', 'resolveElementReaction', 'reactionPotency', 'elementResonance', 'elementStreak', 'realmStillTurns', 'attunementGoldBonus', 'realmBacklashRuns', 'deepenFloorDeck', 'ElementResonanceStrip', 'elementPopSpec', 'resolveReactionBurst'],
        note: 'Resonance, reactions and depth (2026-10-02). The owner: expand the elemental system, make the elements infinitely stacking - keep picking the same zone or element and it should stack without end - have the cards show their type through the particle system, and make the alchemy combinations matter; theorycraft it first. The theory is in docs/REALMS.md. Three numbers lost their caps: every pair matched of an element is a stack of its resonance for the run (score on its matches, a step of cast reach a tier at 2, 6, 12, 20 ... stacks), a card’s charge is a count and a cast charges its own kind a step short of its reach, and attunement is the realm’s depth: a level a clear, two a clean one, every other realm fading by one, with gold that keeps climbing, the realm’s element taking over a pair of the floor a level, and the realm striking back at misses from wild at depth three and calm at six. Alchemy got a body: two matches of one element in a row prime the streak, and a different element matched next spends it as one of six reactions - Steam lights cards, Blaze burns every vine for gold, Thaw frees all ice for score, Freeze-over holds the floor still, Flood feeds both elements, Frostbloom charges the cards nearest. Measured with the soak, 60 seeds a player, before and after: careful 27.0 floors a run to 28.5 and 15.6 gold a floor to 19.5, average 10.2 to 10.0 and 11.6 to 12.8, sloppy 2.4 to 2.5; a first cut that counted the streak in pairs reacted on 42% of turns and paid two and a half times the gold, so the streak counts turns, a charge pays a gold in four and the deep gold step is a twentieth. No census row: realm-free census floors. Then the owner said what was meant: the reactions should be the chain reaction, not sit beside it. So on a realm floor a plain match takes its own pair and nothing pops, and a reaction bursts the nearest pairs of the two elements that met, as many of each as its potency (elementPopSpec, resolveReactionBurst); a run with no realm keeps the contact pop. Measured: the old contact rule under a reaction popped nothing 42% of the time, so the burst takes the nearest pairs; careful 28.5 floors to 30.8, average 10.0 to 11.2, sloppy 2.5 to 1.7.'
    },
    census: {
        exemption: {
            generation: 269,
            reason: 'Resonance, the streak and the reactions live on realm floors, and the census builds realm-free floors to measure the pair curve. The whole-run soak requires a reaction, a stack past five, a card holding more than one charge and a realm deeper than the old cap of three, and checks every turn that a reaction spent a primed streak; eight test hall rooms walk the stacks, each of the six reactions and a deep realm striking back.'
        }
    },
    hall: { rooms: [
        'featured-amplified-reaction',
        'featured-calm-reaction',
        'element-resonance',
        'element-steam',
        'element-flood',
        'element-frost',
        'element-grove',
        'element-blaze',
        'element-thaw',
        'element-freezeover',
        'element-frostbloom'
    ] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'element_resonance',
                title: tr.s('Resonance and reactions'),
                description:
                    tr.s('The elements **stack, and never stop**. Every pair you match of an element - the pairs its pop takes too - is a stack of its **resonance** for the whole run, and the strip beside the board counts all four. Each stack is score on that element\u2019s matches, and every **tier** (at 2, 6, 12, 20, 30 stacks and on) widens its cast by a step. A card you miss sheds a stack of its element. ') +
                    tr.s('Match the **same element again** and you build a **streak**, floor to floor; a miss breaks it. At two in a row the streak is **primed**, and the next match of a **different** element spends it: the two elements **react**. The potency is the streak, plus half the spent element\u2019s tier, plus half your depth in the Thunder Spire. ') +
                    tr.s('**Every amplified streak reaction bursts cards**: as many pairs of each of the two elements as its potency, the nearest to your match first, gone from the floor and paid as a pop at your combo\u2019s rung. A plain match pops nothing. On top of the burst, each reaction does its own thing. ') +
                    tr.s('**Steam** (fire and water) shows that many of the nearest faces until your next flip. **Blaze** (fire and grove) burns every vine on the floor and pays a gold for every two of its potency. **Thaw** (fire and frost) frees every card of ice and snow and scores 25 times its potency squared. **Freeze-over** (water and frost) holds the floor still for its potency plus one turns: no weather, no backlash, no frostbite, no fuse burning down. **Flood** (water and grove) adds its potency to both elements\u2019 resonance. **Frostbloom** (frost and grove) charges that many of the nearest cards. ') +
                    tr.s('So every turn asks: the same element again, and deeper - or a different one now, and the reaction.')
            }
        }
    }
});
