import { defineMechanic } from '../define';

/**
 * Mason's Square (rules 118, `relic-pool-wayfinding.ts`): a match lights the two face-down cards at the other corners of
 * the rectangle its two cards make, until the next flip.
 *
 * Written by `yarn new:mechanic inventory.masons_square`. The rules stay in src/shared; this file is the relic's graph
 * node and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.masons_square',
    node: {
        label: 'Mason\'s Square',
        kind: 'inventory',
        role: 'a_match_lights_the_face_down_cards_at_the_other_two_corners_of_the_rectangle_its_cards_make',
        evidence: ['src/shared/relic-pool-wayfinding.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'zoneReplaying'],
        writes: ['lanternLitTileIds', 'relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only'],
        tests: ['src/shared/relic-pool-wayfinding.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.masons_square', kind: 'grants', label: 'Mason\'s Square is bought at the stop from rules 118' },
        { source: 'core.board_turn_resolution', target: 'inventory.masons_square', kind: 'triggers', label: 'a pair is matched on two rows and two columns' },
        { source: 'inventory.masons_square', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the two corner cards lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 297,
        present: ['masonsSquare', 'squareCorners', 'WAYFINDING_118_FROM', 'RELIC_POOL_FROM_BY_ID', 'WAYFINDING_POOL_READY'],
        note: 'Rules 118 (2026-12-09): Mason’s Square, a new pool relic for the competitor gap (a shelf of 22 against Replicat’s 80 or more). A match lights the two face-down cards at the other corners of the rectangle its two cards make, until the next flip; a pair on one row or column lights nothing, and there is no floor limit. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001) it gained +2.15 / +2.32 floors for the informed-average player and +4.13 / +3.15 for the informed-careful one, paying back in a median 1 floor. Readied beside the Compass Needle (`yarn soak --ablate-store --ready=masons_square`, bases 31337 and 1000003) the store kept its gain (+5.59 / +6.29 floors for the average player against the shelf’s +6.01 / +5.15) and it took 6-7% of first purchases (bar 2.17% to 25%). Rules 117 and older never shelve or fire it: a replay hash of 8 players x 12 seeds x 24 floors at rules 116 and 117 is identical before and after the change.'
    },
    census: {
        exemption: {
            generation: 297,
            reason: 'Mason\'s Square acts only once bought at the stop, and the census players never shop. Its hall room walks the corners lit, the corners already empty and the pair on one line at two seeds, the unit tests hold the rectangle and the rules-118 gate, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['masons-square'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Mason’s Square light follows a match and lights two face-down cards at most'] }
});
