import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Region Row Shuffle: targeted hidden row reordering.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.region_shuffle',
    node: {
        label: 'Region Row Shuffle',
        kind: 'power',
        role: 'targeted_hidden_row_reordering',
        evidence: [
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/store/runSurfaceState.ts'
        ],
        reads: [
            'regionShuffleCharges',
            'shuffleNonce',
            'tileStates',
            'noShuffle',
            'boardRows',
            'tilePositions'
        ],
        writes: [
            'regionShuffleCharges',
            'shuffleNonce',
            'tileStates',
            'forgottenTileIdsThisFloor',
            'powersUsedThisRun',
            'feedbackLines'
        ],
        enables: ['trait.conduit', 'objective.floor_clear'],
        blocks: [],
        softlockGuards: ['two-hidden-row-tiles', 'clear-flip-state', 'deterministic-seed', 'no-shuffle-contract'],
        tests: [
            'src/shared/board-power-actions.test.ts',
            'src/shared/board-power-availability.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/renderer/store/runSurfaceState.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'power.region_shuffle',
            kind: 'modifies',
            label: 'executes deterministic row shuffle'
        },
        {
            source: 'inventory.region_shuffle_charge',
            target: 'power.region_shuffle',
            kind: 'enables',
            label: 'funds a targeted row reorder'
        },
        {
            source: 'power.region_shuffle',
            target: 'inventory.region_shuffle_charge',
            kind: 'consumes',
            label: 'spends a charge unless free'
        },
        {
            source: 'power.region_shuffle',
            target: 'objective.floor_clear',
            kind: 'counterplay',
            label: 'reorders one unresolved row'
        },
        {
            source: 'power.region_shuffle',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows row and balance'
        },
        {
            source: 'inventory.contract_loadout',
            target: 'power.region_shuffle',
            kind: 'gates',
            label: 'noShuffle disables row reorder'
        }
    ],
    ledger: {
        counter: 'regionShuffle',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 81 census (2026-10-22): 0.988 x 0.99 after the Keeper reseed. Rules 64 census (2026-10-14): 0.996 x 1.00. Rules 62 census (2026-10-07): 0.992 x 0.99 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 1.000 x 1.00 after the rules-version reseed. Rules 55 census (2026-10-03): 0.996 x 1.00 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 1.000 x 1.00 after the elemental cast rules and deal reseed. Rules 50 useful-shuffle census (2026-09-28): 0.996 x 1.00; rows containing only indistinguishable twins no longer spend a charge. Previously: Occupancy 1.000 x 1.00, banded core - it sat at exactly 0.900 against a 0.900 bar until Gen 205 asked what the missing tenth was, and it was the census pressing at a moment a cascade can skip. It sets the same shuffle flag as the full shuffle, so the scholar-style objective catches it; checked against the rule rather than the field name.'
    },
    census: { counters: ['regionShuffle'] },
    hall: { rooms: ['row-shuffle'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_region_shuffle',
                title: tr.s('Row / region shuffle'),
                description:
                    tr.s('Shuffles tiles within a single row (charges per run). Distinct from full-board shuffle.')
            }
        }
    }
});
