import { defineMechanic } from '../define';

/**
 * Surveyor's Chain (rules 123, built as 121; `relic-pool-loom.ts`): a match whose two cards share a row or a column lights the
 * face-down cards between them until the next flip.
 *
 * Written by `yarn new:mechanic inventory.surveyors_chain`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.surveyors_chain',
    node: {
        label: 'Surveyor\'s Chain',
        kind: 'inventory',
        role: 'a_match_in_one_row_or_column_lights_the_face_down_cards_between_its_two_cards',
        evidence: ['src/shared/relic-pool-loom.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'tiles', 'columns', 'zoneReplaying'],
        writes: ['lanternLitTileIds', 'relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only'],
        tests: ['src/shared/relic-pool-loom.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.surveyors_chain', kind: 'grants', label: 'the Surveyor\'s Chain is bought at the stop from rules 123, once ready' },
        { source: 'core.board_turn_resolution', target: 'inventory.surveyors_chain', kind: 'triggers', label: 'a match whose two cards share a row or a column' },
        { source: 'inventory.surveyors_chain', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the face-down cards between the match lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 302,
        present: ['surveyorsChain', 'surveyorsChainLights', 'cellsBetween', 'LOOM_POOL_FROM'],
        note: 'Rules 123 (built and measured as 121; relic-pool-loom.ts): held back. Gifted it gains +0.26 [-0.16, 0.69] floors pooled, so R7 fails, though it pays back in 2 floors (STORE_TRAITS_REDESIGN_2026-11-27.md, Rules 123 (built as 121)).'
    },
    census: {
        exemption: {
            generation: 302,
            reason: 'Held back after measuring (rules 123, built as 121): no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and walk its rule, its floor limit and the rules-123 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-loom.test.ts readies it and walks its rules through the real turn and flip seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Surveyor’s Chain light lies between a match’s two cards in line'] }
});
