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
        generation: 302,
        present: ['kinshipKnot', 'kinshipKnotOpen', 'kinshipKnotLife', 'kinshipKnotHeld', 'kinshipKnotRowSuit', 'LOOM_RETIED_FROM', 'KINSHIP_KNOT_PER_FLOOR'],
        gone: ['kinshipKnotPairs', 'armKinshipKnot', 'poolKinPairs'],
        note: 'Rules 123 (built and measured as 121; relic-pool-loom.ts): held back. Gifted it gains +2.77 [2.32, 3.25] floors pooled, above Deep Pockets (+1.35) and Mend Thread (+1.47), but it pays back in a median 5 floors for both players: R9 fails (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 123 (built as 121)).'
    },
    census: {
        exemption: {
            generation: 302,
            reason: 'Held back after measuring (rules 123, built as 121): no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and walk its rule, its floor limit and the rules-123 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-loom.test.ts readies it and walks its rules through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Kinship Knot life answers a second match in a row of one element, one life inside the cap, or forgives one later miss'] }
});
