import { defineMechanic } from '../define';

/**
 * Pendulum (rules 123, built as 121; `relic-pool-loom.ts`): every third card turned on a floor lights its partner until the next
 * flip, up to four times a floor.
 *
 * Written by `yarn new:mechanic inventory.pendulum`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.pendulum',
    node: {
        label: 'Pendulum',
        kind: 'inventory',
        role: 'every_third_card_turned_on_a_floor_lights_its_partner_until_the_next_flip',
        evidence: ['src/shared/relic-pool-loom.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/flip-tile-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'relicUsesThisFloor', 'relicPoolFloorState', 'zoneReplaying'],
        writes: ['lanternLitTileIds', 'relicTriggers', 'relicUsesThisFloor', 'relicPoolFloorState'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only'],
        tests: ['src/shared/relic-pool-loom.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.pendulum', kind: 'grants', label: 'the Pendulum is bought at the stop from rules 123, once ready' },
        { source: 'core.gameplay_commands', target: 'inventory.pendulum', kind: 'triggers', label: 'every third card turned on a floor' },
        { source: 'inventory.pendulum', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the turned card\'s partner lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 302,
        present: ['pendulum', 'pendulumOpen', 'pendulumOnBeat', 'pendulumCount', 'LOOM_POOL_FROM', 'PENDULUM_EVERY', 'PENDULUM_PER_FLOOR'],
        note: 'Rules 123 (built and measured as 121; relic-pool-loom.ts): held back. Gifted it gains +5.28 [4.68, 5.87] floors pooled and pays back in 1 floor, and readied it keeps the store’s gain, but the soak’s buyer takes it in 0.9-1.0% of first purchases, under the 1.79% bar (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 123 (built as 121)).'
    },
    census: {
        exemption: {
            generation: 302,
            reason: 'Held back after measuring (rules 123, built as 121): no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and walk its rule, its floor limit and the rules-123 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-loom.test.ts readies it and walks its rules through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Pendulum light answers a card turned on its beat and shows that card’s partner'] }
});
