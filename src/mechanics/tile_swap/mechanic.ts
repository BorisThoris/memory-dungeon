import { defineMechanic } from '../define';

/**
 * Hidden Tile Swap: player selected board reordering.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.tile_swap',
    node: {
        label: 'Hidden Tile Swap',
        kind: 'power',
        role: 'player_selected_board_reordering',
        evidence: [
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/store/runSurfaceState.ts',
            'src/renderer/store/tilePressController.ts'
        ],
        reads: ['regionShuffleCharges', 'shuffleNonce', 'tileStates', 'noShuffle', 'tilePositions'],
        writes: [
            'regionShuffleCharges',
            'shuffleNonce',
            'tileStates',
            'forgottenTileIdsThisFloor',
            'powersUsedThisRun',
            'feedbackLines'
        ],
        enables: ['trait.conduit', 'trait.stasis', 'objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'two-distinct-hidden-targets',
            'clear-flip-state',
            'no-shuffle-contract',
            'matchable-pair-remains'
        ],
        tests: [
            'src/shared/board-power-actions.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/renderer/store/tilePressController.test.ts'
        ]
    },
    edges: [
        {
            source: 'power.tile_swap',
            target: 'trait.conduit',
            kind: 'counterplay',
            label: 'sets adjacency'
        },
        {
            source: 'core.gameplay_commands',
            target: 'power.tile_swap',
            kind: 'modifies',
            label: 'executes chosen hidden-tile swap'
        },
        {
            source: 'inventory.region_shuffle_charge',
            target: 'power.tile_swap',
            kind: 'enables',
            label: 'funds a chosen two-tile swap'
        },
        {
            source: 'power.tile_swap',
            target: 'inventory.region_shuffle_charge',
            kind: 'consumes',
            label: 'spends a charge unless free'
        },
        {
            source: 'power.tile_swap',
            target: 'objective.floor_clear',
            kind: 'counterplay',
            label: 'moves two chosen hidden tiles'
        },
        {
            source: 'power.tile_swap',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows swapped targets and balance'
        },
        {
            source: 'inventory.contract_loadout',
            target: 'power.tile_swap',
            kind: 'gates',
            label: 'noShuffle disables chosen tile swap'
        },
        {
            source: 'power.tile_swap',
            target: 'trait.stasis',
            kind: 'counterplay',
            label: 'swap the blocked pair away'
        }
    ],
    ledger: {
        counter: 'tileSwap',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 64 census (2026-10-14): 1.000 x 1.00. Rules 57 census (2026-10-04): 1.000 x 1.00 after the rules-version reseed. Rules 55 census (2026-10-03): 1.000 x 1.00 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 1.000 x 1.00 after the elemental cast rules and deal reseed. Stays core, but on evidence: 1.000 of floors at 1.00 a floor, because nearly every board deals a pair whose halves are not touching. Before, it was pressed unconditionally and read 1.000 by construction, which is the instrument agreeing with itself.'
    },
    census: { counters: ['tileSwap'] },
    hall: { rooms: ['tile-swap'] },
    codex: { see: [{ list: 'core', topic: 'powers' }] }
});
