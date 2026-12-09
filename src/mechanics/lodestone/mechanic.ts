import { defineMechanic } from '../define';

/**
 * Lodestone (rules 118, `relic-pool-wayfinding.ts`): once a floor, after a miss, the first card of the next turn lights
 * its partner wherever it lies, until the next flip.
 *
 * Written by `yarn new:mechanic inventory.lodestone`. The rules stay in src/shared; this file is the relic's graph node
 * and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.lodestone',
    node: {
        label: 'Lodestone',
        kind: 'inventory',
        role: 'once_a_floor_a_miss_arms_it_and_the_next_turns_first_card_lights_its_partner_wherever_it_lies',
        evidence: ['src/shared/relic-pool-wayfinding.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/flip-tile-transition.ts', 'src/shared/miss-bank.ts'],
        reads: ['relics', 'runRulesVersion', 'flippedTileIds', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying'],
        writes: ['relicPoolFloorState', 'relicUsesThisFloor', 'lanternLitTileIds', 'relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only', 'once-a-floor-limits'],
        tests: ['src/shared/relic-pool-wayfinding.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.lodestone', kind: 'grants', label: 'the Lodestone is bought at the stop from rules 118' },
        { source: 'economy.miss_bank', target: 'inventory.lodestone', kind: 'triggers', label: 'the floor\'s first miss arms it' },
        { source: 'inventory.lodestone', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the partner of the next turn\'s first card lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 297,
        present: ['lodestone', 'lodestoneArmed', 'LODESTONE_PER_FLOOR', 'WAYFINDING_118_FROM'],
        note: 'Rules 118 (2026-12-09): the Lodestone, a new pool relic for the competitor gap. Once a floor, a miss arms it, and the first card of the next turn lights its partner wherever it lies, until the next flip; the miss costs what it costs. Long Look lights the partners of the two cards just missed; the Lodestone lets the player pick the card to ask about. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001, the informed players opening on a card they do not know while it is armed) it gained +1.32 / +1.53 floors for the informed-average player, both intervals above zero, and +1.08 / +0.74 for the informed-careful one, whose intervals reach zero (a careful player misses rarely and knows most partners), paying back in a median 2 floors. Readied beside the Compass Needle (`yarn soak --ablate-store --ready=lodestone`, bases 31337 and 1000003) the store kept its gain (+5.54 / +5.83 floors for the average player against the shelf’s +6.01 / +5.15) and it took 6-7% of first purchases (bar 2.17% to 25%). Rules 117 and older never shelve or fire it: a replay hash of 8 players x 12 seeds x 24 floors at rules 116 and 117 is identical before and after the change.'
    },
    census: {
        exemption: {
            generation: 297,
            reason: 'The Lodestone acts only once bought at the stop, and the census players never shop. Its hall room walks the miss that arms it, the partner lit off every line, and the second miss that does not arm it again at two seeds; the unit tests hold the floor limit and the rules-118 gate, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['lodestone'] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
