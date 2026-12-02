import { defineMechanic } from '../define';

/**
 * Floor Clear: terminal condition.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'objective.floor_clear',
    node: {
        label: 'Floor Clear',
        kind: 'objective',
        role: 'terminal_condition',
        evidence: [
            'src/shared/board-inspection.ts',
            'src/shared/game.ts',
            'src/shared/level-clear-rules.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['tileStates', 'matchedPairs', 'objectiveCompleted', 'tries'],
        writes: ['levelComplete', 'lastLevelResult'],
        enables: ['next_floor'],
        blocks: [],
        softlockGuards: ['isBoardComplete', 'inspectBoardFairness', 'softlock-generator-contract'],
        tests: [
            'src/shared/board-inspection.test.ts',
            'src/shared/softlock-generator-contract.test.ts',
            'src/shared/game.test.ts'
        ]
    },
    edges: [
        {
            source: 'objective.floor_clear',
            target: 'feedback.gameplay_hud',
            kind: 'enables',
            label: 'shows floor clear'
        },
        {
            source: 'core.board_turn_resolution',
            target: 'objective.floor_clear',
            kind: 'enables',
            label: 'advances matched board state toward completion'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['exit is ready'],
        note: 'The in-run line at zero remaining pairs said "Next: exit is ready." There is no exit; a floor ends when the board does. It now says the floor is clear, and the phrase survives only in the comment recording that it went.'
    },
    census: { counters: ['matchResolutions'] },
    hall: { rooms: [
        'pairs',
        'meteor-shard',
        'bomb-last-pair',
        'crucible-last-pair',
        'spiral-par',
        'hold-last-pair',
        'sweep-last-pair',
        'floor-pay',
        'feat-spiral-survived'
    ] },
    codex: { see: [{ list: 'core', topic: 'pairs' }] }
});
