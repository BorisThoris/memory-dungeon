import { defineMechanic } from '../define';

/**
 * Kinship Knot (rules 123, built as 121; `relic-pool-loom.ts`): once a floor, on a floor with no match rule, two cards of one element match;
 * their old partners become a pair and light until the next flip.
 *
 * Written by `yarn new:mechanic inventory.kinship_knot`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.kinship_knot',
    node: {
        label: 'Kinship Knot',
        kind: 'inventory',
        role: 'once_a_floor_on_a_plain_floor_two_cards_of_one_element_match_and_their_old_partners_become_a_pair',
        evidence: ['src/shared/relic-pool-loom.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/match-rule-rules.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'matchRule', 'relicUsesThisFloor', 'zoneReplaying'],
        writes: ['tiles', 'lanternLitTileIds', 'relicTriggers', 'relicUsesThisFloor', 'relicPoolFloorState'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only'],
        tests: ['src/shared/relic-pool-loom.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.kinship_knot', kind: 'grants', label: 'the Kinship Knot is bought at the stop from rules 123, once ready' },
        { source: 'core.board_turn_resolution', target: 'inventory.kinship_knot', kind: 'triggers', label: 'a turn of two cards of one element on a floor with no match rule' },
        { source: 'inventory.kinship_knot', target: 'board.match_rule', kind: 'modifies', label: 'pairs two cards of one element as an Element pairs floor does, once a floor' },
        { source: 'inventory.kinship_knot', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the two old partners lit as a pair, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 302,
        present: ['kinshipKnot', 'kinshipKnotOpen', 'kinshipKnotPairs', 'armKinshipKnot', 'poolKinPairs', 'LOOM_POOL_FROM', 'KINSHIP_KNOT_PER_FLOOR'],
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
    soak: { invariants: ['a Kinship Knot match is two cards of one element and leaves the pairs it ties two cards each'] }
});
