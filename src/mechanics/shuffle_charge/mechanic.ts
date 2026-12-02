import { defineMechanic } from '../define';

/**
 * Shuffle Charge Inventory: full board control resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.shuffle_charge',
    node: {
        label: 'Shuffle Charge Inventory',
        kind: 'inventory',
        role: 'full_board_control_resource',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts'
        ],
        reads: ['shuffleCharges', 'noShuffle'],
        writes: ['shuffleCharges'],
        enables: ['power.shuffle'],
        blocks: [],
        softlockGuards: ['non-negative-counter', 'clear-flip-state', 'no-shuffle-contract'],
        tests: [
            'src/shared/run-inventory.test.ts',
            'src/shared/board-power-actions.test.ts',
            'src/shared/gameplay-core.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'inventory.shuffle_charge',
            kind: 'modifies',
            label: 'grants and consumes typed shuffle charges'
        },
        {
            source: 'inventory.shuffle_charge',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows remaining global control'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['shuffleCharges'],
        note: 'One charge, one dock tool, one spend path; the run-shell tool catalog gate proves no charge field exists without a tool that spends it. Gen 213 re-checked the other direction too - the field is still read by the catalog, so the tool has not been left pointing at nothing.'
    },
    census: { counters: ['shuffle'] },
    hall: { rooms: ['shuffle'] },
    codex: { see: [{ list: 'power', topic: 'power_full_shuffle' }] }
});
