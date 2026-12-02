import { defineMechanic } from '../define';

/**
 * The Cartographer: the deeps boss two decks deep the lower deck charted for study and turned a quarter every third match.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.cartographer',
    node: {
        label: 'The Cartographer',
        kind: 'hazard',
        role: 'the_deeps_boss_two_decks_deep_the_lower_deck_charted_for_study_and_turned_a_quarter_every_third_match',
        evidence: [
            'src/shared/cartographer-rules.ts',
            'src/shared/floor-mutator-schedule.ts',
            'src/shared/board-layers-rules.ts',
            'src/shared/player-visible-board.ts',
            'src/renderer/components/LayerEdges.tsx',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['tileStates', 'cartographerTurnsThisFloor'],
        writes: ['tileStates', 'cartographerTurnsThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'the-turn-keeps-every-card-beneath',
            'a-pinned-cell-keeps-its-card-beneath',
            'the-top-deck-never-moves'
        ],
        tests: [
            'src/shared/cartographer-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'hazard.cartographer',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the chart of the deck beneath at the study window, and the Cartographer’s rule with the matches to the next turn'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 285,
        present: ['rotateLowerLayer', 'applyCartographerTurn', 'boardRings', 'cartographer_hall', 'chartBeneath'],
        counter: 'deep.cartographerTurns',
        note: 'Rules 93 census (2026-10-25): 0.022 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.015 of a run’s floors. The Cartographer (2026-10-22, DGE-018, rules 82): the Deep\u2019s boss on floor 40 became its own hall, the one boss floor dealt two decks deep. The study window charts the lower deck (each waiting edge in its element\u2019s ink); every third match the lower deck turns a quarter, ring by ring, clockwise, a bijection on any shape; pinned cells hold. The looking glass and the flinch left the floor: one board-mover is the rule.'
    },
    census: { deepCounters: ['deep.cartographerTurns'] },
    hall: { rooms: [
        'cartographer-turn',
        'cartographer-pin',
        'feat-cartographer-raging',
        'feat-cartographer-felled',
        'feat-cartographer-deep'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_cartographer' }] }
});
