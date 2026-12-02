import { defineMechanic } from '../define';

/**
 * Meteor Shard Findable: remembered pair grants a meteor.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'findable.meteor_shard',
    node: {
        label: 'Meteor Shard Findable',
        kind: 'findable',
        role: 'remembered_pair_grants_a_meteor',
        evidence: [
            'src/shared/findables.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/store/itemDropFeed.ts'
        ],
        reads: ['matchedFindables', 'tileStates'],
        writes: ['meteorCharges', 'feedbackLines'],
        enables: ['inventory.meteor_charge'],
        blocks: [],
        softlockGuards: ['matched-pair-only', 'face-down-carrier-unmarked'],
        tests: ['src/shared/findables.test.ts', 'src/renderer/components/ItemDropPopup.test.tsx']
    },
    edges: [
        {
            source: 'findable.meteor_shard',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the claimed shard shows as a rare item drop'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 268,
        present: ['meteor_shard', 'meteorCharges', 'itemDropsBetween'],
        note: 'The meteor shard (2026-10-08): a pickup pair that grants a meteor. Its face-down carrier no longer wears a corner diamond or an orange ring (player-visible-board.ts strips pickup identity off face-down cards: the owner, the dots on the bottom right gave pairs away), and claiming it is an item drop, rare, rather than a stamp gone in under a second.'
    },
    census: {
        exemption: {
            generation: 268,
            reason: 'The census counts findables claimed as one channel and the shard is one of two kinds in it; the whole-run soak claims shards across its runs, and the item-drop tests read a claimed shard off the journal.'
        }
    },
    hall: { rooms: ['meteor-shard'] },
    codex: { none: 'The Codex has no entry for the meteor shard: its findables entry names only the score glint.' }
});
