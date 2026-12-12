import { defineMechanic } from '../define';

/**
 * Surveyor's Chain (rules 125, redesigned from the held-back rules-123 Chain; `relic-pool-loom.ts`): a match lights the nearest
 * face-down card in its cards' rows and columns that no one has turned since the study, until the next flip.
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
        tests: ['src/shared/relic-pool-loom.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.surveyors_chain', kind: 'grants', label: 'the Surveyor\'s Chain is bought at the stop from rules 125' },
        { source: 'core.board_turn_resolution', target: 'inventory.surveyors_chain', kind: 'triggers', label: 'every match' },
        { source: 'core.gameplay_commands', target: 'inventory.surveyors_chain', kind: 'triggers', label: 'every card turned after the study, counted as turned' },
        { source: 'inventory.surveyors_chain', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the nearest unturned card in the match\'s lines lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 302,
        present: ['surveyorsChain', 'surveyorsChainLights', 'surveyorsChainTurned', 'LOOM_RETIED_FROM', 'SURVEYORS_CHAIN_CARDS'],
        note: 'Rules 123 (built and measured as 121; relic-pool-loom.ts): held back. Gifted it gains +0.26 [-0.16, 0.69] floors pooled, so R7 fails, though it pays back in 2 floors (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 123 (built as 121)).'
    },
    census: {
        exemption: {
            generation: 302,
            reason: 'Held back after measuring (rules 123, built as 121): no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and walk its rule, its floor limit and the rules-123 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { rooms: ['surveyors-chain'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Surveyor’s Chain light lies in a matched card’s row or column, on a card not turned since the study'] }
});
