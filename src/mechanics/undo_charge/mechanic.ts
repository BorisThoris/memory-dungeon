import { defineMechanic } from '../define';

/**
 * Undo Use: per floor pending mistake recovery.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.undo_charge',
    node: {
        label: 'Undo Use',
        kind: 'inventory',
        role: 'per_floor_pending_mistake_recovery',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/run-creation-rules.ts',
            'src/shared/next-floor-run-state-rules.ts'
        ],
        reads: ['undoUsesThisFloor'],
        writes: ['undoUsesThisFloor'],
        enables: ['power.undo_resolve'],
        blocks: [],
        softlockGuards: ['one-default-use-per-floor', 'nonnegative-charge'],
        tests: [
            'src/shared/run-inventory.test.ts',
            'src/shared/next-floor-run-state-rules.test.ts',
            'src/shared/gameplay-core.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.run_flow',
            target: 'inventory.undo_charge',
            kind: 'grants',
            label: 'rearms the floor Undo'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['undoUsesThisFloor'],
        note: 'A per-floor budget rather than a run charge, and the field name says so. The one condition - a pair mid-resolution - is told to the player in the tool reason and taken by the dock from the same rule, so the button and the sentence cannot disagree.'
    },
    census: { counters: ['undo'] },
    hall: { rooms: ['undo'] },
    codex: { see: [{ list: 'power', topic: 'power_undo_resolve' }] }
});
