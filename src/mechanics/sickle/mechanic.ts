import { defineMechanic } from '../define';

/**
 * Sickle (rules 126, `relic-pool-harvest.ts`): A match whose two cards share a row or a column takes the nearest pair neither of whose cards has been turned since the study off the board (no turn, no score, never the floor’s last pair), three times a floor.
 *
 * Written by `yarn new:mechanic inventory.sickle`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall answer and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.sickle',
    node: {
        label: 'Sickle',
        kind: 'inventory',
        role: 'a_match_in_one_row_or_column_takes_the_nearest_pair_not_turned_since_the_study_off_the_board',
        evidence: ['src/shared/relic-pool-harvest.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/board-power-actions.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying', 'holding', 'boardFold'],
        writes: ['tileStates', 'relicPoolFloorState', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-the-floors-last-pair', 'pairs-leave-together', 'nothing-through-the-fold-wall'],
        tests: ['src/shared/relic-pool-harvest.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.sickle', kind: 'grants', label: 'the Sickle is bought at the stop from rules 126' },
        { source: 'core.board_turn_resolution', target: 'inventory.sickle', kind: 'triggers', label: 'a match whose two cards share a row or a column' },
        { source: 'inventory.sickle', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the reaped pair leaves the board, and the relic’s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 305,
        present: ['sickle', 'cellsInLine', 'reapTarget', 'HARVEST_POOL_FROM', 'SICKLE_PER_FLOOR'],
        note: 'Rules 126 (relic-pool-harvest.ts): A match whose two cards share a row or a column takes the nearest pair neither of whose cards has been turned since the study off the board (no turn, no score, never the floor’s last pair), three times a floor. Held back: gifted at the first stop with the store off (400 paired seeds on bases 31337 and 1000003) it gains +1.16 [0.73, 1.62] floors pooled (average +0.78, careful +1.54) and pays back in 1 floor, but a lives relic must gain at least Deep Pockets\' +1.48 and Mend Thread\'s +1.64 from the same runs, so it stays off the shelf (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 126).'
    },
    census: {
        exemption: {
            generation: 305,
            reason: 'The Sickle acts only once bought at the stop, and the census players never shop. The unit tests walk its beat, the reap of the nearest pair not turned since the study, the floor limit and the rules-126 gate through the real turn seam, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-harvest.test.ts readies it and walks its beat and its reap through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Sickle reap answers a match in line and takes one face-down pair not turned since the study'] }
});
