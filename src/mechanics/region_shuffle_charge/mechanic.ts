import { defineMechanic } from '../define';

/**
 * Row and Swap Charge Inventory: targeted board control resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.region_shuffle_charge',
    node: {
        label: 'Row and Swap Charge Inventory',
        kind: 'inventory',
        role: 'targeted_board_control_resource',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts'
        ],
        reads: ['regionShuffleCharges', 'noShuffle'],
        writes: ['regionShuffleCharges'],
        enables: ['power.region_shuffle', 'power.tile_swap'],
        blocks: [],
        softlockGuards: ['non-negative-counter', 'clear-flip-state', 'hidden-target-only', 'no-shuffle-contract'],
        tests: [
            'src/shared/run-inventory.test.ts',
            'src/shared/board-power-actions.test.ts',
            'src/shared/gameplay-core.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'inventory.region_shuffle_charge',
            kind: 'modifies',
            label: 'grants and consumes typed row/swap charges'
        },
        {
            source: 'inventory.region_shuffle_charge',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows remaining targeted control'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['regionShuffleCharges'],
        note: 'Shared by the row shuffle and the tile swap, which is why the census gives them separate counter ids on separate passes rather than one row - and why a Scholar contract, which gates this field, forbids the swap as well as the two shuffles.'
    },
    census: { counters: ['regionShuffle'] },
    hall: { rooms: ['tile-swap', 'row-shuffle'] },
    codex: { see: [{ list: 'power', topic: 'power_region_shuffle' }, { list: 'core', topic: 'powers' }] }
});
