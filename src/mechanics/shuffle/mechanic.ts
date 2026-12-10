import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Full Board Shuffle: global hidden board reordering.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.shuffle',
    node: {
        label: 'Full Board Shuffle',
        kind: 'power',
        role: 'global_hidden_board_reordering',
        evidence: [
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/store/runSurfaceState.ts'
        ],
        reads: ['shuffleCharges', 'shuffleNonce', 'tileStates', 'noShuffle', 'tilePositions'],
        writes: [
            'shuffleCharges',
            'shuffleNonce',
            'tileStates',
            'forgottenTileIdsThisFloor',
            'powersUsedThisRun',
            'feedbackLines'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['two-hidden-pairs', 'clear-flip-state', 'deterministic-seed', 'no-shuffle-contract'],
        tests: [
            'src/shared/board-power-actions.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/renderer/store/runSurfaceState.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'power.shuffle',
            kind: 'modifies',
            label: 'executes deterministic full shuffle'
        },
        {
            source: 'inventory.shuffle_charge',
            target: 'power.shuffle',
            kind: 'enables',
            label: 'funds a full-board reorder'
        },
        {
            source: 'power.shuffle',
            target: 'inventory.shuffle_charge',
            kind: 'consumes',
            label: 'spends a charge unless free'
        },
        {
            source: 'power.shuffle',
            target: 'objective.floor_clear',
            kind: 'counterplay',
            label: 'reorders unresolved hidden pairs'
        },
        {
            source: 'power.shuffle',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows shuffle cause and balance'
        },
        {
            source: 'inventory.contract_loadout',
            target: 'power.shuffle',
            kind: 'gates',
            label: 'noShuffle disables full-board reorder'
        }
    ],
    ledger: {
        counter: 'shuffle',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 123 census (2026-12-10): 0.214 x 0.21 with the Pendulum on the shelf. Rules 114 census (2026-11-29): 0.198 x 0.20 with the relic pool seam. Rules 105 census (2026-10-29): 0.197 x 0.20 with the crawl retired. Rules 96 census (2026-10-26): 0.211 x 0.21 with Triples. Rules 95 census (2026-10-26): 0.205 x 0.20 with Element pairs. Rules 88 census (2026-10-24): 0.207 x 0.21 after the meteor-wall reseed. Rules 85 census (2026-10-22): 0.206 x 0.21 after the Spiral reseed. Rules 83 census (2026-10-22): 0.194 x 0.19 after the Reprise reseed. Rules 82 census (2026-10-22): 0.210 x 0.21 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.195 x 0.19 after the Keeper reseed. Rules 79 census (2026-10-21): 0.191 x 0.19 after the Carve reseed. Rules 78 census (2026-10-21): 0.198 x 0.20 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.202 x 0.20 after the evolutions reseed. Rules 74 census (2026-10-21): 0.188 x 0.19 after the Layers-apart reseed. Rules 71 census (2026-10-20): 0.190 x 0.19 after the Fold reseed. Rules 70 census (2026-10-20): 0.201 x 0.20 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.203 after the Still Bell reseed. Rules 67 census (2026-10-18): 0.189 x 0.19 after the reseed that brought the Storm Glass. Rules 65 census (2026-10-15): 0.199 x 0.20 over the forty-run census (960 floors). Rules 65 census (2026-10-15): 0.221 x 0.22 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.208 x 0.21. Rules 63 census (2026-10-09): 0.212 x 0.21 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.192 x 0.19 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.200 x 0.20 after the rules-version reseed. Rules 55 census (2026-10-03): 0.163 x 0.16 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.204 x 0.20 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.229 x 0.23 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.138 x 0.14 after the seeded opening and rules-version reseed. Re-banded core to common at Gen 207. It read 1.000 of floors on a census that built a fresh run for every floor; across a real run it is 0.196, because a run starts with one shuffle charge and only one floor curio grants another. Nothing about the tool changed - the band was describing the instrument. Gen 205 also moved the census press off the halfway mark, where a break that empties the board in one turn skips it entirely.'
    },
    census: { counters: ['shuffle'] },
    hall: { rooms: ['shuffle', 'pin', 'no-shuffle'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_full_shuffle',
                title: tr.s('Full-board shuffle'),
                description:
                    tr.s('Spends a shuffle charge to permute hidden tiles (rules may use weaker “rows only” shuffle). May incur shuffle score tax when enabled.')
            }
        }
    }
});
