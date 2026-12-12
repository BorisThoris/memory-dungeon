import { defineMechanic } from '../define';

/**
 * Surveyor's Chain (rules 125, redesigned from the held-back rules-123 Chain; `relic-pool-loom.ts`): a match lights the nearest
 * face-down card in its cards' rows and columns that no one has turned since the study, until the next flip. Held back.
 *
 * Written by `yarn new:mechanic inventory.surveyors_chain`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.surveyors_chain',
    node: {
        label: 'Surveyor\'s Chain',
        kind: 'inventory',
        role: 'a_match_lights_the_nearest_face_down_card_in_its_rows_and_columns_not_turned_since_the_study',
        evidence: ['src/shared/relic-pool-loom.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts', 'src/shared/flip-tile-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'columns', 'zoneReplaying', 'relicPoolFloorState'],
        writes: ['lanternLitTileIds', 'relicTriggers', 'relicPoolFloorState'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only'],
        tests: ['src/shared/relic-pool-loom.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.surveyors_chain', kind: 'grants', label: 'the Surveyor\'s Chain is bought at the stop from rules 125, once ready' },
        { source: 'core.board_turn_resolution', target: 'inventory.surveyors_chain', kind: 'triggers', label: 'every match' },
        { source: 'core.gameplay_commands', target: 'inventory.surveyors_chain', kind: 'triggers', label: 'every card turned after the study, counted as turned' },
        { source: 'inventory.surveyors_chain', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the nearest unturned card in the match\'s lines lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 304,
        present: ['surveyorsChain', 'surveyorsChainLights', 'surveyorsChainTurned', 'LOOM_RETIED_FROM', 'SURVEYORS_CHAIN_CARDS'],
        note: 'Rules 125 (relic-pool-loom.ts): redesigned and still held back. Every match lights the nearest face-down card in its rows and columns not turned since the study. Gifted it gains +1.89 [1.42, 2.35] floors (400 seeds on two bases, both players; +0.92 average, +2.86 careful) and pays back in 1 floor, and the store keeps its gain with it on the shelf under both buyers; but the careful player takes it in 0.63% of first purchases under the category buyer and 0.80% under the value buyer (bar 1.72%), so the pick-share exemption does not hold (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 125). The rules-123 Chain (cards between a lined match) gained +0.26 [-0.16, 0.69].'
    },
    census: {
        exemption: {
            generation: 304,
            reason: 'Held back after measuring (rules 125): no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and walk its order, the turned cards it passes over and the rules-125 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-loom.test.ts readies it and walks its lights through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Surveyor’s Chain light lies in a matched card’s row or column, on a card not turned since the study'] }
});
