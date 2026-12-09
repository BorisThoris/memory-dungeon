import { defineMechanic } from '../define';

/**
 * Almanac (rules 120, `relic-pool-workshop.ts`): on a floor with a match rule, a turn's first card lights the cards it
 * pairs with until the next flip, three times a floor. Held back.
 *
 * Written by `yarn new:mechanic inventory.almanac`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.almanac',
    node: {
        label: 'Almanac',
        kind: 'inventory',
        role: 'on_a_match_rule_floor_a_turns_first_card_lights_the_cards_it_pairs_with_three_times_a_floor',
        evidence: ['src/shared/relic-pool-workshop.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/flip-tile-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'matchRule', 'relicUsesThisFloor', 'zoneReplaying'],
        writes: ['lanternLitTileIds', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only'],
        tests: ['src/shared/relic-pool-workshop.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.almanac', kind: 'grants', label: 'the Almanac is bought at the stop from rules 120, once ready' },
        { source: 'board.match_rule', target: 'inventory.almanac', kind: 'triggers', label: 'a turn\'s first card on a match-rule floor' },
        { source: 'inventory.almanac', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the cards the first card pairs with lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 301,
        present: ['almanac', 'almanacOpen', 'almanacFloor', 'pairedHidden', 'WORKSHOP_POOL_FROM', 'ALMANAC_PER_FLOOR'],
        note: 'Rules 120 (relic-pool-workshop.ts): on a floor with a match rule a turn\'s first card lights the cards it pairs with until the next flip, three times a floor. Built and held back: gifted at the first stop with the store off (200 paired seeds, bases 31337 / 777001) it gains +0.52 [-0.31, 1.38] / +0.27 [-0.57, 1.14] floors pooled and the average player -0.36 / +0.21, intervals across zero, though it pays back in a median 1-2 floors; a run meets too few rule floors for it to gain floors (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 120).'
    },
    census: {
        exemption: {
            generation: 301,
            reason: 'The Almanac is held back: no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and hold the lights on a rule floor, none on a plain one, the floor limit and the rules-120 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-workshop.test.ts readies it and walks its rules through the real flip seam.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['an Almanac light answers a turn’s first card on a match-rule floor and shows its own partners'] }
});
