import { defineMechanic } from '../define';

/**
 * Run Setup Composition: authoritative pre run loadout selection.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.run_setup',
    node: {
        label: 'Run Setup Composition',
        kind: 'progression',
        role: 'authoritative_pre_run_loadout_selection',
        evidence: ['src/shared/run-creation-rules.ts', 'src/renderer/store/runStartState.ts'],
        reads: ['startingKit'],
        writes: ['activeContract', 'activeMutators'],
        enables: ['inventory.contract_loadout', 'inventory.mutator_loadout', 'progression.run_flow'],
        blocks: [],
        softlockGuards: ['menu-owned-selection', 'copy-on-run-start', 'no-mid-run-contract-edit'],
        tests: ['src/shared/run-creation-rules.test.ts', 'src/renderer/store/runStartState.test.ts']
    },
    edges: [
        {
            source: 'progression.run_setup',
            target: 'progression.run_flow',
            kind: 'enables',
            label: 'starts play with one authoritative configuration'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['initialStrayRemoveCharges'],
        present: ['CHAOS_MUTATORS'],
        note: 'A chaos setup granted a stray-remove charge alongside the joker. Stray is gone, so it grants the joker and the three chaos mutators - which is what a chaos run was for. Gen 213 re-checked the grant against the setup builder rather than against the sentence describing it.'
    },
    census: { counters: ['wildMatch'] },
    hall: { checkedElsewhere: 'Run setup happens before any board: the soak plays whole runs from it at every setup, and the playtest starts runs from the main menu.' },
    codex: { none: 'Run setup is the menu’s choice of mode, featured run and contracts; each choice has its own Codex entry, and setup itself has none.' }
});
