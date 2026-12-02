import { defineMechanic } from '../define';

/**
 * Curio Findable: remembered pair grants a curio item.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'findable.curio',
    node: {
        label: 'Curio Findable',
        kind: 'findable',
        role: 'remembered_pair_grants_a_curio_item',
        evidence: [
            'src/shared/curio-rules.ts',
            'src/shared/board-tile-generation-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/store/itemDropFeed.ts'
        ],
        reads: ['matchedFindables', 'tileStates'],
        writes: ['crucibleCharges', 'feedbackLines'],
        enables: ['inventory.crucible_charge'],
        blocks: [],
        softlockGuards: ['matched-pair-only', 'face-down-carrier-unmarked'],
        tests: [
            'src/shared/curio-rules.test.ts',
            'src/shared/findables.test.ts',
            'src/shared/test-hall-rooms.test.ts'
        ]
    },
    edges: [
        {
            source: 'findable.curio',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the violet corner ring, and the item it held as an epic drop'
        },
        {
            source: 'findable.curio',
            target: 'inventory.relics',
            kind: 'grants',
            label: 'from rules 68 a matched Curio may hold the Miser\'s Purse'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 270,
        present: ['curioReplacesGlint', 'claimCurio', 'CURIO_GLINT_SHARE', 'lastCurioDrop'],
        note: 'The Curio (2026-10-18): the owner asked for more items that do interesting and different things. With no store screen, items reach the player on the board: a fifth of the score glints from floor 2 on are Curios, on their own seeded roll so no other pickup moves, and matching one puts a curio item in hand with an epic drop. One pickup carries every curio item, so the next items need no new marker.'
    },
    census: {
        exemption: {
            generation: 270,
            reason: 'A Curio is a score glint turned over by its own roll, and the census counts findables claimed as one channel. The whole-run soak requires Curios to be claimed across its runs, and the curio room in the test hall walks a claim putting a crucible in hand.'
        }
    },
    hall: { rooms: ['curio'] },
    codex: { see: [{ list: 'power', topic: 'power_crucible' }] }
});
