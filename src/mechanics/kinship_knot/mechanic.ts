import { defineMechanic } from '../define';

/**
 * Kinship Knot (rules 125, redesigned from the held-back rules-123 Knot; `relic-pool-loom.ts`): once a floor, two matches in a row of
 * one element tie a knot: a spent miss goes back in the bank, or on a full bank the floor's next miss costs nothing. Held back.
 *
 * Written by `yarn new:mechanic inventory.kinship_knot`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.kinship_knot',
    node: {
        label: 'Kinship Knot',
        kind: 'inventory',
        role: 'once_a_floor_two_matches_in_a_row_of_one_element_put_a_spent_miss_back_or_on_a_full_bank_forgive_the_next_miss',
        evidence: ['src/shared/relic-pool-loom.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/miss-bank.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'relicUsesThisFloor', 'relicPoolFloorState', 'zoneReplaying', 'missBank'],
        writes: ['missBank', 'relicTriggers', 'relicUsesThisFloor', 'relicPoolFloorState'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-past-the-bank-cap'],
        tests: ['src/shared/relic-pool-loom.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.kinship_knot', kind: 'grants', label: 'the Kinship Knot is bought at the stop from rules 125, once ready' },
        { source: 'core.board_turn_resolution', target: 'inventory.kinship_knot', kind: 'triggers', label: 'a second match in a row of one element' },
        { source: 'inventory.kinship_knot', target: 'economy.miss_bank', kind: 'modifies', label: 'a spent miss back in the bank once a floor, or on a full bank the floor\'s next miss forgiven' },
        { source: 'inventory.kinship_knot', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the bank\'s count and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 304,
        present: ['kinshipKnot', 'kinshipKnotOpen', 'kinshipKnotLife', 'kinshipKnotHeld', 'kinshipKnotRowSuit', 'LOOM_RETIED_FROM', 'KINSHIP_KNOT_PER_FLOOR'],
        gone: ['kinshipKnotPairs', 'armKinshipKnot', 'poolKinPairs'],
        note: 'Rules 125 (relic-pool-loom.ts): redesigned and still held back. Two matches in a row of one element put a spent miss back, or on a full bank forgive the floor\u2019s next miss, once a floor. Gifted it gains +1.06 [0.64, 1.49] floors (400 seeds on two bases, both players), under Deep Pockets (+1.29) and Mend Thread (+1.40), and the careful player waits a median 4 floors for the first miss it saves: R9 fails after two retunes (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 125). The rules-123 Knot (a kin pair re-keyed on a plain floor) gained +2.77 but paid back in 5.'
    },
    census: {
        exemption: {
            generation: 304,
            reason: 'Held back after measuring (rules 125): no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and walk the tie, the row broken, the full bank\u2019s held miss and the rules-125 gate through the real miss bank; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-loom.test.ts readies it and walks its rules through the real turn seam and miss bank.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Kinship Knot life answers a second match in a row of one element, one life inside the cap, or forgives one later miss'] }
});
