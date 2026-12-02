import { defineMechanic } from '../define';

/**
 * Seeded Gameplay Core Simulation: determinism gate.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'simulation.gameplay_replay',
    node: {
        label: 'Seeded Gameplay Core Simulation',
        kind: 'simulation',
        role: 'determinism_gate',
        evidence: [
            'src/shared/gameplay-core.ts',
            'src/shared/gameplay-core-simulation.ts',
            'scripts/sim-gameplay-core.ts'
        ],
        reads: ['gameplayCommands', 'gameplayEvents'],
        writes: ['replayReport'],
        enables: ['safety.softlock_fairness'],
        blocks: [],
        softlockGuards: ['json-round-trip', 'deterministic-event-order', 'nonnegative-inventory', 'seed-sweep'],
        tests: ['src/shared/gameplay-core.test.ts', 'src/shared/gameplay-core-simulation.test.ts']
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'simulation.gameplay_replay',
            kind: 'tested_by',
            label: 'deterministic replay'
        },
        {
            source: 'persistence.run_summary',
            target: 'simulation.gameplay_replay',
            kind: 'enables',
            label: 'retains replay diagnostics'
        },
        {
            source: 'simulation.gameplay_replay',
            target: 'core.gameplay_commands',
            kind: 'tested_by',
            label: 'replays command log'
        },
        {
            source: 'progression.run_flow',
            target: 'simulation.gameplay_replay',
            kind: 'tested_by',
            label: 'replays deterministic floor advancement and rejection'
        },
        {
            source: 'core.board_turn_resolution',
            target: 'simulation.gameplay_replay',
            kind: 'tested_by',
            label: 'replays non-final match transitions exactly'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['runGameplayCoreSimulation'],
        note: 'A tool for verifying the game rather than a rule in it. Its 384-step run stays deterministic and schema-clean after the command slots were compacted, and Gen 261 re-ran it against the par Gen 259 made palette-aware and the deal Gen 260 changed: 384 steps, replayDeterministic true, no invariant violations - so the determinism is the simulation rather than the boards it happened to be given.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'A tool for verifying the game rather than a rule inside it; its own gate is the 384-step deterministic, schema-clean run.'
        }
    },
    hall: { checkedElsewhere: 'Replay re-runs a recorded journal: the endless sim verifies a replay on every floor it plays, at every seed it tops up.' },
    codex: { none: 'Replay is a developer gate that re-runs a recorded journal; a player never sees it, so the Codex has nothing to say.' }
});
