import { defineMechanic } from '../define';

/**
 * Plumb Line (rules 118, `relic-pool-wayfinding.ts`): up to two misses a floor cost nothing when the turn's two cards share
 * a row or a column. Built and held back: no shelf offers it and, given, it never acts (`WAYFINDING_POOL_READY`).
 *
 * Written by `yarn new:mechanic inventory.plumb_line`. The rules stay in src/shared; this file is the relic's graph node
 * and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.plumb_line',
    node: {
        label: 'Plumb Line',
        kind: 'inventory',
        role: 'built_and_held_back_a_miss_whose_two_cards_share_a_row_or_a_column_costs_nothing_up_to_two_a_floor',
        evidence: ['src/shared/relic-pool-wayfinding.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/miss-bank.ts'],
        reads: ['relics', 'runRulesVersion', 'flippedTileIds', 'relicUsesThisFloor'],
        writes: ['relicUsesThisFloor', 'relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['once-a-floor-limits'],
        tests: ['src/shared/relic-pool-wayfinding.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.plumb_line', kind: 'grants', label: 'the Plumb Line would be bought at the stop from rules 118, once ready (held back)' },
        { source: 'inventory.plumb_line', target: 'economy.miss_bank', kind: 'modifies', label: 'a miss on two cards of one row or column is forgiven, twice a floor' },
        { source: 'inventory.plumb_line', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the forgiven miss\'s trigger chip on the two cards' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 297,
        present: ['plumbLine', 'PLUMB_LINE_FREE_MISSES', 'plumbLineLined', 'plumbLineOpen', 'WAYFINDING_118_FROM'],
        note: 'Rules 118 (2026-12-09): the Plumb Line, built and held back. Up to two misses a floor cost nothing when the turn’s two cards share a row or a column, asked before the rules-109 relics forgive a miss. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001, the informed players guessing along the first card’s lines while it is open) it gained the most floors of the batch: +2.33 / +2.08 for the informed-average player and +5.57 / +4.16 for the informed-careful one. But it paid back in a median 3 (average) and 4 (careful) floors, and R9 asks for 2: a lined miss comes later than an ordinary one, since an informed player misses mostly on a guess and a guess finds the first card’s lines only some of the time on the small early boards. It stays off the shelf.'
    },
    census: {
        exemption: {
            generation: 297,
            reason: 'The Plumb Line is held back: no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and hold the lined free misses, the miss on no line that is charged, the floor limit, the empty bank it saves and the rules-118 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-wayfinding.test.ts readies it and walks its rules through the real turn seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Plumb Line free miss is two cards on one row or column'] }
});
