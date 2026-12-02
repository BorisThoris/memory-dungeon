import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Elemental Alchemy: every card is its suit s element it drinks its own element and is empowered and puts out the one its element beats.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.element_alchemy',
    node: {
        label: 'Elemental Alchemy',
        kind: 'board',
        role: 'every_card_is_its_suit_s_element_it_drinks_its_own_element_and_is_empowered_and_puts_out_the_one_its_element_beats',
        evidence: [
            'src/shared/element-alchemy-rules.ts',
            'src/shared/realm-weather-rules.ts',
            'src/shared/element-group-rules.ts',
            'src/renderer/components/ElementCardBack.tsx'
        ],
        reads: ['tileStates', 'realmId'],
        writes: [
            'tileStates',
            'gold',
            'elementEmpoweredThisFloor',
            'elementNeutralizedThisFloor',
            'lastRealmEvent'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['alchemy-only-ever-stops-an-element-acting', 'realm-guard-frees-holds-that-leave-no-pair'],
        tests: [
            'src/shared/element-alchemy-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.element_alchemy',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'every back is made of its element, an empowered card glows, the empowered, neutralized and released stamps'
        },
        {
            source: 'board.element_alchemy',
            target: 'board.element_groups',
            kind: 'modifies',
            label: 'a cast meets the cards it reaches: kin drink it, a counter puts it out, a hold spent on either holds nothing'
        },
        {
            source: 'board.element_resonance',
            target: 'board.element_alchemy',
            kind: 'modifies',
            label: 'a charged card matched adds its charge to its element\'s stacks, and a frostbloom charges the cards nearest the match'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 268,
        present: ['elementAlchemy', 'elementLands', 'ELEMENT_NEUTRALIZES', 'CHARGES_PER_GOLD', 'tileCharge', 'chargeKin', 'elementEmpoweredThisFloor', 'elementNeutralizedThisFloor', 'ElementCardBack'],
        note: 'Elemental alchemy (2026-10-01), which retired the omen cards. The owner: the cards with the effect in the top right should not be added any more; every card is elemental now by its group; find a way to tell what a card is without icons, make the cards literally out of water, fire, ice and growth; and give them immunities, or have them neutralized or empowered by an element trying to hit them, an alchemy, a living world. So no pair carries an omen sigil, the sway alone turns a realm (a tip now counts as the reaction), and every back is painted as its element (char and molten veins, a caustic web, faceted ice, moss and leaves) with the rune carved low. Wherever an element would act on a face-down card (frostbite, a raging backlash, a matched group\u2019s cast, every weather) the card answers first: its own element it drinks and is empowered (it glows, and pays a gold when matched); the element its own puts out (water puts out fire, fire melts frost, frost kills growth, roots hold against water) does nothing; the other two land. A hold spent on an immune card holds nothing. Every test-hall realm room was re-dealt in cards its element lands on, and two rooms walk kin and counter. Measured with the soak, 60 seeds a player: the average player went from 8.7 floors a run to 9.5 on the immunities alone and 10.2 with the empowered gold (gold earned 5404 to 7083); the careful player stayed near 27 and the sloppy one near 2.3. A softening the owner asked for, recorded here so it can be weighed.'
    },
    census: {
        exemption: {
            generation: 268,
            reason: 'Alchemy answers elements on realm floors, and the census builds realm-free floors to measure the pair curve. The whole-run soak counts empowered and neutralized cards across its runs and requires both, and the kin and counter rooms in the test hall walk a card drinking frost and paying for it and a fire card melting a frostbite.'
        }
    },
    hall: { rooms: ['element-blocks', 'element-kin', 'element-neutralize', 'element-frostbloom'] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'element_alchemy',
                title: tr.s('Alchemy'),
                description:
                    tr.s('Every card is made of its element, and you can see which: **Fire** is char split by molten veins, **Water** is deep blue under a web of light, **Frost** is faceted ice, **Grove** is moss and leaves. When an element reaches a face-down card - your casts, the realm\u2019s weather, a raging backlash, the frostbite of a miss - the card answers first. ') +
                    tr.s('Its **own** element it drinks: nothing happens to it, and it gains a **charge** and glows, brighter the more it holds - there is no limit. Every cast also charges the cards of its own element right beside it. Match a charged card and its charge joins its element\u2019s **resonance**, with a gold for every four charges; miss it and the charge is lost. ') +
                    tr.s('The element its own **puts out** is **neutralized** and does nothing: **water puts out fire**, **fire melts frost**, **frost kills growth**, and **roots hold against water**. The other two elements land as always. ') +
                    tr.s('So a fire card never burns and never freezes, a water card is never carried off or set alight, and a frost or grove card shrugs off what its element beats. Casts skip immune cards to find a vulnerable target; even when none remain, the ground changes.')
            }
        }
    }
});
