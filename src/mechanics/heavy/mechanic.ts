import { defineMechanic } from '../define';

/**
 * Heavy Trait: bracing reward.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'trait.heavy',
    node: {
        label: 'Heavy Trait',
        kind: 'trait',
        role: 'bracing_reward',
        evidence: [
            'src/shared/tile-trait-rules.ts',
            'src/shared/balance-simulation.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['tileTraitKind', 'adjacentTraits'],
        writes: ['score', 'interactionTags'],
        enables: ['trait.stasis'],
        blocks: [],
        softlockGuards: ['trait-interaction-coverage'],
        tests: ['src/shared/tile-trait-rules.test.ts', 'src/shared/balance-simulation.test.ts']
    },
    edges: [
        {
            source: 'trait.stasis',
            target: 'trait.heavy',
            kind: 'synergy',
            label: 'held brace'
        },
        {
            source: 'trait.heavy',
            target: 'trait.stasis',
            kind: 'synergy',
            label: 'brace beside the lock'
        }
    ],
    ledger: {
        counter: 'trait.heavy',
        verdict: 'changed',
        generation: 261,
        gone: ['never drains peek charges'],
        note: 'Rules 126 census (2026-12-14): 0.625 x 0.77 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 124 census (2026-12-11): 0.654 x 0.82 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.650 x 0.83 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.650 x 0.78 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.596 x 0.76 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.629 x 0.79 with the workshop relics. Rules 118 census (2026-12-09): 0.592 x 0.73 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.650 x 0.82 with the wayfinding relics. Rules 116 census (2026-11-30): 0.658 x 0.85 with one upgrade path. Rules 115 census (2026-11-30): 0.571 x 0.72 with the trait charges. Rules 114 census (2026-11-29): 0.650 x 0.80 with the relic pool seam. Rules 113 census (2026-11-29): 0.629 x 0.76 with the stop’s choices. Rules 112 census (2026-11-29): 0.654 x 0.80 with the streak relics. Rules 111 census (2026-11-28): 0.613 x 0.70 with scarce gold. Rules 110 census (2026-11-28): 0.662 x 0.82 with the relic rework. Rules 109 census (2026-11-27): 0.588 x 0.74 with relics that decide the run. Rules 108 census (2026-11-09): 0.667 x 0.78 with the Turncoat retired. Rules 107 census (2026-10-30): 0.704 x 0.87 with the Colossus that reads the combo. Rules 105 census (2026-10-29): 0.563 x 0.71 with the crawl retired. Rules 103 census (2026-10-28): 0.625 x 0.76 with relics that awaken. Rules 102 census (2026-10-28): 0.604 x 0.73 with fusions. Rules 101 census (2026-10-28): 0.658 x 0.79 with the build that pays. Rules 100 census (2026-10-28): 0.575 x 0.70 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.613 x 0.77 with the Flurry. Rules 98 census (2026-10-27): 0.650 x 0.83 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.625 x 0.78 with Sequences. Rules 96 census (2026-10-26): 0.625 x 0.81 with Triples. Rules 95 census (2026-10-26): 0.688 x 0.87 with Element pairs. Rules 92 census (2026-10-25): 0.621 x 0.79 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.654 x 0.82 after the Hold release learned to burst. Rules 89 census (2026-10-24): 0.613 x 0.76 after the verb staircase. Rules 87 census (2026-10-23): 0.588 x 0.73 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.613 x 0.80 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.654 x 0.80 after the Spiral reseed. Rules 80 census (2026-10-21): 0.629 x 0.78 after the Masks reseed. Rules 79 census (2026-10-21): 0.625 x 0.79 after the Carve reseed. Rules 78 census (2026-10-21): 0.625 x 0.74 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.621 x 0.75 after the evolutions reseed. Rules 76 census (2026-10-21): 0.600 x 0.74 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.613 x 0.76 after the boss-doors reseed. Rules 71 census (2026-10-20): 0.592 x 0.75 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 0.617. Rules 69 census (2026-10-19): 0.608 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.646 x 0.81 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.625 x 0.78 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.642 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.625 x 0.81 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.629 x 0.81 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.637 x 0.82. Rules 63 census (2026-10-09): 0.629 x 0.77 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.625 x 0.76 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.637 x 0.78 after the rules-version reseed. Rules 55 census (2026-10-03): 0.596 x 0.75 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.667 x 0.81 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.637 x 0.80 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.596 x 0.77 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.604 x 0.75. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.600 x 0.75, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Its mismatch line promised "costs +1 extra try but never drains peek charges". Nothing in the game drains a peek charge on a mismatch, so the clause promised the absence of an impossible penalty. Cut; the true half stayed. Occupancy 0.412 x 0.44, which is the trait appearing about as often as Echo and rather less than the two lock traits. Gen 262 re-measured it from 0.596 x 0.76 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner.'
    },
    census: { counters: ['trait.heavy'] },
    hall: { rooms: ['heavy', 'stasis', 'lead-apron', 'sweep', 'inscribe-unseen'] },
    codex: { see: [{ list: 'pickup_and_board', topic: 'board_tile_traits' }] }
});
