import { defineMechanic } from '../define';

/**
 * Flash Pair Charge: earned pair reveal resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.flash_pair_charge',
    node: {
        label: 'Flash Pair Charge',
        kind: 'inventory',
        role: 'earned_pair_reveal_resource',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/gameplay-core.ts',
            'src/shared/board-power-actions.ts'
        ],
        reads: ['flashPairCharges'],
        writes: ['flashPairCharges'],
        enables: ['power.flash_pair'],
        blocks: [],
        softlockGuards: ['nonnegative-charge', 'practice-or-wild-use-gate'],
        tests: ['src/shared/run-inventory.test.ts', 'src/shared/gameplay-core.test.ts']
    },
    edges: [
        {
            source: 'feedback.gameplay_hud',
            target: 'inventory.flash_pair_charge',
            kind: 'displays',
            label: 'flash pair charge availability'
        }
    ],
    ledger: {
        counter: 'flashPair',
        verdict: 'confirmed',
        generation: 261,
        present: ['flashPairCharges'],
        note: 'Rules 114 census (2026-11-29): 0.042 x 0.04 with the relic pool seam. Rules 75 census (2026-10-21): 0.041 x 0.04 after the boss-doors reseed. Rules 64 census (2026-10-14): 0.042 x 0.04. Rules 57 census (2026-10-04): 0.042 x 0.04 after the rules-version reseed. Rules 55 census (2026-10-03): 0.042 x 0.04 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.042 x 0.04 after the elemental cast rules and deal reseed. Granted by a run setup rather than a plain endless run, which is exactly why the setup pass exists; its spend tracks the flash at 0.042 of the floors in a run. The field is still wired to the dock and to the arming sound.'
    },
    census: { counters: ['flashPair'] },
    hall: { rooms: ['flash-pair'] },
    codex: { see: [{ list: 'power', topic: 'power_flash_pair' }] }
});
