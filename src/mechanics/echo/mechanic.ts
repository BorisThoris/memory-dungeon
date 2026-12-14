import { defineMechanic } from '../define';

/**
 * Echo Trait: memory reward.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'trait.echo',
    node: {
        label: 'Echo Trait',
        kind: 'trait',
        role: 'memory_reward',
        evidence: [
            'src/shared/tile-trait-rules.ts',
            'src/shared/tile-trait-rules.test.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['tileTraitKind', 'recallFocus'],
        writes: ['recallFocus', 'peekCharges', 'interactionTags'],
        enables: ['trait.conduit'],
        blocks: [],
        softlockGuards: ['trait-interaction-coverage'],
        tests: ['src/shared/tile-trait-rules.test.ts']
    },
    edges: [
        {
            source: 'trait.echo',
            target: 'trait.conduit',
            kind: 'synergy',
            label: 'peek spark'
        },
        {
            source: 'trait.echo',
            target: 'core.board_turn_resolution',
            kind: 'triggers',
            label: 'contributes schema-driven match effects under the outer turn'
        }
    ],
    ledger: {
        counter: 'trait.echo',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 127 census (2026-12-15): 0.642 x 0.80 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.650 x 0.81 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.633 x 0.75 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.613 x 0.73 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.608 x 0.73 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.671 x 0.86 with the Sleepers\u2019 clean wake. Rules 120 census (2026-12-09): 0.650 x 0.82 with the workshop relics. Rules 119 census (2026-12-09): 0.621 x 0.78 with the kindling relics. Rules 118 census (2026-12-09): 0.629 x 0.81 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.625 x 0.81 with the wayfinding relics. Rules 116 census (2026-11-30): 0.608 x 0.75 with one upgrade path. Rules 115 census (2026-11-30): 0.637 x 0.81 with the trait charges. Rules 114 census (2026-11-29): 0.642 x 0.79 with the relic pool seam. Rules 113 census (2026-11-29): 0.633 x 0.77 with the stop’s choices. Rules 111 census (2026-11-28): 0.637 x 0.83 with scarce gold. Rules 110 census (2026-11-28): 0.588 x 0.74 with the relic rework. Rules 109 census (2026-11-27): 0.617 x 0.77 with relics that decide the run. Rules 108 census (2026-11-09): 0.679 x 0.82 with the Turncoat retired. Rules 107 census (2026-10-30): 0.579 x 0.67 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.642 x 0.79 with the combo that pays. Rules 105 census (2026-10-29): 0.662 x 0.84 with the crawl retired. Rules 102 census (2026-10-28): 0.575 x 0.72 with fusions. Rules 101 census (2026-10-28): 0.633 x 0.81 with the build that pays. Rules 100 census (2026-10-28): 0.667 x 0.88 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.650 x 0.78 with the Flurry. Rules 98 census (2026-10-27): 0.629 x 0.74 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.571 x 0.72 with Triples. Rules 95 census (2026-10-26): 0.588 x 0.73 with Element pairs. Rules 94 census (2026-10-25): 0.629 x 0.78 with the match rules. Rules 93 census (2026-10-25): 0.608 x 0.80 on the forty-floor Descent. Rules 91 census (2026-10-25): 0.650 x 0.81 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.629 x 0.75 after each run took its own Gate. Rules 89 census (2026-10-24): 0.637 x 0.78 after the verb staircase. Rules 88 census (2026-10-24): 0.617 x 0.79 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.608 x 0.72 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.571 x 0.71 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.671 x 0.80 after the Spiral reseed. Rules 84 census (2026-10-22): 0.617 x 0.74 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.596 x 0.75 after the Reprise reseed. Rules 81 census (2026-10-22): 0.583 x 0.74 after the Keeper reseed. Rules 79 census (2026-10-21): 0.588 x 0.70 after the Carve reseed. Rules 78 census (2026-10-21): 0.633 x 0.78 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.600 x 0.76 after the evolutions reseed. Rules 76 census (2026-10-21): 0.683 x 0.85 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.600 x 0.72 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.608 x 0.78 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.667 x 0.86 after the miss bank reseed. Rules 72 census (2026-10-20): 0.604 x 0.74 after the Layers reseed. Rules 71 census (2026-10-20): 0.621 x 0.79 after the Fold reseed. Rules 70 census (2026-10-20): 0.662 x 0.83 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.637 x 0.80. Rules 69 census (2026-10-19): 0.642 x 0.80 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.629 x 0.80 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.646 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.650 x 0.82 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.654 x 0.80 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.658 x 0.80. Rules 63 census (2026-10-09): 0.667 x 0.84 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.637 x 0.79 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.629 x 0.77 after the rules-version reseed. Rules 55 census (2026-10-03): 0.654 x 0.82 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.654 x 0.82 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.629 x 0.81, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.604 x 0.76 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.629 x 0.79 after the seeded opening and rules-version reseed. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.642 x 0.81, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Occupancy 0.388 x 0.42, banded common. Pays in peek charges, a currency the run still spends. Gen 205: it was the rarest of the four at 0.342, because two of the three interaction couples spend Conduit and Stasis and the fill meant to even the floor out drew uniformly instead. Re-measured at Gen 213 and the fill is still holding it level with Heavy. Gen 262 re-measured it from 0.625 x 0.80 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner. Gen 263 re-measured it from 0.629 x 0.80 when floor 11 traded a flat score tax for skittish cards. Gen 263: 0.82 to 0.81 with the lantern hall on floor 10.'
    },
    census: { counters: ['trait.echo'] },
    hall: { rooms: ['echo', 'conduit', 'inscribe-unseen'] },
    codex: { see: [{ list: 'pickup_and_board', topic: 'board_tile_traits' }] }
});
