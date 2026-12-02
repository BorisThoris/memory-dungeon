import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Match rules: one plain floor of every act changes what makes a pair opposites shows one card of each pair in its opposite element.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.match_rule',
    node: {
        label: 'Match rules',
        kind: 'board',
        role: 'one_plain_floor_of_every_act_changes_what_makes_a_pair_opposites_shows_one_card_of_each_pair_in_its_opposite_element',
        evidence: [
            'src/shared/match-rule-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/player-visible-board.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['tileStates'],
        writes: ['tileStates'],
        enables: [],
        blocks: [],
        softlockGuards: ['a-shown-element-never-changes-the-true-element', 'one-card-of-a-pair-at-most'],
        tests: [
            'src/shared/match-rule-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.match_rule',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the crown tells the floor\'s match rule, and an Opposites card shows its opposite element'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 292,
        present: ['dealOpposites', 'matchRuleFor', 'OPPOSITE_SUIT', 'shownSuit', 'dealTriples', 'pendingTripleKey', 'dealSequences', 'inSequenceOrder', 'matchRuleFloorsFor', 'ruleFloorCountFor'],
        counter: 'deep.matchRuleFloors',
        note: 'Rules 98 census (2026-10-27): 0.217 with rule floors grown by depth. Rules 98 (2026-10-27): rule floors grow with depth - the Gate keeps one, the Living Dungeon takes two, the Deep three, the Abyss every plain floor after its first; a 40-floor run meets 10 rule floors, up from 4, and Warden reach at 15% misses went from 65 to 69 of 100. Rules 97 (2026-10-27): Sequences, past the Gate - Triples whose cards wear their place (one, two, three pips) and are claimed only in that order; 171 scheduled floors in 200 Descents, none in the Gate. Rules 96 (2026-10-26): Triples joins Opposites and Element pairs - three plain pairs dealt as two threes, two of a three wait face up for the third. Rules 94 census (2026-10-25): 0.087 with the match rules. The owner: more powers, but the core turn never changes. One plain floor of every act changes what makes a pair; Opposites first.'
    },
    census: { deepCounters: ['deep.matchRuleFloors'] },
    hall: { rooms: [
        'match-rule-opposites',
        'match-rule-element-pairs',
        'match-rule-triples',
        'match-rule-sequences'
    ] },
    codex: {
        topic: {
            list: 'scoring',
            entry: {
                id: 'sys_match_rules',
                title: tr.s('Match rules'),
                description:
                    tr.s('Plain floors change **what makes a pair**, more of them the deeper you go - one in the Gate, two in the Living Dungeon, three in the Deep, and in the Abyss every plain floor after its first - and the crown says so before your first flip. On **Opposites** every pair is one picture in two **opposite elements** - ember with tide, moss with bone: one card of each pair wears its opposite on its back and its face, so a card’s partner wears the other colour. Each card is still its true element to everything it does: what it casts, what it pops, how it reacts. On **Element pairs** any two plain cards of **one element** are a pair, whatever the picture, and the backs keep their element hidden: remember the colours you turn. A marked card - a Wanderer, a mask, a Sleeper, an odd card - keeps its own partner, and the two cards left behind by an element match become a pair of their own. On **Triples** some pictures come in **threes**, and each card of a three wears three pips on its back. Turn two of a three and they wait face up: the **third** claims all three as one match; any other card is a miss, and all three turn back. Past the Gate a floor may take **Sequences**: threes whose cards wear one, two or three pips, their **place** in the three. Turn the one, then the two, then the three of one picture to claim them; a two before its one, or a three before its two, is a miss at once.')
            }
        }
    }
});
