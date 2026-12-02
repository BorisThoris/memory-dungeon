import { defineMechanic } from '../define';

/**
 * Session Stat Tracking: telemetry sink.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'stats.session_tracking',
    node: {
        label: 'Session Stat Tracking',
        kind: 'stats',
        role: 'telemetry_sink',
        evidence: [
            'src/shared/session-stats-rules.ts',
            'src/shared/run-history.ts',
            'src/shared/achievements.ts'
        ],
        reads: [
            'volatileTraitShuffles',
            'powersUsedThisRun',
            'forgottenTileIdsThisFloor',
            'chunkPairsDroppedThisFloor',
            'chunkDropsThisRun',
            'bestRippleThisFloor',
            'bestRippleThisRun'
        ],
        writes: ['sessionStats', 'achievementProgress'],
        enables: ['feedback.gameplay_hud'],
        blocks: [],
        softlockGuards: ['stats-do-not-drive-legality'],
        tests: [
            'src/shared/session-stats-rules.test.ts',
            'src/shared/run-history.test.ts',
            'src/shared/achievements.test.ts'
        ]
    },
    edges: [
        {
            source: 'stats.session_tracking',
            target: 'feedback.gameplay_hud',
            kind: 'enables',
            label: 'stat feedback'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['pairsDestroyed'],
        note: 'The destroyed-pairs stat could only ever be zero once Destroy left - it had no other writer. The field, its normalizer entry and the long-run feedback branch that listed "destroy pair" among a player’s actions are all gone, and no live source names it.'
    },
    census: { counters: ['recallMistakes'] },
    hall: { rooms: ['session-stats'] },
    codex: { none: 'Session stats are bookkeeping behind the results screen and the achievements, which have Codex entries of their own.' }
});
