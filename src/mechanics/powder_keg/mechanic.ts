import { defineMechanic } from '../define';

/**
 * Powder Keg (rules 119, `relic-pool-kindling.ts`): at Fever a pop may take two more pairs, and a miss at Fever costs one
 * more from the bank.
 *
 * Written by `yarn new:mechanic inventory.powder_keg`. The rules stay in src/shared; this file is the relic's graph node
 * and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.powder_keg',
    node: {
        label: 'Powder Keg',
        kind: 'inventory',
        role: 'at_fever_a_pop_takes_up_to_two_more_pairs_and_a_miss_at_fever_costs_one_more',
        evidence: ['src/shared/relic-pool-kindling.ts', 'src/shared/chunk-break-rules.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/miss-bank.ts'],
        reads: ['relics', 'runRulesVersion', 'currentStreak', 'zoneReplaying'],
        writes: ['relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['pairs-leave-together'],
        tests: ['src/shared/relic-pool-kindling.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.powder_keg', kind: 'grants', label: 'the Powder Keg is bought at the stop from rules 119, once ready, on a streak' },
        { source: 'inventory.powder_keg', target: 'board.chain_chunk_fever', kind: 'modifies', label: 'a Fever pop takes up to two more pairs' },
        { source: 'inventory.powder_keg', target: 'economy.miss_bank', kind: 'modifies', label: 'a miss at Fever costs one more' },
        { source: 'inventory.powder_keg', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the relic\'s trigger chip: the pairs its pop took, or the miss it cost' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 300,
        present: ['powderKeg', 'POWDER_KEG_PAIRS', 'POWDER_KEG_MISS_COST', 'KINDLING_POOL_FROM', 'relicPop'],
        note: 'Rules 119 (2026-12-09): the Powder Keg, a new pool relic of the kindling family and a gamble, built and held back. At Fever a pop may take two more pairs, and a miss at Fever costs one more. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001) it gained nothing: -0.42 / -0.23 floors for the informed-average player and +0.07 / -0.53 for the informed-careful one, flagged useless on both bases, with most runs unchanged. Fever is reached late and rarely in the opening floors, so only 3-8% of holders saw it pay, a median 4-5.5 floors after the stop (R9: 2). As a gamble it loses: over 60 gifted runs per informed player (base 31337) the dearer Fever miss cost 114 and 102 lives while the wider pop took 1 and 6 pairs, since a Fever pop seldom has a third same-element pair left inside the region to take. It stays off the shelf.'
    },
    census: {
        exemption: {
            generation: 300,
            reason: 'The Powder Keg is held back: no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and hold the Fever pop past the cap, the dearer Fever miss and the rules-119 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-kindling.test.ts readies it and walks its rules through the real turn seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Powder Keg acts only at Fever, by its own numbers'] }
});
