import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The Void Spews: a miss that kills an inferno combo spits new pairs into cleared cells and reshuffles the board.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.void_spew',
    node: {
        label: 'The Void Spews',
        kind: 'hazard',
        role: 'a_miss_that_kills_an_inferno_combo_spits_new_pairs_into_cleared_cells_and_reshuffles_the_board',
        evidence: [
            'src/shared/void-spew-rules.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/renderer/components/sceneMood.ts',
            'src/renderer/components/tileCellGlide.ts'
        ],
        reads: ['currentStreak', 'tileStates', 'runSeed'],
        writes: ['tileStates', 'matchedPairs', 'voidSpewsThisFloor'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['only-adds-pairs-and-moves-face-down-cards', 'matched-pairs-count-what-is-gone'],
        tests: [
            'src/shared/void-spew-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'hazard.void_spew',
            kind: 'triggers',
            label: 'a miss after an Inferno combo opens the void'
        },
        {
            source: 'hazard.void_spew',
            target: 'board.cleanup',
            kind: 'modifies',
            label: 'new pairs fill cleared cells and every face-down card moves'
        },
        {
            source: 'hazard.void_spew',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the room lurches violet, the cards glide to new cells, a stamp says what came back'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 264,
        present: ['resolveVoidSpew', 'voidSpewPairs', 'VOID_SPEW_FROM', 'voidSpewsThisFloor'],
        note: 'The void spews (2026-10-01). The black hole had been the room only: a great combo died and the dungeon plate turned to the void while the board went on as before. The owner asked for it to spawn new cards and reshuffle the entire board. A miss that kills a combo of Inferno or better now lays brand-new pairs - fresh pair keys, faces the floor has not shown - into the cells of pairs already cleared (one, plus one for every ten links over sixteen, three at most; pop casualties first), and then every face-down card on the board trades places, pinned ones included. Every card glides to its new cell. No census row (the floor census never reaches Inferno); the soak requires a spew.'
    },
    census: {
        exemption: {
            generation: 264,
            reason: 'The void needs a combo of Inferno or better to die on a miss, and the floor census starts every floor cold. The whole-run soak requires the void to spit, and the void-spew room walks the new pairs, the reshuffle and the matched count.'
        }
    },
    hall: { rooms: ['void-spew'] },
    codex: {
        topic: {
            list: 'scoring',
            entry: {
                id: 'sys_void_spew',
                title: tr.s('The void spews'),
                description:
                    tr.s('Lose a combo of **Inferno** (16) or better to a miss and the room collapses into the **void** - and the void spits. It lays **brand-new pairs**, faces you have not seen on this floor, face down into cells you had already cleared (one, plus one for every ten links over sixteen, three at most), and then **reshuffles every face-down card on the board**, pinned ones too. A big combo lost costs what you knew, and leaves more to find.')
            }
        }
    }
});
