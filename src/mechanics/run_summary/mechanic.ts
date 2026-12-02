import { defineMechanic } from '../define';

/**
 * Completed Run Journal Persistence: bounded journal persistence.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'persistence.run_summary',
    node: {
        label: 'Completed Run Journal Persistence',
        kind: 'persistence',
        role: 'bounded_journal_persistence',
        evidence: [
            'src/shared/gameplay-journal.ts',
            'src/shared/run-summary-rules.ts',
            'src/shared/save-data.ts',
            'src/main/persistence.ts'
        ],
        reads: ['gameplayCommands', 'gameplayEvents', 'gameplayCommandJournal', 'gameplayEventJournal'],
        writes: ['saveReport'],
        enables: ['simulation.gameplay_replay'],
        blocks: [],
        softlockGuards: ['save-version-gate', 'schema-normalization', 'bounded-retention'],
        tests: [
            'src/shared/gameplay-journal.test.ts',
            'src/shared/run-summary-rules.test.ts',
            'src/shared/save-data.test.ts',
            'src/shared/version-gate.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'persistence.run_summary',
            kind: 'persists',
            label: 'bounded completed-run journal'
        },
        {
            source: 'progression.run_flow',
            target: 'persistence.run_summary',
            kind: 'persists',
            label: 'retains one flat floor command and its exact domain events'
        },
        {
            source: 'core.board_turn_resolution',
            target: 'persistence.run_summary',
            kind: 'persists',
            label: 'retains one outer command instead of nested effect commands'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['createValidatedGameOverRunSummary'],
        note: 'Written once when a run ends, so the floor census cannot see it; the save-field policy gate covers it instead, and no removed field is written back. The summary still goes through validation on the way out, which is what stops a run ending with a shape the save cannot read.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'Written once when a run ends, and no censused run ends: all ten reference runs reach the floor cap at 24 without a game over, so there is no summary for the census to see. The save-field policy gate covers the shape instead.'
        }
    },
    hall: { checkedElsewhere: 'The run summary is written when a run ends: the soak finishes runs to it, and the playtest reads it on the results screen.' },
    codex: { none: 'The run summary is the journal saved when a run ends; the player reads it on the results screen, not in the Codex.' }
});
