import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The Anchor: marks one card of a face down pair and pays an extra chain link for matching it.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.n_back_anchor',
    node: {
        label: 'The Anchor',
        kind: 'board',
        role: 'marks_one_card_of_a_face_down_pair_and_pays_an_extra_chain_link_for_matching_it',
        evidence: [
            'src/shared/n-back-anchor-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/components/tileBoardPresentationState.ts'
        ],
        reads: ['tileStates', 'pairKeys', 'activeMutators', 'runSeed', 'nBackAnchorPairKey'],
        writes: ['nBackAnchorPairKey', 'anchorClaimsThisFloor', 'currentStreak'],
        enables: [],
        blocks: [],
        softlockGuards: ['fully-hidden-pairs-only', 'reset-each-floor'],
        tests: ['src/shared/n-back-anchor-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.n_back_anchor',
            kind: 'triggers',
            label: 'a match names or moves the anchor'
        },
        {
            source: 'board.n_back_anchor',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'a matched anchor adds a chain link'
        },
        {
            source: 'board.n_back_anchor',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the marked card carries a teal ring'
        }
    ],
    ledger: {
        counter: 'anchorClaims',
        verdict: 'changed',
        generation: 261,
        present: ['resolveAnchorAfterMatch', 'anchorMarkedTileId', 'ANCHOR_BONUS_LINKS'],
        note: 'Rules 127 census (2026-12-15): 0.063 x 0.11 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.054 x 0.09 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.046 x 0.08 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.054 x 0.07 with the stolen Sleeper\u2019s rule. Rules 122 census (2026-12-10): 0.063 x 0.10 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.054 x 0.09 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.046 x 0.10 with the workshop relics. Rules 119 census (2026-12-09): 0.058 x 0.10 with the kindling relics. Rules 117 census (2026-12-08): 0.063 x 0.12 with the wayfinding relics. Rules 116 census (2026-11-30): 0.050 x 0.09 with one upgrade path. Rules 115 census (2026-11-30): 0.054 x 0.10 with the trait charges. Rules 114 census (2026-11-29): 0.042 x 0.08 with the relic pool seam. Rules 113 census (2026-11-29): 0.037 x 0.07 with the stop’s choices. Rules 111 census (2026-11-28): 0.054 x 0.08 with scarce gold. Rules 110 census (2026-11-28): 0.063 x 0.13 with the relic rework. Rules 109 census (2026-11-27): 0.050 x 0.08 with relics that decide the run. Rules 108 census (2026-11-09): 0.042 x 0.06 with the Turncoat retired. Rules 107 census (2026-10-30): 0.058 x 0.09 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.063 x 0.12 with the combo that pays. Rules 105 census (2026-10-29): 0.054 x 0.07 with the crawl retired. Rules 103 census (2026-10-28): 0.058 x 0.10 with relics that awaken. Rules 100 census (2026-10-28): 0.058 x 0.13 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.054 x 0.10 with the Flurry. Rules 98 census (2026-10-27): 0.042 x 0.07 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.046 x 0.08 with Sequences. Rules 96 census (2026-10-26): 0.050 x 0.10 with Triples. Rules 95 census (2026-10-26): 0.058 x 0.12 with Element pairs. Rules 94 census (2026-10-25): 0.054 x 0.11 with the match rules. Rules 93 census (2026-10-25): 0.054 x 0.12 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.063 x 0.10 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.063 x 0.15 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.063 x 0.11 after each run took its own Gate. Rules 89 census (2026-10-24): 0.067 x 0.13 after the verb staircase. Rules 88 census (2026-10-24): 0.075 x 0.13 after the meteor-wall reseed. Rules 85 census (2026-10-22): 0.071 x 0.13 after the Spiral reseed. Rules 84 census (2026-10-22): 0.067 x 0.11 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.075 x 0.10 after the Reprise reseed. Rules 82 census (2026-10-22): 0.071 x 0.11 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.058 x 0.11 after the Keeper reseed. Rules 79 census (2026-10-21): 0.075 x 0.13 after the Carve reseed. Rules 78 census (2026-10-21): 0.079 x 0.12 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.079 x 0.14 after the evolutions reseed. Rules 75 census (2026-10-21): 0.063 x 0.10 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.071 x 0.15 after the Layers-apart reseed. Rules 72 census (2026-10-20): 0.067 x 0.12 after the Layers reseed. Rules 71 census (2026-10-20): 0.079 x 0.15 after the Fold reseed. Rules 70 census (2026-10-20): 0.067 x 0.10 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.063 x 0.11 after the Still Bell reseed. Rules 67 census (2026-10-18): 0.075 x 0.12 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.071 x 0.11 after the reseed that brought the Curios. Rules 65 census (2026-10-15): 0.063 x 0.13 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.054 x 0.09. Rules 63 census (2026-10-09): 0.067 x 0.12 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.079 x 0.20 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.071 x 0.13 after the rules-version reseed. Rules 55 census (2026-10-03): 0.071 x 0.15 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.071 x 0.15 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.071 x 0.15, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.075 x 0.15 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.058 x 0.09 after the seeded opening and rules-version reseed. Gen 263. The n-back anchor named the pair just matched every second match - a pair already off the board - and the board tinted it only while face up in play, which a matched pair never is again: floor 5 carried a mutator nobody could see or use (the test hall found it). Now, after a match, the floor picks a fully face-down pair and marks one of its cards; matching that pair pays an extra chain link, and two other matches move the anchor on. Census 0.071 x 0.13 of floors: floor 5 of 12, on the floors where the reference player takes the marked pair before it moves.'
    },
    census: { counters: ['anchorClaims'] },
    hall: { rooms: ['n-back'] },
    codex: {
        mutator: {
            id: 'n_back_anchor',
            title: tr.s('The anchor'),
            description:
                tr.s('After your first match, the floor picks a pair still face down as the **anchor** and **marks one of its cards**. You know where half of it is: find the other half and match them for an **extra chain link**. Leave it for two matches and the anchor moves to another pair.')
        }
    }
});
