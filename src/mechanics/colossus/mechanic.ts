import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The Colossus: a boss card over a boss floor that changes element every turn takes hits from matches of it and splits into new pairs when its turns run out.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.colossus',
    node: {
        label: 'The Colossus',
        kind: 'hazard',
        role: 'a_boss_card_over_a_boss_floor_that_changes_element_every_turn_takes_hits_from_matches_of_it_and_splits_into_new_pairs_when_its_turns_run_out',
        evidence: [
            'src/shared/colossus-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/renderer/components/ColossusCard.tsx',
            'src/renderer/copy/colossusBeat.ts'
        ],
        reads: ['tileStates', 'floorTag', 'pairCount', 'runSeed'],
        writes: [
            'tileStates',
            'matchedPairs',
            'colossusHitsThisFloor',
            'colossusSplitsThisFloor',
            'colossiFelledThisRun',
            'lastColossusEvent',
            'score'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'never-holds-the-floor-open',
            'off-element-matches-chip-so-safe-play-still-wins',
            'splits-once-two-pairs-at-most-shown-face-up',
            'matched-pairs-count-what-is-gone'
        ],
        tests: [
            'src/shared/colossus-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'hazard.colossus',
            kind: 'triggers',
            label: 'every resolved turn, match or miss, is a turn of the fight'
        },
        {
            source: 'hazard.colossus',
            target: 'board.cleanup',
            kind: 'modifies',
            label: 'out of turns it splits: new pairs fill cleared cells, face up until the next flip'
        },
        {
            source: 'hazard.colossus',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the great card shows its element, the next, its hits and its turns, and every hit, chip, fall and split is announced'
        },
        {
            source: 'board.turncoat_pair',
            target: 'hazard.colossus',
            kind: 'synergy',
            label: 'a Turncoat matched while it is the Colossus\'s element is a hit: the one pair that can be held for the element the fight needs'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 265,
        present: ['raiseColossus', 'resolveColossusTurn', 'COLOSSUS_CHIPS_PER_HIT', 'colossusHitsThisFloor', 'ColossusCard', 'COLOSSUS_FIXED_FROM', 'COLOSSUS_BREAK_PAIRS', 'ColossusStone', 'comboColossusBlows'],
        note: 'Rules 107 (2026-10-30): a hit landed with the combo at Fever lands twice (`comboColossusBlows`); the boss reads the combo the player built. Rules 63 (2026-10-09): the Colossus stands on the board, two cells by two at the head of the grid (ColossusStone), shows one element all fight long that the floor holds enough pairs of, takes a hit only from a turn that takes a pair of it (no chips), cracks as it is hit, and out of turns breaks into two face-down pairs of its own element; the rules-62 turning Colossus is kept for runs dealt under it. The soak checks the break (pairs of its element, face down). The Colossus (2026-10-07), rules 62. The owner asked for bigger boss cards that need matches of the element they currently are, switch element every turn, and split into more cards when not matched in time, all of it fair. A boss floor was a tag and a multiplier; now a great card stands over it. It turns through the elements the floor\u2019s deck holds in an order fixed at the deal and shown whole, takes a hit from a pair of the element it shows (the pop\u2019s pairs count), and a chip from any other pair, two chips to a hit: without the chip, taking every pair you know spends the pairs the fight needs and the boss becomes unbeatable without the player seeing why. Two to four hits by floor size, twice that and two turns to do it. Out of turns it splits once into a pair per hit left, two at most, dealt into cleared cells and shown face up until the next flip. Felled, it pays score and gold. It is not on the grid (cells are indices and the grid reflows) and never holds the floor open. No census row (the census has no boss floors with a realm deck); the soak requires a fall and a split.'
    },
    census: {
        exemption: {
            generation: 265,
            reason: 'The Colossus stands only on boss floors and its cycle is the deck the realm dealt; the floor census builds realm-free floors with no boss tag. The whole-run soak requires one to be felled and one to split, and the colossus room walks the hit, the chip, the turn of element and the split.'
        }
    },
    hall: { rooms: ['colossus', 'colossus-split', 'wild-boss', 'colossus-fever', 'feat-colossus-felled'] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'colossus',
                title: tr.s('The Colossus'),
                description:
                    tr.s('On a **boss floor** a great card stands at the head of the board, two cards wide and two tall: the **Colossus**. It shows **one element for the whole fight**, picked when the floor is dealt from the elements this floor holds enough pairs of to beat it. ') +
                    tr.s('**Each turn that takes a pair of its element is a hit**, and the card cracks. A pair a reaction bursts counts too, but **a turn lands one blow** however many pairs it took - **two with your combo at Fever**, so the streak you built is a weapon here. Nothing else hurts it: a match of any other element, a miss, a tool. ') +
                    tr.s('It takes two hits on a small floor, three on most, four on a large one, and gives you twice that many turns and two more. The card counts both down. ') +
                    tr.s('**Out of turns, it breaks**: its four cells\' worth of cards, **two new pairs of its own element**, dealt **face down** into cells you have already cleared, or onto the end of the board. They are pairs like any other, to be found and matched. It breaks once and is gone. ') +
                    tr.s('**Felled**, it pays 90 score and 2 gold for every hit it took. It never holds the floor: clear every pair and the floor ends whether it stands or not. ') +
                    tr.s('A tool that takes no turn - a bomb, a peek, a shuffle - does not move its clock. (A run begun before this Colossus keeps the one it started with, which turned to a new element every turn.)')
            }
        }
    }
});
