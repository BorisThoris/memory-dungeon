import { defineMechanic } from '../define';

/**
 * Bellows (rules 119, `relic-pool-kindling.ts`): from Warm, the combo's heat perks count one stage hotter: more cards
 * lit beside a match, a wider pop, a longer reach.
 *
 * Written by `yarn new:mechanic inventory.bellows`. The rules stay in src/shared; this file is the relic's graph node and
 * edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.bellows',
    node: {
        label: 'Bellows',
        kind: 'inventory',
        role: 'from_warm_the_combos_heat_perks_count_one_stage_hotter_more_cards_lit_beside_a_match_and_a_wider_pop',
        evidence: ['src/shared/relic-pool-kindling.ts', 'src/shared/combo-heat-perks.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/board-turn-transition.ts'],
        reads: ['relics', 'runRulesVersion', 'currentStreak', 'zoneReplaying'],
        writes: ['lanternLitTileIds', 'relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only', 'afterglow-capped-at-the-lantern'],
        tests: ['src/shared/relic-pool-kindling.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.bellows', kind: 'grants', label: 'the Bellows is bought at the stop from rules 119, once ready' },
        { source: 'inventory.bellows', target: 'board.combo_heat_perks', kind: 'modifies', label: 'the perks read one stage hotter from Warm' },
        { source: 'inventory.bellows', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the cards the afterglow lit, and the relic\'s trigger chip' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 300,
        present: ['bellows', 'bellowsHeatStage', 'bellowsPerkCombo', 'KINDLING_POOL_FROM', 'runComboHeatPerks'],
        note: 'Rules 119 (2026-12-09): the Bellows, a new pool relic of the kindling family, on the shelf. From Warm the combo’s heat perks (the afterglow lights beside a match, the wider break) count one stage hotter. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001) it gained +0.70 / +0.89 floors for the informed-average player and +2.10 / +1.13 for the informed-careful one (the careful interval on 777001 reaches zero), +1.41 / +1.01 pooled, and paid back in a median 1 floor. Readied on the shelf (`yarn soak --ablate-store --ready=bellows`, bases 31337 and 1000003) the store’s gain stayed inside the shelf’s interval on both bases for both players, though a little under it in all four cells, and it took 5-7% of first purchases.'
    },
    census: {
        exemption: {
            generation: 300,
            reason: 'The Bellows acts only once bought at the stop, and the census players never shop. Its hall room walks the light at Warm and none from cold at two seeds; the unit tests hold the stage map and the rules-119 gate, and the relic-value soak gifts it and counts its triggers.'
        }
    },
    hall: { rooms: ['bellows'] },
    codex: { see: [{ list: 'core', topic: 'store' }] },
    soak: { invariants: ['a Bellows light follows a match at Warm or hotter and lights face-down cards'] }
});
