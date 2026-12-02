import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Flash Pair: deterministic hidden pair reveal.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.flash_pair',
    node: {
        label: 'Flash Pair',
        kind: 'power',
        role: 'deterministic_hidden_pair_reveal',
        evidence: [
            'src/shared/board-power-actions.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/store/runSurfaceState.ts'
        ],
        reads: [
            'flashPairCharges',
            'flashPairRevealedTileIds',
            'tileStates',
            'shuffleNonce',
            'practiceMode',
            'wildMenuRun'
        ],
        writes: [
            'flashPairCharges',
            'flashPairRevealedTileIds',
            'shuffleNonce',
            'powersUsedThisRun',
            'gameplayCommands',
            'gameplayEvents',
            'feedbackLines'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'complete-hidden-pair',
            'clear-flip-state',
            'deterministic-seed',
            'practice-or-wild-use-gate'
        ],
        tests: [
            'src/shared/board-power-actions.test.ts',
            'src/shared/gameplay-core.test.ts',
            'src/renderer/store/runSurfaceState.test.ts'
        ]
    },
    edges: [
        {
            source: 'inventory.flash_pair_charge',
            target: 'power.flash_pair',
            kind: 'enables',
            label: 'funds one deterministic pair reveal'
        },
        {
            source: 'power.flash_pair',
            target: 'inventory.flash_pair_charge',
            kind: 'consumes',
            label: 'spends one Flash charge'
        },
        {
            source: 'core.gameplay_commands',
            target: 'power.flash_pair',
            kind: 'modifies',
            label: 'executes and journals the pure Flash action'
        },
        {
            source: 'power.flash_pair',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows revealed pair and remaining charges'
        }
    ],
    ledger: {
        counter: 'flashPair',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 114 census (2026-11-29): 0.042 x 0.04 with the relic pool seam. Rules 75 census (2026-10-21): 0.041 x 0.04 after the boss-doors reseed. Rules 64 census (2026-10-14): 0.042 x 0.04. Rules 57 census (2026-10-04): 0.042 x 0.04 after the rules-version reseed. Rules 55 census (2026-10-03): 0.042 x 0.04 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.042 x 0.04 after the elemental cast rules and deal reseed. Re-banded common to rare at Gen 207. A setup charge the run hands out once and never refills: 0.042 of the floors in a run, against the 0.158 a fresh-run-per-floor census reported. Rare is what a once-a-run charge is.'
    },
    census: { counters: ['flashPair'] },
    hall: { rooms: ['flash-pair'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_flash_pair',
                title: tr.s('Flash pair'),
                description:
                    tr.s('Briefly reveals a pair (practice / wild-style paths). Treated as a power for perfect-clear and FTUE tracking where applicable.')
            }
        }
    }
});
