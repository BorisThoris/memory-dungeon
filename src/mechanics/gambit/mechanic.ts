import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Gambit Third Flip: mismatch rescue with failure cost.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.gambit',
    node: {
        label: 'Gambit Third Flip',
        kind: 'power',
        role: 'mismatch_rescue_with_failure_cost',
        evidence: [
            'src/shared/gameplay-core.ts',
            'src/shared/flip-tile-transition.ts',
            'src/shared/gambit-match-rules.ts',
            'src/shared/game.ts',
            'src/renderer/store/runSurfaceState.ts'
        ],
        reads: [
            'gambitCommitRequests',
            'gambitAvailableThisFloor',
            'gambitThirdFlipUsed',
            'flippedTileIds',
            'tileStates'
        ],
        writes: [
            'gambitCommitRequests',
            'gambitAvailableThisFloor',
            'gambitThirdFlipUsed',
            'tries',
            'powersUsedThisRun',
            'feedbackLines'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['exactly-two-flipped', 'hidden-third-target', 'one-per-floor', 'gambit-failure-penalty'],
        tests: [
            'src/shared/gameplay-core.test.ts',
            'src/shared/gambit-match-rules.test.ts',
            'src/shared/game.test.ts',
            'src/renderer/store/runSurfaceState.test.ts',
            'src/renderer/store/useAppStore.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'power.gambit',
            kind: 'triggers',
            label: 'validates and journals a third-flip commitment'
        },
        {
            source: 'inventory.gambit_token',
            target: 'power.gambit',
            kind: 'enables',
            label: 'funds one third-flip rescue per floor'
        },
        {
            source: 'power.gambit',
            target: 'inventory.gambit_token',
            kind: 'consumes',
            label: 'commits the floor token on rescue or miss'
        },
        {
            source: 'power.gambit',
            target: 'objective.floor_clear',
            kind: 'counterplay',
            label: 'can rescue a mismatched pair while retaining failure cost'
        },
        {
            source: 'power.gambit',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'emits the typed third-flip commitment cue'
        },
        {
            source: 'power.gambit',
            target: 'power.wild_match',
            kind: 'synergy',
            label: 'third-flip rescue can complete a wildcard pair'
        }
    ],
    ledger: {
        counter: 'gambit',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 117 census (2026-12-08): 0.575 x 0.57 with the wayfinding relics. Rules 114 census (2026-11-29): 0.633 x 0.63 with the relic pool seam. Rules 109 census (2026-11-27): 0.625 x 0.63 with relics that decide the run. Rules 103 census (2026-10-28): 0.567 x 0.57 with relics that awaken. Rules 102 census (2026-10-28): 0.596 x 0.60 with fusions. Rules 98 census (2026-10-27): 0.675 x 0.68 with rule floors grown by depth. Rules 94 census (2026-10-25): 0.617 x 0.62 with the match rules. Rules 92 census (2026-10-25): 0.571 x 0.57 after the omens began to grow with the runs played. Rules 90 census (2026-10-24): 0.696 x 0.70 after each run took its own Gate. Rules 83 census (2026-10-22): 0.621 x 0.62 after the Reprise reseed. Rules 81 census (2026-10-22): 0.583 x 0.58 after the Keeper reseed. Rules 76 census (2026-10-21): 0.600 x 0.60 after the relic-slots reseed. Rules 72 census (2026-10-20): 0.608 x 0.61 after the Layers reseed. Rules 68 census (2026-10-18): 0.637 x 0.64 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.613 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.658 x 0.66 after the looking-glass hall took floor 9 of the first cycle. Rules 64 census (2026-10-14): 0.646 x 0.65. Rules 62 census (2026-10-07): 0.629 x 0.63 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.633 x 0.63 after the rules-version reseed. Rules 55 census (2026-10-03): 0.662 x 0.66 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.604 x 0.60 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.579 x 0.58 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.650 x 0.65 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.642 x 0.64. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.654 x 0.65, more turns a floor is more first misses to spend the third flip on. Before: Occupancy 0.458 x 0.46, banded common. One third flip per floor, spent on the first miss, which is the only moment it can be spent - so its share tracks the chance a floor has a miss at all. Gen 262 re-measured it from 0.671 x 0.67 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner.'
    },
    census: { counters: ['gambit'] },
    hall: { rooms: ['gambit', 'wait-on-miss'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_gambit',
                title: tr.s('Gambit (third flip)'),
                description:
                    tr.s('Once per floor, after two flips, you may try a third card to complete a pair; a wrong gambit still costs a miss. Counts as a power for perfect clear when used. Resolve **feel** can differ from a normal two-flip miss when **Echo** is on—see **Resolve timing & echo**.')
            }
        }
    }
});
