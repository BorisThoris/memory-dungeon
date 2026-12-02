import { defineMechanic } from '../define';

/**
 * Bomb: bought pair destroy resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.bomb',
    node: {
        label: 'Bomb',
        kind: 'power',
        role: 'bought_pair_destroy_resource',
        evidence: [
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/components/runShellToolCatalog.ts'
        ],
        reads: ['bombCharges', 'tileStates', 'pairKeys', 'runStatus'],
        writes: ['bombCharges', 'tileStates', 'matchedPairs', 'gameplayCommands', 'gameplayEvents'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [],
        tests: [
            'src/shared/board-power-actions.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.store_stop',
            target: 'power.bomb',
            kind: 'grants',
            label: 'bombs are bought'
        },
        {
            source: 'power.bomb',
            target: 'objective.floor_clear',
            kind: 'enables',
            label: 'destroys a pair, including the last one'
        },
        {
            source: 'power.bomb',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'a bomb is not a match: no chain, no pop'
        },
        {
            source: 'power.bomb',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'bomb tool and charges in the dock'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        present: ['bombTargetTileId', 'applyBomb', 'bombCharges'],
        note: 'Rules 51 start normal runs with one bomb. Aim it with one face-up card, and its pair goes with no turn, miss or score, never the floor’s last pair. Rules 58 camps replenish bombs with gold; rules 55–57 retain their historical elemental economy. The soak holds every bomb to costing exactly one charge.'
    },
    census: {
        exemption: {
            generation: 262,
            reason: 'Bombs are only bought at the store and the census players never shop. The whole-run soak throws them and requires one to land; two test hall rooms walk the aim and the last-pair guard.'
        }
    },
    hall: { rooms: ['bomb', 'bomb-last-pair'] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
