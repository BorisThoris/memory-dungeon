import { defineMechanic } from '../define';

/**
 * Stasis Trait: blocker counterplay.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'trait.stasis',
    node: {
        label: 'Stasis Trait',
        kind: 'trait',
        role: 'blocker_counterplay',
        evidence: ['src/shared/tile-trait-rules.ts', 'src/renderer/components/RunShell.tsx'],
        reads: ['tileTraitKind', 'nearbyTraits'],
        writes: ['stickyBlockIndex', 'interactionTags'],
        enables: ['trait.conduit', 'trait.heavy'],
        blocks: ['nearby_trait_match'],
        softlockGuards: ['nearby-block-never-final-pair'],
        tests: ['src/shared/tile-trait-rules.test.ts', 'src/shared/softlock-fairness.test.ts']
    },
    edges: [],
    ledger: {
        counter: 'trait.stasis',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 126 census (2026-12-14): 0.796 x 1.30 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 124 census (2026-12-11): 0.779 x 1.31 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.762 x 1.19 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.792 x 1.29 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.787 x 1.31 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.771 x 1.24 with the workshop relics. Rules 119 census (2026-12-09): 0.738 x 1.25 with the kindling relics. Rules 118 census (2026-12-09): 0.750 x 1.21 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.792 x 1.27 with the wayfinding relics. Rules 116 census (2026-11-30): 0.783 x 1.32 with one upgrade path. Rules 115 census (2026-11-30): 0.783 x 1.29 with the trait charges. Rules 114 census (2026-11-29): 0.721 x 1.17 with the relic pool seam. Rules 112 census (2026-11-29): 0.767 x 1.32 with the streak relics. Rules 111 census (2026-11-28): 0.767 x 1.27 with scarce gold. Rules 109 census (2026-11-27): 0.771 x 1.21 with relics that decide the run. Rules 106 census (2026-10-30): 0.771 x 1.26 with the combo that pays. Rules 105 census (2026-10-29): 0.779 x 1.29 with the crawl retired. Rules 103 census (2026-10-28): 0.800 x 1.35 with relics that awaken. Rules 101 census (2026-10-28): 0.758 x 1.27 with the build that pays. Rules 100 census (2026-10-28): 0.771 x 1.25 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.762 x 1.24 with the Flurry. Rules 98 census (2026-10-27): 0.804 x 1.32 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.721 x 1.20 with Triples. Rules 95 census (2026-10-26): 0.767 x 1.26 with Element pairs. Rules 94 census (2026-10-25): 0.787 x 1.37 with the match rules. Rules 92 census (2026-10-25): 0.796 x 1.28 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.750 x 1.22 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.762 x 1.23 after each run took its own Gate. Rules 89 census (2026-10-24): 0.762 x 1.28 after the verb staircase. Rules 88 census (2026-10-24): 0.758 x 1.21 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.750 x 1.21 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.767 x 1.23 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.754 x 1.20 after the Spiral reseed. Rules 84 census (2026-10-22): 0.750 x 1.15 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.779 x 1.32 after the Reprise reseed. Rules 82 census (2026-10-22): 0.738 x 1.21 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.767 x 1.28 after the Keeper reseed. Rules 80 census (2026-10-21): 0.750 x 1.27 after the Masks reseed. Rules 79 census (2026-10-21): 0.750 x 1.23 after the Carve reseed. Rules 78 census (2026-10-21): 0.758 x 1.20 after the complete Warden reseed. Rules 76 census (2026-10-21): 0.783 x 1.35 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.792 x 1.31 after the boss-doors reseed. Rules 73 census (2026-10-21): 0.771 x 1.28 after the miss bank reseed. Rules 72 census (2026-10-20): 0.783 x 1.34 after the Layers reseed. Rules 71 census (2026-10-20): 0.783 x 1.25 after the Fold reseed. Rules 70 census (2026-10-20): 0.771 x 1.21 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.742. Rules 69 census (2026-10-19): 0.746 after the Still Bell reseed. Rules 67 census (2026-10-18): 0.767 x 1.22 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.775 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.729 x 1.20 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.729 x 1.19 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.787 x 1.25. Rules 63 census (2026-10-09): 0.754 x 1.24 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.804 x 1.29 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.787 x 1.35 after the rules-version reseed. Rules 55 census (2026-10-03): 0.783 x 1.30 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.787 x 1.26 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.762 x 1.25, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.762 x 1.23 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.729 x 1.25 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.754 x 1.27. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.750 x 1.24, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Occupancy 0.508 x 0.66, banded common and the most common of the four. Both its interaction lines land in the block lane, which is what a lock does, and the lane survived the Gen 202 cull on evidence rather than by being overlooked. Gen 262 re-measured it from 0.750 x 1.22 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner. Gen 263: 1.23 to 1.22 a floor once floor 11 moved to skittish cards. Gen 263: back to 0.750 x 1.24 with the lantern hall on floor 10.'
    },
    census: { counters: ['trait.stasis'] },
    hall: { rooms: ['stasis', 'stasis-anchor', 'sweep-no-pair'] },
    codex: { see: [{ list: 'pickup_and_board', topic: 'board_tile_traits' }] }
});
