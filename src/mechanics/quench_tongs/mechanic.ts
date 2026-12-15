import { defineMechanic } from '../define';

/**
 * Quench Tongs (rules 127, `relic-pool-forge.ts`): A match that lifts the chain onto a higher rung strikes two pairs at Clean and three at Sharp or Fever, each the pair lying farthest apart of those neither of whose cards has been turned since the study: they leave the board (no turn, no score, never the floor’s last pair), three pairs a floor.
 *
 * Written by `yarn new:mechanic inventory.quench_tongs`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall answer and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.quench_tongs',
    node: {
        label: 'Quench Tongs',
        kind: 'inventory',
        role: 'a_match_that_lifts_the_chain_a_rung_strikes_the_widest_pairs_not_turned_since_the_study_off_the_board',
        evidence: ['src/shared/relic-pool-forge.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/board-power-actions.ts', 'src/shared/chain-tier-rules.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'currentStreak', 'chunkPairsThisChain', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying', 'holding', 'boardFold'],
        writes: ['tileStates', 'relicPoolFloorState', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-the-floors-last-pair', 'pairs-leave-together', 'nothing-through-the-fold-wall'],
        tests: ['src/shared/relic-pool-forge.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.quench_tongs', kind: 'grants', label: 'the Quench Tongs are bought at the stop from rules 127' },
        { source: 'core.board_turn_resolution', target: 'inventory.quench_tongs', kind: 'triggers', label: 'a match that lifts the chain onto a higher rung' },
        { source: 'inventory.quench_tongs', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the struck pair leaves the board, and the relic’s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 306,
        present: ['quench_tongs', 'quenchTongsPairs', 'chainRungIndex', 'reapTarget', 'FORGE_POOL_FROM', 'QUENCH_TONGS_EXTRA', 'QUENCH_TONGS_PER_FLOOR'],
        note: 'Rules 127 (relic-pool-forge.ts): A match that lifts the chain onto a higher rung strikes two pairs at Clean and three at Sharp or Fever, each the pair lying farthest apart of those neither of whose cards has been turned since the study: they leave the board (no turn, no score, never the floor’s last pair), three pairs a floor. Held back after its one retune (one pair per rung was +0.76 on the 100-seed probe): gifted at the first stop with the store off (400 paired seeds on bases 31337 and 1000003) it gains +1.54 [1.08, 2.02] floors pooled (average +1.16, careful +1.93) and pays back in a median 2 floors, but a lives relic must gain at least Deep Pockets\' +1.41 and Mend Thread\'s +1.59 from the same runs, so it stays off the shelf (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 127).'
    },
    census: {
        exemption: {
            generation: 306,
            reason: 'The Quench Tongs act only once bought at the stop, and the census players never shop. The unit tests walk its beat, the strike on the widest pair not turned since the study, the floor limit and the rules-127 gate through the real turn seam, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-forge.test.ts readies it and walks its beat and its strike through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Quench Tongs strike answers a match that lifts the chain a rung, at most one pair more than the rung’s place, each a face-down pair not turned since the study'] }
});
