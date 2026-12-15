import { defineMechanic } from '../define';

/**
 * Anvil (rules 127, `relic-pool-forge.ts`): Every second link of an unbroken chain (a chain carried over the stairs counts) strikes the pair lying farthest apart of those neither of whose cards has been turned since the study: it leaves the board (no turn, no score, never the floor’s last pair), three times a floor.
 *
 * Written by `yarn new:mechanic inventory.anvil`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall answer and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.anvil',
    node: {
        label: 'Anvil',
        kind: 'inventory',
        role: 'every_second_link_of_an_unbroken_chain_strikes_the_widest_pair_not_turned_since_the_study_off_the_board',
        evidence: ['src/shared/relic-pool-forge.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/board-power-actions.ts', 'src/shared/chain-tier-rules.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'currentStreak', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying', 'holding', 'boardFold'],
        writes: ['tileStates', 'relicPoolFloorState', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-the-floors-last-pair', 'pairs-leave-together', 'nothing-through-the-fold-wall'],
        tests: ['src/shared/relic-pool-forge.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.anvil', kind: 'grants', label: 'the Anvil is bought at the stop from rules 127' },
        { source: 'core.board_turn_resolution', target: 'inventory.anvil', kind: 'triggers', label: 'a match on every second link of an unbroken chain' },
        { source: 'inventory.anvil', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the struck pair leaves the board, and the relic’s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 306,
        present: ['anvil', 'anvilOnBeat', 'reapTarget', 'FORGE_POOL_FROM', 'ANVIL_EVERY', 'ANVIL_PER_FLOOR'],
        note: 'Rules 127 (relic-pool-forge.ts): Every second link of an unbroken chain (a chain carried over the stairs counts) strikes the pair lying farthest apart of those neither of whose cards has been turned since the study: it leaves the board (no turn, no score, never the floor’s last pair), three times a floor. Held back: gifted at the first stop with the store off (400 paired seeds on bases 31337 and 1000003) it gains +1.57 [1.13, 2.01] floors pooled (average +1.28, careful +1.86) and pays back in 1 floor, but a lives relic must gain at least Deep Pockets\' +1.41 and Mend Thread\'s +1.59 from the same runs, so it stays off the shelf (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 127).'
    },
    census: {
        exemption: {
            generation: 306,
            reason: 'The Anvil acts only once bought at the stop, and the census players never shop. The unit tests walk its beat, the strike on the widest pair not turned since the study, the floor limit and the rules-127 gate through the real turn seam, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-forge.test.ts readies it and walks its beat and its strike through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['an Anvil strike answers a match on every second link of the chain and takes one face-down pair not turned since the study'] }
});
