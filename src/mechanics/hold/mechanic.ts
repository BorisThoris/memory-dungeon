import { defineMechanic } from '../define';

/**
 * The Hold: six chain links arm it held matches keep their pops and the release fires them as one break per suit.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.hold',
    node: {
        label: 'The Hold',
        kind: 'power',
        role: 'six_chain_links_arm_it_held_matches_keep_their_pops_and_the_release_fires_them_as_one_break_per_suit',
        evidence: [
            'src/shared/hold-rules.ts',
            'src/shared/turn-match-board-resolution-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['holdLinks', 'holding', 'heldSeedIds', 'tileStates'],
        writes: ['holdLinks', 'holding', 'heldSeedIds', 'tileStates'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'held-pairs-are-matched',
            'nothing-held-into-a-cleared-floor',
            'realm-holds-reconciled-after-release'
        ],
        tests: [
            'src/shared/hold-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'power.hold',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'held matches keep their pops; the release breaks them together at the chain the run holds'
        },
        {
            source: 'power.hold',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the Hold tool with its six-link meter, Release with the pairs held'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 276,
        present: ['startHold', 'releaseHold', 'applyHoldTurn', 'heldSeedIds', 'HOLD_METER_SEGMENTS'],
        counter: 'deep.holdReleases',
        note: 'Rules 125 census (2026-12-12): 0.605 x 0.74 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.592 x 0.73 with the stolen Sleeper\u2019s rule. Rules 122 census (2026-12-10): 0.583 x 0.70 with the Sleepers\u2019 clean wake. Rules 120 census (2026-12-09): 0.598 x 0.74 with the workshop relics. Rules 119 census (2026-12-09): 0.600 x 0.72 with the kindling relics. Rules 118 census (2026-12-09): 0.601 x 0.74 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.596 x 0.71 with the wayfinding relics. Rules 116 census (2026-11-30): 0.600 x 0.74 with one upgrade path. Rules 115 census (2026-11-30): 0.612 x 0.73 with the trait charges. Rules 114 census (2026-11-29): 0.596 x 0.73 with the relic pool seam. Rules 113 census (2026-11-29): 0.583 x 0.71 with the stop’s choices. Rules 110 census (2026-11-28): 0.592 x 0.72 with the relic rework. Rules 106 census (2026-10-30): 0.621 with the combo that pays. Rules 105 census (2026-10-29): 0.630 with the crawl retired. Rules 102 census (2026-10-28): 0.616 with fusions. Rules 101 census (2026-10-28): 0.609 with the build that pays. Rules 100 census (2026-10-28): 0.620 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.578 with the Flurry. Rules 98 census (2026-10-27): 0.569 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.596 with Sequences. Rules 96 census (2026-10-26): 0.603 with Triples. Rules 95 census (2026-10-26): 0.591 with Element pairs. Rules 94 census (2026-10-25): 0.587 with the match rules. Rules 93 census (2026-10-25): 0.585 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.655 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.628 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.668 after each run took its own Gate. Rules 89 census (2026-10-24): 0.634 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.611 of a run’s floors. The Hold (2026-10-20, DGE-008): from floor 13, six links of the chain arm it; held matches score and cast as ever but keep their pops, and the release fires every held pair\u2019s break at once, one per suit, at the chain the run holds then, the multiplier applied once per break. A miss halves the stack (the oldest half), never empties it. The probe before it (BALANCE_NOTES) found it cannot raise the late pop share - deferring a pop takes targets from it - and the owner chose to build it as planned, a verb of timing and score.'
    },
    census: { deepCounters: ['deep.holdReleases'] },
    hall: { rooms: [
        'verb-staircase-hold',
        'hold-miss-halves',
        'warden-hold-waits',
        'warden-felled',
        'carve-through-hold',
        'hold-release',
        'hold-last-pair',
        'feat-held-twelve',
        'feat-warden-felled',
        'feat-warden-deepest',
        'feat-carve-through-hold'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_hold' }] }
});
