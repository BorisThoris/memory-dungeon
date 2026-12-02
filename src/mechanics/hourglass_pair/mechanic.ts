import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Hourglass pair: a pair with a prize and turns of sand on its back that pays gold and score if matched before the sand runs out and is a plain pair after.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'findable.hourglass_pair',
    node: {
        label: 'Hourglass pair',
        kind: 'findable',
        role: 'a_pair_with_a_prize_and_turns_of_sand_on_its_back_that_pays_gold_and_score_if_matched_before_the_sand_runs_out_and_is_a_plain_pair_after',
        evidence: [
            'src/shared/odd-card-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/board-power-actions.ts',
            'src/renderer/components/cardStatusPaint.ts',
            'src/renderer/components/OddCardLegend.tsx',
            'src/renderer/copy/oddCardBeat.ts'
        ],
        reads: ['tileStates', 'pairCount', 'runSeed'],
        writes: [
            'tileStates',
            'hourglassesCaughtThisRun',
            'hourglassesSpentThisFloor',
            'lastHourglassEvent',
            'score'
        ],
        enables: [],
        blocks: [],
        softlockGuards: ['running-out-takes-only-the-prize', 'a-bombed-pair-pays-nothing'],
        tests: [
            'src/shared/odd-card-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'findable.hourglass_pair',
            kind: 'triggers',
            label: 'every resolved turn spends a turn of sand; the pair going with sand left pays the prize'
        },
        {
            source: 'findable.hourglass_pair',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the card shows its sand, the key says the prize, and a catch is stamped and announced'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 265,
        present: ['dealOddCards', 'resolveOddCardTurn', 'HOURGLASS_GOLD', 'hourglassesCaughtThisRun', 'hourglassLegend'],
        note: 'The Hourglass (2026-10-07), rules 62. A pair with a prize and turns of sand on its back: matched or burst before the sand runs out it pays gold and score, after that it is a plain pair. Running out takes the prize and nothing else, so it asks which pair to go for first and never punishes the one who does not. The soak found that a bombed Hourglass kept its mark and would have paid on the next turn; a bomb takes no score, so it now takes the mark. Two hall rooms walk the catch and the run-out, and the soak requires both to happen.'
    },
    census: {
        exemption: {
            generation: 265,
            reason: 'An Hourglass is dealt at the floor transition, which the floor census does not run, and its prize is gold the census players never count. The whole-run soak requires one caught and one run out, and two hall rooms walk the catch and the run-out.'
        }
    },
    hall: { rooms: ['hourglass-runs-out', 'hourglass', 'feat-hourglass-three'] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'odd_cards',
                title: tr.s('Odd cards: the Hourglass'),
                description:
                    tr.s('Some floors deal a pair that is not like the others, and the board names it. Face down an odd card looks like any card of its element - no mark gives its pair away - and its mark is on its **face**: turn one to find it. ') +
                    tr.s('An **Hourglass** shows its **turns of sand** on its face. Every turn spends one. Match its pair, or burst it, while sand is left and it pays **3 gold and 60 score**. When the sand runs out the mark is gone and the pair is a plain pair: you lose the prize and nothing else. A bomb takes the pair without the prize. Floors from three on can have one.')
            }
        }
    }
});
