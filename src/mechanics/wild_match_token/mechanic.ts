import { defineMechanic } from '../define';

/**
 * Wild Match Token: persistent single wild match resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.wild_match_token',
    node: {
        label: 'Wild Match Token',
        kind: 'inventory',
        role: 'persistent_single_wild_match_resource',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/run-creation-rules.ts',
            'src/shared/gameplay-core.ts',
            'src/shared/next-floor-transition-rules.ts'
        ],
        reads: ['wildMatchesRemaining', 'wildTileId', 'tileStates'],
        writes: ['wildMatchesRemaining', 'gameplayCommands', 'gameplayEvents', 'feedbackLines'],
        enables: ['board.wild_joker_tile', 'power.wild_match', 'objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'nonnegative-counter',
            'one-token-per-match',
            'flipped-wild-pair-only',
            'unspent-token-persists-across-floors'
        ],
        tests: [
            'src/shared/run-inventory.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/shared/game.test.ts'
        ]
    },
    edges: [
        {
            source: 'mode.wild_run',
            target: 'inventory.wild_match_token',
            kind: 'grants',
            label: 'starts the run with one wildcard spend'
        },
        {
            source: 'inventory.wild_match_token',
            target: 'board.wild_joker_tile',
            kind: 'enables',
            label: 'carries joker generation into the next floor'
        },
        {
            source: 'inventory.wild_match_token',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows the remaining wildcard balance'
        },
        {
            source: 'core.gameplay_commands',
            target: 'inventory.wild_match_token',
            kind: 'modifies',
            label: 'applies the one-token inventory decrement'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['wildMatchesRemaining'],
        note: 'The token and the joker tile are two halves of one system and move together: the count the run carries is the count of joker matches left, and Gen 207 showed both landing on floor one of a setup run and nowhere else.'
    },
    census: { counters: ['wildMatch'] },
    hall: { rooms: ['wild'] },
    codex: { see: [{ list: 'power', topic: 'power_wild' }] }
});
