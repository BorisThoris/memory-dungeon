import { defineMechanic } from '../define';

/**
 * Flint (rules 127, `relic-pool-forge.ts`): A match whose pop takes no other pair strikes the pair lying farthest apart of those neither of whose cards has been turned since the study: it leaves the board (no turn, no score, never the floor’s last pair), three times a floor.
 *
 * Written by `yarn new:mechanic inventory.flint`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall answer and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.flint',
    node: {
        label: 'Flint',
        kind: 'inventory',
        role: 'a_match_whose_pop_takes_no_pair_strikes_the_widest_pair_not_turned_since_the_study_off_the_board',
        evidence: ['src/shared/relic-pool-forge.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/board-power-actions.ts', 'src/shared/chunk-break-rules.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'chunkPairsThisChain', 'relicPoolFloorState', 'relicUsesThisFloor', 'zoneReplaying', 'holding', 'boardFold'],
        writes: ['tileStates', 'relicPoolFloorState', 'relicTriggers', 'relicUsesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['never-the-floors-last-pair', 'pairs-leave-together', 'nothing-through-the-fold-wall'],
        tests: ['src/shared/relic-pool-forge.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.flint', kind: 'grants', label: 'the Flint is bought at the stop from rules 127' },
        { source: 'core.board_turn_resolution', target: 'inventory.flint', kind: 'triggers', label: 'a match whose pop takes no other pair' },
        { source: 'inventory.flint', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the struck pair leaves the board, and the relic’s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 306,
        present: ['flint', 'flintStrikes', 'reapTarget', 'FORGE_POOL_FROM', 'FLINT_PER_FLOOR'],
        note: 'Rules 127 (relic-pool-forge.ts): A match whose pop takes no other pair strikes the pair lying farthest apart of those neither of whose cards has been turned since the study: it leaves the board (no turn, no score, never the floor’s last pair), three times a floor. Readied at 127 after 400 paired seeds on two bases: gifted at the first stop it gains +2.33 [1.87, 2.78] floors pooled (Deep Pockets +1.41, Mend Thread +1.59 in the same runs), pays back in a median 1 floor for both informed players, keeps the store gain of the 29-relic shelf for both players and takes 4.2% and 4.9% of first purchases under the category buyer (STORE_TRAITS_REDESIGN, Rules 127).'
    },
    census: {
        exemption: {
            generation: 306,
            reason: 'The Flint acts only once bought at the stop, and the census players never shop. Its hall room walks two matches the pop leaves alone, each striking the widest pair not turned since the study, at its seed and the reseeds; the unit tests walk its beat, the strike on the widest pair not turned since the study, the floor limit and the rules-127 gate through the real turn seam, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['flint'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Flint strike answers a match whose pop took no pair and takes one face-down pair not turned since the study'] }
});
