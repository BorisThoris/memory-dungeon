import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Undo Pending Resolve: pending mistake recovery with focus cost.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.undo_resolve',
    node: {
        label: 'Undo Pending Resolve',
        kind: 'power',
        role: 'pending_mistake_recovery_with_focus_cost',
        evidence: [
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/store/runSurfaceState.ts',
            'src/renderer/store/useAppStore.ts'
        ],
        reads: ['undoUsesThisFloor', 'runStatus', 'flippedTileIds', 'recallFocus', 'timerState'],
        writes: [
            'undoUsesThisFloor',
            'runStatus',
            'tileStates',
            'recallFocus',
            'forgottenTileIdsThisFloor',
            'timerState',
            'powersUsedThisRun',
            'gameplayCommands',
            'gameplayEvents',
            'feedbackLines'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['resolving-only', 'pending-flips-only', 'one-default-use-per-floor', 'recall-focus-cost'],
        tests: [
            'src/shared/board-power-actions.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/renderer/store/runSurfaceState.test.ts'
        ]
    },
    edges: [
        {
            source: 'inventory.undo_charge',
            target: 'power.undo_resolve',
            kind: 'enables',
            label: 'funds pending resolve recovery'
        },
        {
            source: 'power.undo_resolve',
            target: 'inventory.undo_charge',
            kind: 'consumes',
            label: 'spends one floor Undo'
        },
        {
            source: 'core.gameplay_commands',
            target: 'power.undo_resolve',
            kind: 'modifies',
            label: 'executes and journals pure Undo'
        },
        {
            source: 'power.undo_resolve',
            target: 'objective.floor_clear',
            kind: 'counterplay',
            label: 'recovers a pending mistake with focus cost'
        },
        {
            source: 'power.undo_resolve',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows restored tiles and remaining uses'
        }
    ],
    ledger: {
        counter: 'undo',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 118 census (2026-12-09): 0.633 x 0.63 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.608 x 0.61 with the wayfinding relics. Rules 114 census (2026-11-29): 0.688 x 0.69 with the relic pool seam. Rules 111 census (2026-11-28): 0.667 x 0.67 with scarce gold. Rules 99 census (2026-10-27): 0.746 x 0.75 with the Flurry. Rules 98 census (2026-10-27): 0.758 x 0.76 with rule floors grown by depth. Rules 95 census (2026-10-26): 0.738 x 0.74 with Element pairs. Rules 87 census (2026-10-23): 0.662 x 0.66 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.654 x 0.65 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.637 x 0.64 after the Spiral reseed. Rules 80 census (2026-10-21): 0.679 x 0.68 after the Masks reseed. Rules 79 census (2026-10-21): 0.713 x 0.71 after the Carve reseed. Rules 70 census (2026-10-20): 0.696 x 0.70 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.717 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.721 x 0.72 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.725 x 0.72 after the reseed that brought the Storm Glass. Looking-glass census (2026-10-17): 0.688 x 0.69 after the looking-glass hall took floor 9 of the first cycle. Rules 64 census (2026-10-14): 0.700 x 0.70. Rules 63 census (2026-10-09): 0.675 x 0.68 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.692 x 0.69 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.683 x 0.68 after the rules-version reseed. Rules 55 census (2026-10-03): 0.708 x 0.71 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.658 x 0.66 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.642 x 0.64 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.704 x 0.70 after the seeded opening and useful-shuffle guarantees. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.671 x 0.67, more turns a floor is more resolving pairs to undo. Before: Occupancy 0.467 x 0.47, banded common, and correctly bounded: undo only exists while a pair is resolving, so it cannot exceed the miss rate by much. The reference miss rate is 0.471 of floors, which is the ceiling it sits just under. Gen 261 re-measured it: the note had said 0.483, so the margin it describes was reported as 0.016 when it is 0.004 - undo is now within a rounding step of the rate that bounds it, which is worth knowing before anything else moves the miss rate.'
    },
    census: { counters: ['undo'] },
    hall: { rooms: ['undo', 'wait-on-miss'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_undo_resolve',
                title: tr.s('Undo (during resolve)'),
                description:
                    tr.s('Cancels the pending mismatch/match window before it resolves, restoring flips (limited undos per floor). Counts as a power for perfect clear.')
            }
        }
    }
});
