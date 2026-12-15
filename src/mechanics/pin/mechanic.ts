import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Memory Pin: player authored memory marker.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.pin',
    node: {
        label: 'Memory Pin',
        kind: 'power',
        role: 'player_authored_memory_marker',
        evidence: [
            'src/shared/board-power-state.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/store/tilePressController.ts'
        ],
        reads: ['pinnedTileIds', 'tileStates', 'pinsPlacedCountThisRun'],
        writes: ['pinnedTileIds', 'pinsPlacedCountThisRun', 'feedbackLines'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-target-only', 'pin-capacity-check', 'contract-total-pin-cap'],
        tests: [
            'src/shared/board-power-state.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/renderer/store/tilePressController.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'power.pin',
            kind: 'modifies',
            label: 'executes typed pin decisions'
        },
        {
            source: 'power.pin',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows marker state and capacity'
        },
        {
            source: 'inventory.contract_loadout',
            target: 'power.pin',
            kind: 'gates',
            label: 'contract pin cap bounds run-wide marking'
        }
    ],
    ledger: {
        counter: 'pin',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 127 census (2026-12-15): 0.300 x 0.57 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.317 x 0.60 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.317 x 0.57 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.333 x 0.63 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.329 x 0.60 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.321 x 0.56 with the Sleepers\u2019 clean wake. Rules 120 census (2026-12-09): 0.279 x 0.45 with the workshop relics. Rules 119 census (2026-12-09): 0.308 x 0.63 with the kindling relics. Rules 118 census (2026-12-09): 0.317 x 0.60 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.304 x 0.61 with the wayfinding relics. Rules 116 census (2026-11-30): 0.383 x 0.63 with one upgrade path. Rules 115 census (2026-11-30): 0.354 x 0.60 with the trait charges. Rules 114 census (2026-11-29): 0.358 x 0.62 with the relic pool seam. Rules 113 census (2026-11-29): 0.379 x 0.66 with the stop’s choices. Rules 112 census (2026-11-29): 0.350 x 0.69 with the streak relics. Rules 111 census (2026-11-28): 0.329 x 0.66 with scarce gold. Rules 110 census (2026-11-28): 0.375 x 0.70 with the relic rework. Rules 109 census (2026-11-27): 0.350 x 0.60 with relics that decide the run. Rules 108 census (2026-11-09): 0.338 x 0.57 with the Turncoat retired. Rules 106 census (2026-10-30): 0.321 x 0.62 with the combo that pays. Rules 105 census (2026-10-29): 0.338 x 0.67 with the crawl retired. Rules 103 census (2026-10-28): 0.242 x 0.39 with relics that awaken. Rules 101 census (2026-10-28): 0.308 x 0.55 with the build that pays. Rules 100 census (2026-10-28): 0.346 x 0.68 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.388 x 0.60 with the Flurry. Rules 98 census (2026-10-27): 0.383 x 0.70 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.350 x 0.61 with Triples. Rules 95 census (2026-10-26): 0.375 x 0.72 with Element pairs. Rules 94 census (2026-10-25): 0.321 x 0.50 with the match rules. Rules 93 census (2026-10-25): 0.379 x 0.68 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.287 x 0.48 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.325 x 0.56 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.362 x 0.71 after each run took its own Gate. Rules 88 census (2026-10-24): 0.371 x 0.65 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.321 x 0.55 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.338 x 0.63 after the learned-rule reseed. Rules 84 census (2026-10-22): 0.350 x 0.65 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.346 x 0.60 after the Reprise reseed. Rules 82 census (2026-10-22): 0.254 x 0.38 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.296 x 0.47 after the Keeper reseed. Rules 80 census (2026-10-21): 0.300 x 0.53 after the Masks reseed. Rules 79 census (2026-10-21): 0.325 x 0.52 after the Carve reseed. Rules 77 census (2026-10-21): 0.313 x 0.55 after the evolutions reseed. Rules 76 census (2026-10-21): 0.313 x 0.49 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.296 x 0.50 after the boss-doors reseed. Rules 73 census (2026-10-21): 0.350 x 0.58 after the miss bank reseed. Rules 72 census (2026-10-20): 0.325 x 0.61 after the Layers reseed. Rules 71 census (2026-10-20): 0.325 x 0.59 after the Fold reseed. Rules 70 census (2026-10-20): 0.317 x 0.51 after the Wanderers reseed. Rules 68 census (2026-10-18): 0.296 x 0.49 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.342 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.333 x 0.57 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.321 x 0.56 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.346 x 0.57. Rules 62 census (2026-10-07): 0.317 x 0.60 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.317 x 0.57 after the rules-version reseed. Rules 55 census (2026-10-03): 0.354 x 0.65 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.329 x 0.57 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.338 x 0.57, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.329 x 0.54 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.358 x 0.64 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.362 x 0.63. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.367 x 0.65, more turns a floor is more moments worth pinning after a miss. Before: Re-banded core to common. It read 1.000 while the census pressed it at floor open regardless of the board; pressed after a miss, where a pin has a reason, it reads 0.158 of floors at 0.23 pins a floor. Gen 261 cut the clause calling 0.158 “the reference miss rate”: the miss rate is 0.471, and 0.158 is the share of floors on which the census finds a moment worth pinning at all. Gen 262 re-measured it from 0.438 x 0.75 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner. Gen 263 re-measured it from 0.375 x 0.66 when floor 10 became the lantern hall.'
    },
    census: { counters: ['pin'] },
    hall: { rooms: ['cartographer-pin', 'keeper-pin', 'pin', 'skittish', 'looking-glass', 'feat-keeper-pinned'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_pin',
                title: tr.s('Pin tiles'),
                description:
                    tr.s('Marks tiles to track mentally (pin budget per run; scholar contracts may cap total pins). Pins do **not** disqualify perfect clear by themselves.')
            }
        }
    }
});
