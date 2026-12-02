import { defineMechanic } from '../define';

/**
 * The Fold: some floors from 13 are two rooms with a wall and a doorway every neighbour walk stops at the wall and a cascade crosses the door only from a match in it.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.fold',
    node: {
        label: 'The Fold',
        kind: 'board',
        role: 'some_floors_from_13_are_two_rooms_with_a_wall_and_a_doorway_every_neighbour_walk_stops_at_the_wall_and_a_cascade_crosses_the_door_only_from_a_match_in_it',
        evidence: [
            'src/shared/board-fold-rules.ts',
            'src/shared/chunk-break-rules.ts',
            'src/shared/skittish-cards-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/board-layout-rules.ts'
        ],
        reads: ['tileStates', 'pairCount', 'runSeed', 'boardFold'],
        writes: ['tileStates', 'boardFold'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'the-grid-stays-whole-so-every-pair-is-two-cards',
            'the-wall-is-a-cut-in-adjacency-never-a-missing-cell',
            'a-fold-board-is-never-reflowed'
        ],
        tests: [
            'src/shared/board-fold-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.fold',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the wall drawn between the rooms with the doorway open, and the key beside the board'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 278,
        present: ['foldCutsEdge', 'foldDoorOpenFor', 'foldBoard', 'FOLD_CYCLE_FLOORS'],
        counter: 'deep.foldFloors',
        note: 'Rules 93 census (2026-10-25): 0.152 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.121 of a run’s floors. Rules 88 (2026-10-24): a meteor aimed into one room keeps its blast there; its struck pairs still go whole. Rules 87 (2026-10-23): the realm’s row-wide weather keeps to one room. The Fold (2026-10-20, DGE-010, rules 71): from floor 13 the fourth and eleventh floor of every twelve (never a boss) are two rooms with a wall down the middle and a two-row doorway; each room leans to two elements. The wall is a cut in adjacency on the whole grid, so every pair is still two cards and every index still row-major; every neighbour walk asks foldCutsEdge, and the pop crosses the doorway only when the match stood in it. A Fold board is never reflowed.'
    },
    census: { deepCounters: ['deep.foldFloors'] },
    hall: { rooms: [
        'fold-blocked',
        'keeper-swap',
        'fold-cross',
        'feat-keeper-raging',
        'feat-keeper-felled',
        'feat-keeper-deep'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_fold' }] }
});
