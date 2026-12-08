import { defineMechanic } from '../define';

/**
 * Compass Needle (rules 117, `relic-pool-wayfinding.ts`): when a turn's first card shares a row or a column with its
 * partner, the partner lights until the next flip.
 *
 * Written by `yarn new:mechanic inventory.compass_needle`. The rules stay in src/shared; this file is the relic's graph
 * node and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.compass_needle',
    node: {
        label: 'Compass Needle',
        kind: 'inventory',
        role: 'a_turns_first_card_lights_its_partner_when_the_two_share_a_row_or_a_column',
        evidence: ['src/shared/relic-pool-wayfinding.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/flip-tile-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'flippedTileIds'],
        writes: ['lanternLitTileIds', 'relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only', 'a-turns-first-card-only'],
        tests: ['src/shared/relic-pool-wayfinding.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.compass_needle', kind: 'grants', label: 'the Compass Needle is bought at the stop from rules 117' },
        { source: 'core.board_turn_resolution', target: 'inventory.compass_needle', kind: 'triggers', label: 'a turn\'s first card is turned' },
        { source: 'inventory.compass_needle', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the partner lit on the first card\'s row or column, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 296,
        present: ['compassNeedle', 'compassPartners', 'shareRowOrColumn', 'WAYFINDING_POOL_FROM', 'RELIC_POOL_FROM_BY_ID', 'WAYFINDING_POOL_READY'],
        note: 'Rules 117 (2026-12-08): the Compass Needle, a new pool relic for the competitor gap (a pool of 21 shelvable relics against Replicat’s 80 or more). When the first card of a turn shares a row or a column with its partner, the partner lights until the next flip, with no floor limit. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001) it gained +1.55 / +0.95 floors for the informed-average player and +3.57 / +5.97 for the informed-careful one, paying back in a median 1 floor. Readied (`yarn soak --ablate-store --ready=compass_needle`, bases 31337 and 1000003) the store kept its gain and the Needle took 7-9% of first purchases (bar 2.27% to 25%). Limited to two a floor it gained only +0.67 / +0.23 on base 31337. Rules 116 and older never shelve or fire it (a pinned replay hash).'
    },
    census: {
        exemption: {
            generation: 296,
            reason: 'The Compass Needle acts only once bought at the stop, and the census players never shop. Its hall rooms walk the light, the dark partner and the second card at two seeds, the unit tests hold the row and column rule and the rules-117 gate, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['compass-needle', 'compass-needle-every-turn'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Compass Needle light is a card with a partner on its row or column'] }
});
