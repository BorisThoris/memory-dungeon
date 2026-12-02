import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Wild Joker Tile: single tile pair bridge.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.wild_joker_tile',
    node: {
        label: 'Wild Joker Tile',
        kind: 'board',
        role: 'single_tile_pair_bridge',
        evidence: [
            'src/shared/board-tile-generation-rules.ts',
            'src/shared/tile-identity.ts',
            'src/shared/game.ts',
            'src/shared/board-inspection.ts'
        ],
        reads: ['wildMatchesRemaining', 'wildTileId', 'tileStates', 'pairKeys'],
        writes: ['tileStates'],
        enables: ['power.wild_match', 'objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'single-wild-generation',
            'real-actionable-pair-route',
            'completion-safe-stray-removal',
            'terminal-wild-allowed'
        ],
        tests: [
            'src/shared/game.test.ts',
            'src/shared/softlock-fairness.test.ts',
            'src/shared/board-tile-generation-rules.test.ts'
        ]
    },
    edges: [
        {
            source: 'mode.wild_run',
            target: 'board.wild_joker_tile',
            kind: 'triggers',
            label: 'generates one joker tile while a token remains'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['SINGLETON_UTILITY_PAIR_KEYS'],
        note: 'The last singleton in the game. Gen 196 removed the decoy, the exit, the lever and the shop door; the singleton key list is now exactly one key, pinned by a test, and Gen 213 re-read it to confirm the joker is still the only card in the game without a partner.'
    },
    census: { counters: ['wildMatch'] },
    hall: { rooms: ['wild'] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'board_wild_tile',
                title: tr.s('Wild / joker tile'),
                description:
                    tr.s('Optional tile that can match a normal symbol per run rules. Typically one use per run; shown as Wild in copy.')
            }
        }
    }
});
