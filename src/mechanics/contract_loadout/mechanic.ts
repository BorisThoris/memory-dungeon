import { defineMechanic } from '../define';

/**
 * Contract Loadout Projection: immutable run restriction projection.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.contract_loadout',
    node: {
        label: 'Contract Loadout Projection',
        kind: 'inventory',
        role: 'immutable_run_restriction_projection',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/run-creation-rules.ts',
            'src/shared/board-power-availability.ts',
            'src/shared/board-power-actions.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['activeContract', 'noShuffle', 'noDestroy', 'maxPinsTotalRun'],
        writes: [],
        enables: ['progression.run_flow'],
        blocks: [],
        softlockGuards: [
            'read-only-projection',
            'run-start-lock',
            'power-legality-checks',
            'terminal-completion-route'
        ],
        tests: [
            'src/shared/run-inventory.test.ts',
            'src/shared/run-creation-rules.test.ts',
            'src/shared/board-power-actions.test.ts',
            'src/shared/softlock-generator-contract.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.run_setup',
            target: 'inventory.contract_loadout',
            kind: 'grants',
            label: 'locks the selected contract at run start'
        },
        {
            source: 'inventory.contract_loadout',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows locked restrictions beside affected powers'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['noDestroy'],
        present: ['noShuffle'],
        note: 'The no-destroy clause went with Destroy, so a contract is a no-shuffle contract - and because the row-shuffle charge is what the tile swap spends, the one flag forbids board shuffle, row shuffle and swap alike. Gen 213 re-read the flag against what it gates rather than against its name, and repointed the last sentence that still said otherwise.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'Chosen at run creation and unchanged by any floor, and no census pass takes a contract - so the census could only ever report it absent. What it gates is censused: the shuffle charges it forbids each carry a row.'
        }
    },
    hall: { rooms: ['no-shuffle'] },
    codex: {
        see: [
            { list: 'contract', topic: 'contract_scholar' },
            { list: 'contract', topic: 'contract_pin_vow' },
            { list: 'contract', topic: 'contract_max_mismatches' }
        ]
    }
});
