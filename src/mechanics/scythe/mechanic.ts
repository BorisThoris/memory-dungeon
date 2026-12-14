import { defineMechanic } from '../define';

/**
 * Scythe (rules 126, `relic-pool-harvest.ts`): Every second match the player makes on a floor takes the nearest pair neither of whose cards has been turned since the study off the board (no turn, no score, never the floor’s last pair), three times a floor.
 *
 * Written by `yarn new:mechanic inventory.scythe`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall answer and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.scythe',
    node: {
        label: 'Scythe',
        kind: 'inventory',
        role: 'every_second_match_on_a_floor_takes_the_nearest_pair_not_turned_since_the_study_off_the_board',
        evidence: ['src/shared/relic-pool-harvest.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/board-power-actions.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying', 'holding', 'boardFold'],
        writes: ['tileStates', 'relicPoolFloorState', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-the-floors-last-pair', 'pairs-leave-together', 'nothing-through-the-fold-wall'],
        tests: ['src/shared/relic-pool-harvest.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.scythe', kind: 'grants', label: 'the Scythe is bought at the stop from rules 126' },
        { source: 'core.board_turn_resolution', target: 'inventory.scythe', kind: 'triggers', label: 'every second match the player makes on a floor' },
        { source: 'inventory.scythe', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the reaped pair leaves the board, and the relic’s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 305,
        present: ['scythe', 'scytheCount', 'scytheOnBeat', 'reapTarget', 'HARVEST_POOL_FROM', 'SCYTHE_EVERY', 'SCYTHE_PER_FLOOR'],
        note: 'Rules 126 (relic-pool-harvest.ts): Every second match the player makes on a floor takes the nearest pair neither of whose cards has been turned since the study off the board (no turn, no score, never the floor’s last pair), three times a floor. Readied at 126 after 400 paired seeds on two bases: gifted at the first stop it gains +2.17 [1.71, 2.66] floors pooled (Deep Pockets +1.48, Mend Thread +1.64 in the same runs), pays back in a median 1 floor for both informed players, keeps the store gain of the 28-relic shelf for both players and takes 4.7% and 5.9% of first purchases under the category buyer (STORE_TRAITS_REDESIGN, Rules 126).'
    },
    census: {
        exemption: {
            generation: 305,
            reason: 'The Scythe acts only once bought at the stop, and the census players never shop. Its hall room walks the beat that reaps and the two that do not, at its seed and the reseeds; the unit tests walk its beat, the reap of the nearest pair not turned since the study, the floor limit and the rules-126 gate through the real turn seam, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['scythe'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Scythe reap answers a match on its beat and takes one face-down pair not turned since the study'] }
});
