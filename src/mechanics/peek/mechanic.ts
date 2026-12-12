import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Peek Power: information conversion.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.peek',
    node: {
        label: 'Peek Power',
        kind: 'power',
        role: 'information_conversion',
        evidence: [
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/store/runSurfaceState.ts',
            'src/renderer/store/tilePressController.ts',
            'src/shared/board-power-targeting.ts'
        ],
        reads: ['peekCharges', 'tileStates', 'recallFocus', 'peekRevealedTileIds'],
        writes: [
            'peekCharges',
            'peekRevealedTileIds',
            'forgottenTileIdsThisFloor',
            'powersUsedThisRun',
            'feedbackLines'
        ],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-target-only', 'clear-flip-state', 'completion-safe-state'],
        tests: [
            'src/shared/board-power-actions.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/renderer/store/runSurfaceState.test.ts',
            'src/renderer/store/tilePressController.test.ts'
        ]
    },
    edges: [
        {
            source: 'inventory.peek_charge',
            target: 'power.peek',
            kind: 'enables',
            label: 'funds information action'
        },
        {
            source: 'power.peek',
            target: 'inventory.peek_charge',
            kind: 'consumes',
            label: 'spends one charge'
        },
        {
            source: 'power.peek',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows target and balance'
        }
    ],
    ledger: {
        counter: 'peek',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 125 census (2026-12-12): 0.905 x 0.91 at the rules-125 reseed, the Knot and the Chain held back. Rules 119 census (2026-12-09): 0.907 x 0.91 with the kindling relics. Rules 117 census (2026-12-08): 0.906 x 0.91 with the wayfinding relics. Rules 116 census (2026-11-30): 0.909 x 0.91 with one upgrade path. Rules 114 census (2026-11-29): 0.886 x 0.89 with the relic pool seam. Rules 110 census (2026-11-28): 0.875 x 0.87 with the relic rework. Rules 102 census (2026-10-28): 0.874 x 0.87 with fusions. Rules 101 census (2026-10-28): 0.877 x 0.88 with the build that pays. Rules 100 census (2026-10-28): 0.867 x 0.87 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.881 x 0.88 with the Flurry. Rules 96 census (2026-10-26): 0.898 x 0.90 with Triples. Rules 94 census (2026-10-25): 0.893 x 0.89 with the match rules. Rules 92 census (2026-10-25): 0.889 x 0.89 after the omens began to grow with the runs played. Rules 90 census (2026-10-24): 0.894 x 0.89 after each run took its own Gate. Rules 88 census (2026-10-24): 0.885 x 0.89 after the meteor-wall reseed. Rules 84 census (2026-10-22): 0.896 x 0.90 after the Sleepers reseed. Rules 81 census (2026-10-22): 0.879 x 0.88 after the Keeper reseed. Rules 77 census (2026-10-21): 0.880 x 0.88 after the evolutions reseed. Rules 75 census (2026-10-21): 0.887 x 0.89 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.888 x 0.89 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.886 x 0.89 after the miss bank reseed. Rules 72 census (2026-10-20): 0.884 x 0.88 after the Layers reseed. Rules 71 census (2026-10-20): 0.891 x 0.89 after the Fold reseed. Rules 70 census (2026-10-20): 0.897 x 0.90 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.895 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.890 x 0.89 after the Miser\u2019s Purse reseed, the run census now 160 runs. Rules 67 census (2026-10-18): 0.876 x 0.88 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.892 x 0.89 after the reseed that brought the Curios, banded common again under the 0.9 line. Looking-glass census (2026-10-17): 0.900 x 0.90 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.901 x 0.90 over the forty-run census (960 floors). Rules 64 census (2026-10-14): 0.904 x 0.90. Rules 62 census (2026-10-07): 0.933 x 0.93 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.892 x 0.89 after the rules-version reseed. Rules 55 census (2026-10-03): 0.883 x 0.88 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.908 x 0.91 after the elemental cast rules and deal reseed. Heat perks census (2026-09-30): 0.875 x 0.88, with the combo’s afterglow and wider pop on the reference player’s hot floors. Ladder carry census (2026-09-29): 0.871 x 0.87, once the whole chain ladder began crossing floors. Rules 51 census (2026-09-28): 0.904 x 0.90 with the starter bomb and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.925 x 0.93. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.929 x 0.93, runs reach the census cap again with the bank held open. Before: Occupancy 0.908 across whole runs, banded core, and it is the one run-scoped charge that clears that bar honestly: a run starts with a single peek and three of the floor curios grant another, so the charge keeps coming back. Read a floor at a time it was 1.000, which was true of 240 first floors rather than of a run (Gen 207). Gen 262 re-measured it from 0.938 x 0.94 once the chain began carrying one link across the stairs: floors open one match nearer Clean and end a little sooner.'
    },
    census: { counters: ['peek'] },
    hall: { rooms: ['resident-greeting', 'peek'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_peek',
                title: tr.s('Peek'),
                description:
                    tr.s('Reveals a hidden tile briefly without committing a full flip sequence (charges). Peeking a findable shows it without claiming it. Useful for verification; still counts as a power where perfect-clear rules apply.')
            }
        }
    }
});
