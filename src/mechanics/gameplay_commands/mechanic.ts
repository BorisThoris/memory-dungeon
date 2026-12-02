import { defineMechanic } from '../define';

/**
 * Deterministic Gameplay Command Core: authoritative command reducer.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'core.gameplay_commands',
    node: {
        label: 'Deterministic Gameplay Command Core',
        kind: 'core',
        role: 'authoritative_command_reducer',
        evidence: [
            'src/shared/gameplay-core-contracts.ts',
            'src/shared/gameplay-core.ts',
            'src/shared/gameplay-core-adapters.ts',
            'src/shared/gameplay-journal.ts',
            'src/renderer/store/runSurfaceState.ts',
            'src/renderer/store/tilePressController.ts',
            '.ai/GAMEPLAY_MIGRATION.md'
        ],
        reads: [
            'gameplayCommands',
            'matchedFindables',
            'peekCharges',
            'shuffleCharges',
            'regionShuffleCharges',
            'shuffleNonce',
            'pinnedTileIds',
            'featuredObjectiveStreak',
            'featuredObjectiveCompleted',
            'gambitAvailableThisFloor',
            'gambitThirdFlipUsed',
            'flippedTileIds',
            'tileTraitKind',
            'adjacentTraits',
            'matchResolutionsThisFloor'
        ],
        writes: [
            'gameplayEvents',
            'gameplayCommandJournal',
            'gameplayEventJournal',
            'scoreRequests',
            'gambitCommitRequests',
            'peekCharges',
            'shuffleCharges',
            'regionShuffleCharges',
            'shuffleNonce',
            'pinnedTileIds',
            'pinsPlacedCountThisRun',
            'score',
            'peekRevealedTileIds',
            'forgottenTileIdsThisFloor',
            'feedbackLines'
        ],
        enables: ['persistence.run_summary', 'simulation.gameplay_replay'],
        blocks: [],
        softlockGuards: ['strict-command-schema', 'definition-version-gate', 'atomic-condition-rejection'],
        tests: [
            'src/shared/gameplay-core.test.ts',
            'src/shared/gameplay-journal.test.ts',
            'src/renderer/store/runSurfaceState.test.ts',
            'src/renderer/store/tilePressController.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'emits typed feedback'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        present: ['GAMEPLAY_CONTENT_DEFINITIONS', 'definitions.length + 8', 'definitions.length + 7'],
        note: 'The simulation drew from a slot range with a dead slot in it after the destroy and stray commands left, wasting one pick in every n on nothing. The slots were compacted, and Gen 213 re-checked the arithmetic rather than the story: the range is the definition count plus eight and the last special slot is plus seven, so every slot in the range still reaches a command.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'The command bus every other mechanic runs on, so every counter in the census is already a count of it; a row of its own would be the census counting itself.'
        }
    },
    hall: { rooms: ['journal'] },
    codex: { none: 'The command core is how every action is applied; a player never sees it, so the Codex has nothing to say.' }
});
