import { defineMechanic } from '../define';

/**
 * Turncoat pair: a pair whose element turns every turn both halves together showing what it is and what it will be next and counting as what it is when matched.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.turncoat_pair',
    node: {
        label: 'Turncoat pair',
        kind: 'board',
        role: 'a_pair_whose_element_turns_every_turn_both_halves_together_showing_what_it_is_and_what_it_will_be_next_and_counting_as_what_it_is_when_matched',
        evidence: [
            'src/shared/odd-card-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/renderer/components/cardStatusPaint.ts',
            'src/renderer/components/OddCardLegend.tsx',
            'src/renderer/copy/oddCardBeat.ts'
        ],
        reads: ['tileStates', 'pairCount', 'runSeed'],
        writes: ['tileStates', 'turncoatTurnsThisFloor'],
        enables: ['hazard.colossus'],
        blocks: [],
        softlockGuards: [
            'always-an-ordinary-pair-to-turn-and-clear',
            'holds-still-while-the-realm-holds-it',
            'turns-only-to-elements-still-in-play'
        ],
        tests: [
            'src/shared/odd-card-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.turncoat_pair',
            kind: 'triggers',
            label: 'every resolved turn, match or miss, turns the Turncoat to the element its corner showed'
        },
        {
            source: 'board.turncoat_pair',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the card\'s corner shows its next element and the key beside the board says what it is now and next'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 265,
        present: ['dealOddCards', 'resolveOddCardTurn', 'turncoatNextSuit', 'turncoatTurnsThisFloor', 'OddCardLegend'],
        note: 'Retired from rules 108 (2026-11-09): the owner found it really confusing, so no new run deals one; a run begun before keeps it, and every rule that reads one stays for that run. The Turncoat (2026-10-07), rules 62, dealt beside the Colossus when the owner asked for varying card types. A pair whose element turns every turn, match or miss, both halves together. Five traits were cut for being rules held in the head; this one is read off the board: the back is the element it is, the corner is already turned to the one it will be. It turns only to elements another standing pair holds, counts as what it is when matched (for the pop, a cast and a Colossus), and holds still while the realm has hold of it, which the soak found: a card that turned under vines became a grove card in vines, a thing no rule makes. A bomb takes its mark with it. The soak counts floors dealt one and turns, and holds three invariants over it; the turncoat room walks a miss, a match, a peek and its own match.'
    },
    census: {
        exemption: {
            generation: 265,
            reason: 'Retired from rules 108: no new run deals a Turncoat, and the whole-run soak now requires that none is ever dealt. A run begun before keeps dealing it at the floor transition from floor five; its three soak invariants still hold over any that stands, and the turncoat room walks every kind of turn.'
        }
    },
    hall: { rooms: ['turncoat'] },
    codex: { none: 'The Codex has no entry for the Turncoat yet: its odd-cards entry describes the Hourglass only.' }
});
