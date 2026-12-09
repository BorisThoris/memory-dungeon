import { defineMechanic } from '../define';

/**
 * Gravedigger's Spade (rules 120, `relic-pool-workshop.ts`): two matches in a row of one element take the nearest
 * face-down pair of that element off the board, up to twice a floor.
 *
 * Written by `yarn new:mechanic inventory.gravediggers_spade`. The rules stay in src/shared; this file is the relic's
 * graph node and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.gravediggers_spade',
    node: {
        label: 'Gravedigger\'s Spade',
        kind: 'inventory',
        role: 'two_matches_in_a_row_of_one_element_take_the_nearest_face_down_pair_of_that_element_off_the_board',
        evidence: ['src/shared/relic-pool-workshop.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/board-power-actions.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying', 'holding', 'boardFold'],
        writes: ['tileStates', 'relicPoolFloorState', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-the-floors-last-pair', 'pairs-leave-together', 'nothing-through-the-fold-wall'],
        tests: ['src/shared/relic-pool-workshop.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.gravediggers_spade', kind: 'grants', label: 'the Gravedigger\'s Spade is bought at the stop from rules 120' },
        { source: 'core.board_turn_resolution', target: 'inventory.gravediggers_spade', kind: 'triggers', label: 'a second match in a row of one element' },
        { source: 'inventory.gravediggers_spade', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the dug pair leaves the board, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 301,
        present: ['gravediggersSpade', 'spadeTarget', 'spadeRowSuit', 'takePairOffBoard', 'WORKSHOP_POOL_FROM', 'GRAVEDIGGERS_SPADE_PER_FLOOR'],
        note: 'Rules 120 (relic-pool-workshop.ts): two matches in a row of one element take the nearest pair of that element whose cards both lay face down as the turn began off the board (takePairOffBoard, no power counted), twice a floor; never the floor\'s last pair, never through the Fold\'s wall, never while a Hold is up or a Zone replays. Gifted at the first stop with the store off (200 paired seeds, bases 31337 / 777001): +1.09 [0.21, 1.98] / +1.10 [0.14, 2.02] floors pooled, the average player +0.54 / +0.63, the careful +1.64 / +1.57; median payback 1 floor. Readied it keeps the store\'s gain and takes 8-11% of first purchases, so it is on the shelf (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 120).'
    },
    census: {
        exemption: {
            generation: 301,
            reason: 'The Gravedigger’s Spade acts only once bought at the stop, and the census players never shop. Its hall room walks the row, the dig and the row begun again at two seeds; the unit tests hold the nearest pair, the Fold’s wall, the floor limit and the rules-120 gate, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['gravediggers-spade'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Gravedigger’s Spade dig follows a match of the same element and takes one face-down pair of it'] }
});
