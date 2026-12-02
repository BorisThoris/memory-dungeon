import { defineMechanic } from '../define';

/**
 * Run Progression Flow: typed flat replayable floor transition.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.run_flow',
    node: {
        label: 'Run Progression Flow',
        kind: 'progression',
        role: 'typed_flat_replayable_floor_transition',
        evidence: [
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/next-floor-run-state-rules.ts',
            'src/shared/gameplay-core-contracts.ts',
            'src/shared/gameplay-core.ts',
            'src/shared/gameplay-core-adapters.ts',
            'src/renderer/store/levelCompleteSurfaceState.ts',
            'src/renderer/store/gameplayFeedbackAdapter.ts'
        ],
        reads: ['levelComplete', 'lastLevelResult', 'powersUsedThisRun', 'nextFloor'],
        writes: [
            'nextFloor',
            'tileStates',
            'timerState',
            'gameplayCommandJournal',
            'gameplayEventJournal',
            'feedbackLines'
        ],
        enables: ['objective.floor_clear', 'phase.memorize'],
        blocks: [],
        softlockGuards: [
            'navigation-contracts',
            'strict-floor-advance-command',
            'deterministic-board-generation',
            'parasite-before-board',
            'single-flat-command-journal',
            'pure-transition-no-journal'
        ],
        tests: [
            'src/shared/gameplay-core.test.ts',
            'src/shared/gameplay-core-simulation.test.ts',
            'src/shared/game.test.ts',
            'src/shared/next-floor-run-state-rules.test.ts',
            'src/renderer/store/levelCompleteSurfaceState.test.ts',
            'src/renderer/store/levelCompleteContinuationExecutor.test.ts',
            'src/renderer/store/gameplayFeedbackAdapter.test.ts'
        ]
    },
    edges: [
        {
            source: 'objective.floor_clear',
            target: 'progression.run_flow',
            kind: 'enables',
            label: 'next flow'
        },
        {
            source: 'progression.run_flow',
            target: 'feedback.gameplay_hud',
            kind: 'enables',
            label: 'route feedback'
        },
        {
            source: 'progression.run_flow',
            target: 'core.gameplay_commands',
            kind: 'triggers',
            label: 'submits one strict floor advance command'
        },
        {
            source: 'core.gameplay_commands',
            target: 'progression.run_flow',
            kind: 'modifies',
            label: 'owns parasite pressure board construction and floor-start perk consequences'
        },
        {
            source: 'progression.run_flow',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'projects typed floor readiness parasite and banish outcomes'
        },
        {
            source: 'core.board_turn_resolution',
            target: 'progression.run_flow',
            kind: 'enables',
            label: 'produces the complete pair-cleared floor result'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['createGameplayFloorAdvanceCommand'],
        note: 'Exempt from the census because it is the frame the census steps; a floor ends when the board is empty, proven by the endless simulation clearing 1.00 of floors at every miss rate. The advance is still one typed command rather than a screen between boards, which is what Gen 182 left. Re-run at Gen 261: 430 sampled floors, 0 issue floors, 997 trait floors and 0 dead ones over a thousand-floor sweep.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'The frame the census itself steps, so it cannot observe the thing stepping it. The endless simulation clearing 1.00 of floors at every miss rate is what stands behind it instead.'
        }
    },
    hall: { rooms: ['combo-carries', 'next-floor', 'realm-travel', 'realm-chill'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_descent' }] }
});
