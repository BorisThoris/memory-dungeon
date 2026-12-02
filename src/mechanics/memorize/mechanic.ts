import { defineMechanic } from '../define';

/**
 * Memorize Study Window: bounded pre flip information window.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'phase.memorize',
    node: {
        label: 'Memorize Study Window',
        kind: 'progression',
        role: 'bounded_pre_flip_information_window',
        evidence: [
            'src/shared/scoring-rules.ts',
            'src/renderer/store/runTimerController.ts',
            'src/shared/run-timer-rules.ts'
        ],
        reads: ['memorizeMs', 'activeMutators', 'gameMode'],
        writes: ['timerState', 'runStatus'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['minimum-memorize-ms', 'timer-lifecycle', 'meditation-mode-override'],
        tests: ['src/shared/scoring-rules.test.ts', 'src/renderer/store/runTimerController.test.ts']
    },
    edges: [
        {
            source: 'phase.memorize',
            target: 'objective.floor_clear',
            kind: 'enables',
            label: 'starts informed tile play'
        },
        {
            source: 'progression.run_flow',
            target: 'phase.memorize',
            kind: 'enables',
            label: 'prepares the deterministic board and study timer'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['memorizeMs'],
        note: 'Exempt from the census by argument rather than omission: every floor opens with it, so a counter would read 1.00 on every row and prove nothing. What can be checked is that the window is still a run-creation value a mutator can move, which is what the mutator-effect audit presses it through.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'Every floor opens with it, so a counter would read 1.00 on every row and prove nothing. What can be pressed is pressed: the mutator-effect audit moves the window and requires the change to show.'
        }
    },
    hall: { rooms: ['long-look', 'short-memorize', 'realm-smoke'] },
    codex: {
        see: [
            { mutator: 'short_memorize' },
            { list: 'core', topic: 'memorize' },
            { list: 'settings', topic: 'meta_memorize_pacing' }
        ]
    }
});
