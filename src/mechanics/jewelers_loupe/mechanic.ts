import { defineMechanic } from '../define';

/**
 * Jeweler's Loupe (rules 120, `relic-pool-workshop.ts`): the first two peeks of each floor also show the peeked card's
 * partner until the next flip.
 *
 * Written by `yarn new:mechanic inventory.jewelers_loupe`. The rules stay in src/shared; this file is the relic's graph
 * node and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.jewelers_loupe',
    node: {
        label: 'Jeweler\'s Loupe',
        kind: 'inventory',
        role: 'the_first_two_peeks_of_each_floor_also_show_the_peeked_cards_partner_until_the_next_flip',
        evidence: ['src/shared/relic-pool-workshop.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-power-actions.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'relicUsesThisFloor'],
        writes: ['lanternLitTileIds', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only'],
        tests: ['src/shared/relic-pool-workshop.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.jewelers_loupe', kind: 'grants', label: 'the Jeweler\'s Loupe is bought at the stop from rules 120' },
        { source: 'power.peek', target: 'inventory.jewelers_loupe', kind: 'triggers', label: 'a peek at a card' },
        { source: 'inventory.jewelers_loupe', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the peeked card\'s partner lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 301,
        present: ['jewelersLoupe', 'jewelersLoupeOpen', 'pairedHidden', 'onPoolPeek', 'WORKSHOP_POOL_FROM', 'JEWELERS_LOUPE_PER_FLOOR'],
        note: 'Rules 120 (relic-pool-workshop.ts): the first two peeks of a floor also light the peeked card\'s partner until the next flip, through the new onPeek hook (applyPeek calls onPoolPeek). Gifted at the first stop with the store off (200 paired seeds, bases 31337 / 777001): +2.38 [1.43, 3.38] / +2.80 [1.76, 3.83] floors pooled, the average player +0.60 [-0.07, 1.29] / +1.45 [0.85, 2.03], the careful +4.16 / +4.15; median payback 2 floors. Readied it keeps the store\'s gain and takes 3-7% of first purchases, so it is on the shelf (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 120).'
    },
    census: {
        exemption: {
            generation: 301,
            reason: 'The Jeweler’s Loupe acts only once bought at the stop, and the census players never shop. Its hall room walks the two peeks that show a partner and the third that does not at two seeds; the unit tests hold the floor limit and the rules-120 gate, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['jewelers-loupe'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Jeweler’s Loupe light answers a peek and shows the peeked card’s own partners'] }
});
