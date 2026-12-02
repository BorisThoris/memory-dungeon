import { defineMechanic } from '../define';

/**
 * Peek Charge Inventory: build resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.peek_charge',
    node: {
        label: 'Peek Charge Inventory',
        kind: 'inventory',
        role: 'build_resource',
        evidence: ['src/shared/run-inventory.ts', 'src/shared/gameplay-core.ts', 'src/shared/power-verbs.ts'],
        reads: ['peekCharges'],
        writes: ['peekCharges'],
        enables: ['power.peek'],
        blocks: [],
        softlockGuards: ['non-negative-counter', 'availability-check'],
        tests: ['src/shared/run-inventory.test.ts', 'src/shared/gameplay-core.test.ts']
    },
    edges: [
        {
            source: 'inventory.peek_charge',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows current charge balance'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['peekCharges'],
        note: 'Spent as a fall rather than read as a value, so an Echo refund mid-floor cannot hide a spend. That distinction is the reason the census reports charges the way it does, and the field is still the one the dock, the HUD announcement and the tool catalog all read.'
    },
    census: { counters: ['peek'] },
    hall: { rooms: ['peek', 'echo'] },
    codex: { see: [{ list: 'power', topic: 'power_peek' }] }
});
