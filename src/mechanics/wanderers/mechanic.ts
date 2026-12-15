import { defineMechanic } from '../define';

/**
 * Wanderers: two pairs from floor 13 three from 25 that step one cell every third turn trading with a face down neighbour and leave a footprint for one turn.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.wanderers',
    node: {
        label: 'Wanderers',
        kind: 'board',
        role: 'two_pairs_from_floor_13_three_from_25_that_step_one_cell_every_third_turn_trading_with_a_face_down_neighbour_and_leave_a_footprint_for_one_turn',
        evidence: [
            'src/shared/wanderer-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/player-visible-board.ts'
        ],
        reads: [
            'tileStates',
            'pairCount',
            'runSeed',
            'turnsThisFloor',
            'pinnedTileIds',
            'wandererFootprints'
        ],
        writes: ['tileStates', 'wandererFootprints'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'steps-only-between-face-down-unpinned-cards',
            'never-onto-its-partner-or-another-wanderer',
            'never-into-or-out-of-the-sticky-lock'
        ],
        tests: [
            'src/shared/wanderer-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.wanderers',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the footprint on the cell a Wanderer left, and the Wanderer on its face'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 277,
        present: ['dealWanderers', 'applyWandererTurn', 'wandererFootprintCells', 'WANDERER_STEP_EVERY_TURNS'],
        counter: 'wandererSteps',
        note: 'Rules 127 census (2026-12-15): 0.451 x 2.53 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.447 x 2.49 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.443 x 2.47 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.449 x 2.48 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.445 x 2.44 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.451 x 2.54 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.446 x 2.60 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.442 x 2.56 with the workshop relics. Rules 119 census (2026-12-09): 0.443 x 2.49 with the kindling relics. Rules 118 census (2026-12-09): 0.443 x 2.47 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.444 x 2.45 with the wayfinding relics. Rules 116 census (2026-11-30): 0.437 x 2.48 with one upgrade path. Rules 115 census (2026-11-30): 0.448 x 2.52 with the trait charges. Rules 114 census (2026-11-29): 0.447 x 2.54 with the relic pool seam. Rules 113 census (2026-11-29): 0.437 x 2.44 with the stop’s choices. Rules 112 census (2026-11-29): 0.445 x 2.53 with the streak relics. Rules 111 census (2026-11-28): 0.443 x 2.52 with scarce gold. Rules 110 census (2026-11-28): 0.444 x 2.49 with the relic rework. Rules 107 census (2026-10-30): 0.432 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.423 with the combo that pays. Rules 105 census (2026-10-29): 0.434 with the crawl retired. Rules 103 census (2026-10-28): 0.427 with relics that awaken. Rules 102 census (2026-10-28): 0.424 with fusions. Rules 101 census (2026-10-28): 0.433 with the build that pays. Rules 100 census (2026-10-28): 0.435 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.422 with the Flurry. Rules 98 census (2026-10-27): 0.556 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.550 with Sequences. Rules 96 census (2026-10-26): 0.562 with Triples. Rules 94 census (2026-10-25): 0.552 with the match rules. Rules 93 census (2026-10-25): 0.557 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.450 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.441 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.447 after each run took its own Gate. Rules 89 census (2026-10-24): 0.371 after the verb staircase. Rules 87 census (2026-10-23): 0.381 after the Dread-spends reseed. Rules 85 census (2026-10-22): 0.379 after the Spiral reseed. Rules 82 census (2026-10-22): 0.384 after the Cartographer reseed. Rules 80 census (2026-10-21): 0.377 after the Masks reseed. Rules 76 census (2026-10-21): 0.380 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.385 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.386 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.382 after the miss bank reseed. Rules 72 census (2026-10-20): 0.383 after the Layers reseed. Rules 71 census (2026-10-20): 0.376 after the Fold reseed. The Wanderers (2026-10-20, DGE-009, rules 70): two pairs a floor from 13, three from 25, step one cell every third turn into a face-down unpinned neighbour and leave a footprint for one turn. The back mark the plan asked for was left off: nothing face down may set a pair apart (player-visible-board.ts). Run census: the Wanderers step on 0.388 of a run’s floors, which bands them common, from the floor-13 deal on.'
    },
    census: { counters: ['wandererSteps'] },
    hall: { rooms: ['gate-omen', 'wanderers-step', 'feat-wanderer-steps'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_wanderers' }] }
});
