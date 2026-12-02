import { defineMechanic } from '../define';

/**
 * Typed Build Strategy Evaluation: route outcome and strategy balance gate.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'simulation.build_evaluation',
    node: {
        label: 'Typed Build Strategy Evaluation',
        kind: 'simulation',
        role: 'route_outcome_and_strategy_balance_gate',
        evidence: ['src/shared/balance-simulation.ts', 'src/shared/gameplay-core.ts'],
        reads: ['gameplayEvents', 'totalScore'],
        writes: ['balanceProfileReport'],
        enables: ['economy.score_and_rewards', 'safety.softlock_fairness'],
        blocks: [],
        softlockGuards: [
            'typed-route-command-only',
            'one-outcome-per-cleared-floor',
            'zero-rejected-profile-choices',
            'multi-seed-profile-bounds'
        ],
        tests: ['src/shared/balance-simulation.test.ts']
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'simulation.build_evaluation',
            kind: 'tested_by',
            label: 'drives profile route transitions without parallel reward arithmetic'
        },
        {
            source: 'simulation.build_evaluation',
            target: 'economy.score_and_rewards',
            kind: 'tested_by',
            label: 'checks live score consequences'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['runBalanceSimulation'],
        note: 'A tool for tuning rather than a rule. It is the thing that produced the re-bands in this ledger, which is the argument for exempting it from being censused by itself - but not from being checked: it still feeds the long-run depth gate, so a broken evaluator fails a gate rather than quietly agreeing with whatever it is asked.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'A tool for tuning the game rather than a rule inside it; it feeds the long-run depth gate, so a broken evaluator fails a gate rather than quietly agreeing with whatever it is asked.'
        }
    },
    hall: { checkedElsewhere: 'Build evaluation scores whole runs, not a board: the balance simulation and the seed sweep gate drive it over many seeds.' },
    codex: { none: 'Build evaluation is a balance simulation the gates run; a player never sees it, so the Codex has nothing to say.' }
});
