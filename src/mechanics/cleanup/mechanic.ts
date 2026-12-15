import { defineMechanic } from '../define';

/**
 * Board Cleanup: state sanitizer.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.cleanup',
    node: {
        label: 'Board Cleanup',
        kind: 'board',
        role: 'state_sanitizer',
        evidence: ['src/shared/turn-match-board-cleanup-rules.ts', 'src/shared/board-inspection.ts'],
        reads: [
            'removedTiles',
            'forgottenTileIdsThisFloor',
            'tileStates',
            'stickyBlockIndex',
            'flippedTileIds'
        ],
        writes: ['tileStates', 'flippedTileIds', 'stickyBlockIndex'],
        enables: ['safety.softlock_fairness', 'objective.floor_clear'],
        blocks: [],
        softlockGuards: ['cleanup-before-completion-check'],
        tests: [
            'src/shared/turn-match-board-cleanup-rules.test.ts',
            'src/shared/softlock-fairness.test.ts',
            'src/shared/board-inspection.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.cleanup',
            target: 'safety.softlock_fairness',
            kind: 'guarded_by',
            label: 'sanitizes state'
        }
    ],
    ledger: {
        counter: 'chunkPairsDropped',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 127 census (2026-12-15): 0.988 x 2.94 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.992 x 2.88 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.996 x 2.89 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.996 x 2.92 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.992 x 2.96 with the Pendulum on the shelf. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.988 x 2.88 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.983 x 2.83 with the workshop relics. Rules 119 census (2026-12-09): 0.983 x 2.88 with the kindling relics. Rules 118 census (2026-12-09): 0.996 x 2.96 with the second wayfinding relics. Rules 117 census (2026-12-08): 1.000 x 2.85 with the wayfinding relics. Rules 115 census (2026-11-30): 0.996 x 2.98 with the trait charges. Rules 114 census (2026-11-29): 0.983 x 2.90 with the relic pool seam. Rules 113 census (2026-11-29): 0.971 x 2.91 with the stop’s choices. Rules 112 census (2026-11-29): 1.000 x 3.04 with the streak relics. Rules 111 census (2026-11-28): 0.983 x 2.92 with scarce gold. Rules 110 census (2026-11-28): 0.992 x 2.90 with the relic rework. Rules 109 census (2026-11-27): 0.983 x 2.86 with relics that decide the run. Rules 107 census (2026-10-30): 0.992 x 2.94 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 1.000 x 2.92 with the combo that pays. Rules 105 census (2026-10-29): 0.996 x 2.86 with the crawl retired. Rules 103 census (2026-10-28): 0.988 x 2.90 with relics that awaken. Rules 102 census (2026-10-28): 0.996 x 2.96 with fusions. Rules 101 census (2026-10-28): 0.988 x 2.91 with the build that pays. Rules 100 census (2026-10-28): 0.983 x 2.92 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.992 x 2.95 with the Flurry. Rules 98 census (2026-10-27): 0.996 x 2.90 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.992 x 2.92 with Sequences. Rules 95 census (2026-10-26): 0.983 x 2.83 with Element pairs. Rules 94 census (2026-10-25): 0.988 x 2.88 with the match rules. Rules 92 census (2026-10-25): 0.996 x 2.84 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.996 x 2.85 after the Hold release learned to burst. Rules 89 census (2026-10-24): 0.971 x 2.82 after the verb staircase. Rules 88 census (2026-10-24): 0.967 x 2.83 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.983 x 2.84 after the Dread-spends reseed. Rules 86 census (2026-10-22): 1.000 x 2.88 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.988 x 2.85 after the Spiral reseed. Rules 84 census (2026-10-22): 0.992 x 2.85 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.988 x 2.83 after the Reprise reseed. Rules 82 census (2026-10-22): 0.988 x 2.85 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.992 x 2.94 after the Keeper reseed. Rules 80 census (2026-10-21): 0.967 x 2.85 after the Masks reseed. Rules 79 census (2026-10-21): 0.996 x 2.87 after the Carve reseed. Rules 78 census (2026-10-21): 0.996 x 2.80 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.996 x 2.84 after the evolutions reseed. Rules 76 census (2026-10-21): 0.992 x 2.90 after the relic-slots reseed. Rules 74 census (2026-10-21): 0.983 x 2.77 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.988 x 2.77 after the miss bank reseed. Rules 72 census (2026-10-20): 0.983 x 2.83 after the Layers reseed. Rules 71 census (2026-10-20): 0.988 x 2.87 after the Fold reseed. Rules 70 census (2026-10-20): 0.996 x 2.80 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.992 x 2.81. Rules 69 census (2026-10-19): 0.992 x 2.82 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.992 x 2.81 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.975 x 2.79 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.979 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.996 x 2.81 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.996 x 2.78 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 1.000 x 2.84. Rules 63 census (2026-10-09): 0.983 x 2.81 after the fixed-element Colossus reseed. Rules 57 census (2026-10-04): 0.992 x 2.76 after the rules-version reseed. Rules 55 census (2026-10-03): 0.988 x 2.84 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.983 x 2.75 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 1.000 x 2.87, a touch more cleanup per floor once a miss ends the combo and the ladder restarts from zero. Rules 51 census (2026-09-28): 1.000 x 2.83 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.983 x 2.75 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.988 x 2.79. On 2026-09-23, after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.988 x 2.80, the drop is the last-pair mercy and fires on nearly every floor, banded core. Before: The pop takes only cards in contact (Gen 197), and the drop fires on 0.397 of chain-one matches at 1.38 pairs a drop in sim:pop. The census reads the same mechanism from the other side: the drop takes a severed suit on 0.854 of floors. Gen 260 moved it from 0.871 with the recovery floor’s two-suit deal - a narrow palette leaves fewer suits to sever, and a floor that ends sooner gives the drop fewer chances. Both are measurements rather than the rule being read back.'
    },
    census: { counters: ['matchResolutions'] },
    hall: { rooms: ['sticky-fingers', 'severance-drop'] },
    codex: { see: [{ mutator: 'sticky_fingers' }] }
});
