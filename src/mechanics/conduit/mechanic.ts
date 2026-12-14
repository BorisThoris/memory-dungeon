import { defineMechanic } from '../define';

/**
 * Conduit Trait: adjacency engine.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'trait.conduit',
    node: {
        label: 'Conduit Trait',
        kind: 'trait',
        role: 'adjacency_engine',
        evidence: [
            'src/shared/tile-trait-rules.ts',
            'src/shared/trait-opportunities.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['tileTraitKind', 'adjacentTraits', 'dangerTraits'],
        writes: ['score', 'peekCharges', 'recallFocus', 'interactionTags'],
        enables: ['trait.echo', 'trait.stasis'],
        blocks: [],
        softlockGuards: ['trait-opportunity-analysis'],
        tests: ['src/shared/tile-trait-rules.test.ts', 'src/shared/trait-opportunities.test.ts']
    },
    edges: [
        {
            source: 'trait.conduit',
            target: 'trait.stasis',
            kind: 'risk',
            label: 'lock pulse'
        }
    ],
    ledger: {
        counter: 'trait.conduit',
        verdict: 'changed',
        generation: 261,
        gone: ['combo shard'],
        note: 'Rules 127 census (2026-12-15): 0.746 x 1.20 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.775 x 1.32 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.775 x 1.31 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.750 x 1.24 with the stolen Sleeper\u2019s rule. Rules 122 census (2026-12-10): 0.746 x 1.22 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.787 x 1.35 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.775 x 1.32 with the workshop relics. Rules 119 census (2026-12-09): 0.792 x 1.30 with the kindling relics. Rules 118 census (2026-12-09): 0.779 x 1.29 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.787 x 1.38 with the wayfinding relics. Rules 115 census (2026-11-30): 0.758 x 1.26 with the trait charges. Rules 114 census (2026-11-29): 0.796 x 1.36 with the relic pool seam. Rules 113 census (2026-11-29): 0.779 x 1.26 with the stop’s choices. Rules 112 census (2026-11-29): 0.808 x 1.26 with the streak relics. Rules 111 census (2026-11-28): 0.783 x 1.26 with scarce gold. Rules 110 census (2026-11-28): 0.738 x 1.23 with the relic rework. Rules 109 census (2026-11-27): 0.787 x 1.32 with relics that decide the run. Rules 108 census (2026-11-09): 0.779 x 1.25 with the Turncoat retired. Rules 107 census (2026-10-30): 0.779 x 1.21 with the Colossus that reads the combo. Rules 105 census (2026-10-29): 0.746 x 1.23 with the crawl retired. Rules 102 census (2026-10-28): 0.783 x 1.38 with fusions. Rules 101 census (2026-10-28): 0.796 x 1.27 with the build that pays. Rules 100 census (2026-10-28): 0.792 x 1.25 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.762 x 1.30 with the Flurry. Rules 98 census (2026-10-27): 0.742 x 1.24 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.775 x 1.23 with Sequences. Rules 96 census (2026-10-26): 0.725 x 1.21 with Triples. Rules 95 census (2026-10-26): 0.771 x 1.29 with Element pairs. Rules 94 census (2026-10-25): 0.775 x 1.27 with the match rules. Rules 93 census (2026-10-25): 0.762 x 1.25 on the forty-floor Descent. Rules 90 census (2026-10-24): 0.779 x 1.31 after each run took its own Gate. Rules 89 census (2026-10-24): 0.775 x 1.20 after the verb staircase. Rules 88 census (2026-10-24): 0.750 x 1.21 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.762 x 1.24 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.750 x 1.27 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.754 x 1.25 after the Spiral reseed. Rules 83 census (2026-10-22): 0.742 x 1.20 after the Reprise reseed. Rules 82 census (2026-10-22): 0.746 x 1.24 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.742 x 1.27 after the Keeper reseed. Rules 80 census (2026-10-21): 0.792 x 1.30 after the Masks reseed. Rules 79 census (2026-10-21): 0.758 x 1.21 after the Carve reseed. Rules 78 census (2026-10-21): 0.771 x 1.25 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.796 x 1.32 after the evolutions reseed. Rules 76 census (2026-10-21): 0.733 x 1.21 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.792 x 1.24 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.783 x 1.28 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.758 x 1.20 after the miss bank reseed. Rules 72 census (2026-10-20): 0.742 x 1.20 after the Layers reseed. Rules 71 census (2026-10-20): 0.771 x 1.28 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 0.767. Rules 69 census (2026-10-19): 0.771 x 1.31 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.762 x 1.25 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.754 x 1.34 after the reseed that brought the Storm Glass. Looking-glass census (2026-10-17): 0.733 x 1.19 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.746 x 1.21 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.738 x 1.18. Rules 63 census (2026-10-09): 0.779 x 1.26 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.775 x 1.34 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.733 x 1.25 after the rules-version reseed. Rules 55 census (2026-10-03): 0.783 x 1.29 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.783 x 1.30 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.758 x 1.26, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.754 x 1.22 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.771 x 1.27 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.738 x 1.18. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.725 x 1.17, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Its Reprise payoff line, "Conduit + Reprise: peek spark", was sorted into a lane called Shard and drawn on the card back as a combo shard - a currency removed in Gen 184. It reads Tool now, which is what a returned peek charge is. Occupancy 0.487 x 0.61, and no live source names the shard. Gen 263 re-measured it from 0.729 x 1.18 when floor 11 traded a flat score tax for skittish cards. Gen 263 re-measured it from 0.733 x 1.18 when floor 10 became the lantern hall.'
    },
    census: { counters: ['trait.conduit'] },
    hall: { rooms: ['conduit', 'conduit-coil', 'sweep-no-pair', 'inscribe'] },
    codex: { see: [{ list: 'pickup_and_board', topic: 'board_tile_traits' }] }
});
