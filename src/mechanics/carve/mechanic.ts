import { defineMechanic } from '../define';

/**
 * Carve: two chain links aim the next pop it takes the carved side first and reaches one further along it.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.carve',
    node: {
        label: 'Carve',
        kind: 'power',
        role: 'two_chain_links_aim_the_next_pop_it_takes_the_carved_side_first_and_reaches_one_further_along_it',
        evidence: [
            'src/shared/carve-rules.ts',
            'src/shared/chunk-break-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/hold-rules.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['holdLinks', 'carveDirection', 'tileStates'],
        writes: ['holdLinks', 'carveDirection', 'tileStates'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'a-carve-is-set-between-turns',
            'a-carve-never-outlives-its-floor',
            'a-carve-with-no-target-falls-back-to-the-plain-pop'
        ],
        tests: [
            'src/shared/carve-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'power.carve',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'the next pop walks the carved way first and one card further along it'
        },
        {
            source: 'power.carve',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the Carve tool, its direction picker, and the arrow drawn on the board until a pop spends it'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 282,
        present: ['canCarve', 'spendCarveOnPop', 'onCarvedSide', 'CARVE_LINKS', 'CARVE_BURST_EXTRA_PAIRS'],
        counter: 'deep.carvesSpent',
        note: 'Rules 125 census (2026-12-12): 0.630 x 0.97 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.609 x 0.97 with the stolen Sleeper\u2019s rule. Rules 120 census (2026-12-09): 0.636 x 0.96 with the workshop relics. Rules 115 census (2026-11-30): 0.609 x 0.95 with the trait charges. Rules 114 census (2026-11-29): 0.639 x 0.97 with the relic pool seam. Rules 113 census (2026-11-29): 0.621 x 0.96 with the stop’s choices. Rules 112 census (2026-11-29): 0.603 x 0.90 with the streak relics. Rules 110 census (2026-11-28): 0.643 x 0.96 with the relic rework. Rules 109 census (2026-11-27): 0.600 x 0.93 with relics that decide the run. Rules 108 census (2026-11-09): 0.596 x 0.92 with the Turncoat retired. Rules 106 census (2026-10-30): 0.616 with the combo that pays. Rules 105 census (2026-10-29): 0.612 with the crawl retired. Rules 103 census (2026-10-28): 0.598 with relics that awaken. Rules 102 census (2026-10-28): 0.601 with fusions. Rules 101 census (2026-10-28): 0.625 with the build that pays. Rules 99 census (2026-10-27): 0.592 with the Flurry. Rules 98 census (2026-10-27): 0.605 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.654 with Sequences. Rules 96 census (2026-10-26): 0.649 with Triples. Rules 95 census (2026-10-26): 0.607 with Element pairs. Rules 94 census (2026-10-25): 0.618 with the match rules. Rules 93 census (2026-10-25): 0.639 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.699 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.693 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.663 after each run took its own Gate. Rules 89 census (2026-10-24): 0.633 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.485 of a run’s floors. Carve (2026-10-21, DGE-015, rules 79): from the Deep, two links of the Hold\u2019s meter aim the next pop. A realm\u2019s reaction burst takes the pairs on the carved side first and one pair more of each element; a contact pop takes the carved side first under its cap and walks one more step along the axis. A held match pops nothing, so a carve waits through the Hold and shapes the release. A carve with nothing on its side is spent by the plain pop. Never a turn or a miss.'
    },
    census: { deepCounters: ['deep.carvesSpent'] },
    hall: { rooms: [
        'carve-right',
        'carve-no-target',
        'carve-through-hold',
        'feat-three-carves',
        'feat-carve-through-hold'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_carve' }] }
});
