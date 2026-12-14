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
        note: 'Rules 126 (relic-pool-harvest.ts): Every second match the player makes on a floor takes the nearest pair neither of whose cards has been turned since the study off the board (no turn, no score, never the floor’s last pair), three times a floor. TODO(measure).'
    },
    census: {
        exemption: {
            generation: 305,
            reason: 'The Scythe acts only once bought at the stop, and the census players never shop. The unit tests walk its beat, the reap of the nearest pair not turned since the study, the floor limit and the rules-126 gate through the real turn seam, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-harvest.test.ts readies it and walks its beat and its reap through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Scythe reap answers a match on its beat and takes one face-down pair not turned since the study'] }
});
