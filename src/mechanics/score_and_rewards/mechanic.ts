import { defineMechanic } from '../define';

/**
 * Score And Reward Economy: reward sink.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'economy.score_and_rewards',
    node: {
        label: 'Score And Reward Economy',
        kind: 'economy',
        role: 'reward_sink',
        evidence: ['src/shared/turn-match-scoring-summary-rules.ts', 'src/shared/level-clear-rules.ts'],
        reads: ['score', 'scoreRequests', 'objectiveCompleted', 'totalScore', 'currentLevelScore'],
        writes: ['totalScore', 'currentLevelScore'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['economy-taxonomy-gate'],
        tests: [
            'src/shared/turn-match-scoring-summary-rules.test.ts',
            'src/shared/level-clear-rules.test.ts'
        ]
    },
    edges: [
        {
            source: 'economy.score_and_rewards',
            target: 'feedback.gameplay_hud',
            kind: 'enables',
            label: 'reward copy'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['stray-remove', 'RUN_ECONOMY_DEFINITIONS'],
        present: ['turn-match-scoring-summary-rules', 'level-clear-rules'],
        note: 'Gen 200 took the Destroy and Stray rows out of the economy projection rather than showing them at zero; Gen 213 read the rows that stayed and found both still describing sinks the game does not have - a pickup "forfeited by destroying the carrier", charges spent on "destroy" and "stray-remove". Gen 214 then asked who reads that projection and the answer was nobody: it hung off the dead Inventory screen model, and it is gone. The score itself is unaffected and always was somewhere else - the two modules named here are what the interaction graph has always cited as this mechanic.'
    },
    census: { counters: ['recallMatches'] },
    hall: { rooms: ['spotlight', 'wide-recall', 'silhouette', 'floor-pay', 'featured-streak'] },
    codex: {
        see: [
            { list: 'core', topic: 'scoring' },
            { mutator: 'wide_recall' },
            { mutator: 'silhouette_twist' },
            { mutator: 'shifting_spotlight' },
            { list: 'pickup_and_board', topic: 'board_shifting_spotlight' }
        ]
    }
});
