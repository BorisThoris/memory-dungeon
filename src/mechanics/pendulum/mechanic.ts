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
        { source: 'progression.store_stop', target: 'inventory.pendulum', kind: 'grants', label: 'the Pendulum is bought at the stop from rules 123' },
        { source: 'core.gameplay_commands', target: 'inventory.pendulum', kind: 'triggers', label: 'every third card turned on a floor' },
        { source: 'inventory.pendulum', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the turned card\'s partner lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 302,
        present: ['pendulum', 'pendulumOpen', 'pendulumOnBeat', 'pendulumCount', 'LOOM_POOL_FROM', 'PENDULUM_EVERY', 'PENDULUM_PER_FLOOR'],
        note: 'Rules 123 (built and first measured as 121; relic-pool-loom.ts): on the shelf. Every third card turned on a floor lights its partner until the next flip, four times a floor. Gifted it gains +5.28 [4.68, 5.87] floors pooled (rules 121) and pays back in 1 floor, and the store keeps its gain with it on the shelf; the category buyer takes it in about 1% of first purchases, under the 1/(2N) bar, so it is judged under the value buyer (PICK_SHARE_JUDGED_BY_VALUE, the 2026-12-10 buyer diagnostic; STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 123).'
    },
    census: {
        exemption: {
            generation: 302,
            reason: 'The Pendulum acts only once bought at the stop, and the census players never shop. Its hall room walks the beat that lights a partner, the beat on a miss, the beat on a turn’s first card and the fifth beat that shows nothing, at its seed and the reseeds; the unit tests hold the floor limit and the rules-123 gate, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['pendulum'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Pendulum light answers a card turned on its beat and shows that card’s partner'] }
});
