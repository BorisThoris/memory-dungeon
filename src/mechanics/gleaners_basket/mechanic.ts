import { defineMechanic } from '../define';

/**
 * Gleaner’s Basket (rules 126, `relic-pool-harvest.ts`): A match of two cards neither of which had been turned since the study takes the nearest other pair not turned since then off the board (no turn, no score, never the floor’s last pair), three times a floor.
 *
 * Written by `yarn new:mechanic inventory.gleaners_basket`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall answer and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.gleaners_basket',
    node: {
        label: 'Gleaner’s Basket',
        kind: 'inventory',
        role: 'a_match_of_two_cards_fresh_since_the_study_takes_the_nearest_pair_not_turned_since_then_off_the_board',
        evidence: ['src/shared/relic-pool-harvest.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/board-power-actions.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying', 'holding', 'boardFold'],
        writes: ['tileStates', 'relicPoolFloorState', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-the-floors-last-pair', 'pairs-leave-together', 'nothing-through-the-fold-wall'],
        tests: ['src/shared/relic-pool-harvest.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.gleaners_basket', kind: 'grants', label: 'the Gleaner’s Basket is bought at the stop from rules 126' },
        { source: 'core.board_turn_resolution', target: 'inventory.gleaners_basket', kind: 'triggers', label: 'a match of two cards neither turned since the study' },
        { source: 'inventory.gleaners_basket', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the reaped pair leaves the board, and the relic’s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 305,
        present: ['gleanersBasket', 'gleanersBasketArmed', 'reapTarget', 'HARVEST_POOL_FROM', 'GLEANERS_BASKET_PER_FLOOR'],
        note: 'Rules 126 (relic-pool-harvest.ts): A match of two cards neither of which had been turned since the study takes the nearest other pair not turned since then off the board (no turn, no score, never the floor’s last pair), three times a floor. Held back: gifted at the first stop with the store off (400 paired seeds on bases 31337 and 1000003) it gains +1.54 [1.11, 1.98] floors pooled (average +1.31, careful +1.78) and pays back in 1 floor, but a lives relic must gain at least Deep Pockets\' +1.48 and Mend Thread\'s +1.64 from the same runs; it falls under Mend Thread\'s, so it stays off the shelf (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 126).'
    },
    census: {
        exemption: {
            generation: 305,
            reason: 'The Gleaner’s Basket acts only once bought at the stop, and the census players never shop. The unit tests walk its beat, the reap of the nearest pair not turned since the study, the floor limit and the rules-126 gate through the real turn seam, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-harvest.test.ts readies it and walks its beat and its reap through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Gleaner’s Basket reap answers a match of two cards fresh since the study and takes one face-down pair not turned since then'] }
});
