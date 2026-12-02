import { defineMechanic } from '../define';

/**
 * Score Glint Findable: remembered pair value source.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'findable.score_glint',
    node: {
        label: 'Score Glint Findable',
        kind: 'findable',
        role: 'remembered_pair_value_source',
        evidence: [
            'src/shared/findables.ts',
            'src/shared/match-claim-rules.ts',
            'src/shared/gameplay-core-adapters.ts',
            'src/shared/game.ts'
        ],
        reads: ['matchedFindables', 'tileStates'],
        writes: ['scoreRequests', 'score', 'feedbackLines'],
        enables: [],
        blocks: [],
        softlockGuards: ['matched-pair-only', 'typed-score-request', 'destroy-forfeits-findable'],
        tests: [
            'src/shared/findables.test.ts',
            'src/shared/game.test.ts',
            'src/shared/gameplay-core.test.ts'
        ]
    },
    edges: [
        {
            source: 'findable.score_glint',
            target: 'core.gameplay_commands',
            kind: 'triggers',
            label: 'matched Score Glint command'
        },
        {
            source: 'findable.score_glint',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows score source'
        },
        {
            source: 'findable.score_glint',
            target: 'core.board_turn_resolution',
            kind: 'triggers',
            label: 'contributes typed score request under the outer turn'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['destroyText', 'forfeited by destroying the carrier'],
        note: 'Its reward row carried a field saying Destroy forfeits the score. Replaced with the rule that is true: a break which takes the carrier spills the glint and pays it. Gen 213 found the same dead promise a second time in the economy row for findable pickups and repointed it; Gen 214 found that row had no reader at all and removed it, so the rule now lives in one place rather than two.'
    },
    census: { counters: ['findablesClaimed'] },
    hall: { rooms: ['score-glint', 'dense-pickups'] },
    codex: { see: [{ list: 'pickup_and_board', topic: 'pickup_findables' }] }
});
