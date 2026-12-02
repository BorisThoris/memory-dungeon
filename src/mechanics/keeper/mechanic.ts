import { defineMechanic } from '../define';

/**
 * The Keeper of Halls: the living dungeons boss a fold whose rooms swap sides every fourth turn pins hold their cells.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.keeper',
    node: {
        label: 'The Keeper of Halls',
        kind: 'hazard',
        role: 'the_living_dungeons_boss_a_fold_whose_rooms_swap_sides_every_fourth_turn_pins_hold_their_cells',
        evidence: [
            'src/shared/keeper-rules.ts',
            'src/shared/floor-mutator-schedule.ts',
            'src/shared/board-fold-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/boss-encounters.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['tileStates', 'keeperSwapsThisFloor'],
        writes: ['tileStates', 'keeperSwapsThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'the-swap-keeps-every-pair',
            'pinned-cards-hold-their-cells',
            'the-swap-comes-before-the-wanderers'
        ],
        tests: [
            'src/shared/keeper-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'hazard.keeper',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the Keeper’s rule on the board, with the turns to the next swap'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 284,
        present: ['swapRooms', 'applyKeeperTurn', 'keeper_hall', 'KEEPER_SWAP_EVERY_TURNS'],
        counter: 'deep.keeperSwaps',
        note: 'Rules 93 census (2026-10-25): 0.022 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.015 of a run’s floors. Rules 88 census (2026-10-24): 0.016 after the meteor-wall reseed. The Keeper of Halls (2026-10-22, DGE-011, rules 81): the Living Dungeon\u2019s boss on floor 24 became its own hall, a Fold whose rooms swap sides every fourth resolved turn, each card keeping its place inside its room; pinned cards and the cells across from them hold. The swap runs before the Wanderers step. The boss keeps the spotlight and drops the restless drift. Its reward is the door taken before it (DGE-026).'
    },
    census: { deepCounters: ['deep.keeperSwaps'] },
    hall: { rooms: [
        'keeper-swap',
        'keeper-pin',
        'feat-keeper-raging',
        'feat-keeper-felled',
        'feat-keeper-deep',
        'feat-keeper-pinned'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_keeper' }] }
});
