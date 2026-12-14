import { defineMechanic } from '../define';

/**
 * Masks: from the deep a few backs show a false element until first flipped one card of a pair at most.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.masks',
    node: {
        label: 'Masks',
        kind: 'board',
        role: 'from_the_deep_a_few_backs_show_a_false_element_until_first_flipped_one_card_of_a_pair_at_most',
        evidence: [
            'src/shared/mask-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/flip-tile-transition.ts',
            'src/shared/player-visible-board.ts',
            'src/renderer/components/TileBezel.tsx'
        ],
        reads: ['tileStates', 'masksDroppedThisFloor'],
        writes: ['tileStates', 'masksDroppedThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'never-both-cards-of-a-pair',
            'a-mask-never-changes-the-true-element',
            'a-face-up-card-wears-no-mask'
        ],
        tests: [
            'src/shared/mask-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.masks',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'a masked back shows its false element until the first flip drops it'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 283,
        present: ['dealMasks', 'dropMask', 'unmaskOnFlip', 'unmaskBoard', 'MASK_FROM_FLOOR'],
        counter: 'deep.masksDropped',
        note: 'Rules 127 census (2026-12-15): 0.592 x 1.28 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.620 x 1.35 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.614 x 1.31 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.592 x 1.26 with the stolen Sleeper\u2019s rule. Rules 122 census (2026-12-10): 0.603 x 1.28 with the Sleepers\u2019 clean wake. Rules 120 census (2026-12-09): 0.616 x 1.32 with the workshop relics. Rules 119 census (2026-12-09): 0.596 x 1.20 with the kindling relics. Rules 118 census (2026-12-09): 0.598 x 1.28 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.621 x 1.30 with the wayfinding relics. Rules 116 census (2026-11-30): 0.611 x 1.26 with one upgrade path. Rules 114 census (2026-11-29): 0.589 x 1.26 with the relic pool seam. Rules 113 census (2026-11-29): 0.623 x 1.32 with the stop’s choices. Rules 112 census (2026-11-29): 0.625 x 1.25 with the streak relics. Rules 110 census (2026-11-28): 0.620 x 1.26 with the relic rework. Rules 109 census (2026-11-27): 0.612 x 1.31 with relics that decide the run. Rules 108 census (2026-11-09): 0.614 x 1.26 with the Turncoat retired. Rules 106 census (2026-10-30): 0.583 with the combo that pays. Rules 105 census (2026-10-29): 0.589 with the crawl retired. Rules 103 census (2026-10-28): 0.571 with relics that awaken. Rules 102 census (2026-10-28): 0.609 with fusions. Rules 100 census (2026-10-28): 0.594 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.607 with the Flurry. Rules 98 census (2026-10-27): 0.645 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.630 with Triples. Rules 95 census (2026-10-26): 0.636 with Element pairs. Rules 94 census (2026-10-25): 0.627 with the match rules. Rules 93 census (2026-10-25): 0.638 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.650 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.648 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.646 after each run took its own Gate. Rules 89 census (2026-10-24): 0.605 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.610 of a run’s floors. Rules 88 census (2026-10-24): 0.563 after the meteor-wall reseed. Masks (2026-10-21, DGE-016, rules 80): from the Deep two cards a floor (three from floor 33) wear a back of an element not their own until first turned; never both cards of a pair. The lie lives only in the player-visible board, as a Turncoat\u2019s dealt element does, so every rule reads the true element. The Unmasking Glass evolution drops them all as the floor is dealt. The plan\u2019s Dread price (6) became a floor count: no priced table was ever built.'
    },
    census: { deepCounters: ['deep.masksDropped'] },
    hall: { rooms: ['mask-drops', 'gate-omens-remembered', 'feat-three-unmasked'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_masks' }] }
});
