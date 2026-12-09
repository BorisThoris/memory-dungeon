import { defineMechanic } from '../define';

/**
 * Fuse Cord (rules 119, `relic-pool-kindling.ts`): the first match of each floor pops one rung higher on the ladder. Held back.
 *
 * Written by `yarn new:mechanic inventory.fuse_cord`. The rules stay in src/shared; this file is the relic's graph node
 * and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.fuse_cord',
    node: {
        label: 'Fuse Cord',
        kind: 'inventory',
        role: 'the_first_match_of_each_floor_pops_one_rung_higher_on_the_ladder',
        evidence: ['src/shared/relic-pool-kindling.ts', 'src/shared/chunk-break-rules.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'matchResolutionsThisFloor', 'zoneReplaying', 'holding'],
        writes: ['relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['pairs-leave-together'],
        tests: ['src/shared/relic-pool-kindling.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.fuse_cord', kind: 'grants', label: 'the Fuse Cord is bought at the stop from rules 119, once ready' },
        { source: 'inventory.fuse_cord', target: 'board.chain_chunk_fever', kind: 'modifies', label: 'the floor\'s first match pops one rung higher' },
        { source: 'inventory.fuse_cord', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the relic\'s trigger chip with the pairs its rung took' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 300,
        present: ['fuseCord', 'fuseCordTier', 'fuseCordFirstMatch', 'KINDLING_POOL_FROM', 'relicPop'],
        note: 'Rules 119 (2026-12-09): the Fuse Cord, a new pool relic of the kindling family, built and held back. The floor’s first match pops one rung higher (a realm reaction it sets off takes one pair more), and the informed players open a floor on the known pair with the most face-down cards of its element beside it. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001) it gained nothing: -0.54 / +0.19 floors for the informed-average player and -0.38 / +0.07 for the informed-careful one, every interval across zero. It fails R9 too: a first match whose pop the higher rung widens is rare (pops need both halves of a pair inside the element’s region), so only 8-10% of holders ever saw it act, a median 5-9 floors after the stop. It stays off the shelf.'
    },
    census: {
        exemption: {
            generation: 300,
            reason: 'The Fuse Cord is held back: no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and hold the first match that pops a rung higher, the later match that does not, and the rules-119 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-kindling.test.ts readies it and walks its rules through the real turn seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Fuse Cord pop answers the floor’s first match, once'] }
});
