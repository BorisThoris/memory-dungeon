import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Layers: the deeps floors are dealt two decks deep a card under two cells in five rises face down when the card above leaves its cell.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.layers',
    node: {
        label: 'Layers',
        kind: 'board',
        role: 'the_deeps_floors_are_dealt_two_decks_deep_a_card_under_two_cells_in_five_rises_face_down_when_the_card_above_leaves_its_cell',
        evidence: [
            'src/shared/board-layers-rules.ts',
            'src/shared/board-inspection.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/board-power-actions.ts',
            'src/renderer/components/TileBoard.tsx'
        ],
        reads: ['tileStates', 'pairCount', 'runSeed', 'boardBeneath', 'heldSeedIds'],
        writes: ['tileStates', 'boardBeneath'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'the-floor-is-complete-only-when-nothing-waits-beneath',
            'a-locked-floor-lifts-a-waiting-card-into-an-open-cell',
            'a-held-cell-keeps-its-card-until-the-release',
            'the-inspector-counts-both-decks'
        ],
        tests: [
            'src/shared/board-layers-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.layers',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the edge of the card beneath under every covered cell, and the line in the key'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 279,
        present: ['dealLayers', 'promoteBeneath', 'promoteRunBeneath', 'allBoardCards', 'LAYERS_COVER'],
        counter: 'deep.layerFloors',
        note: 'Rules 93 census (2026-10-25): 0.127 on the forty-floor Descent. Rules 90 census (2026-10-24): 0.176 after each run took its own Gate. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.167 of a run’s floors. Layers (2026-10-20, DGE-017, rules 72): the Deep\u2019s floors (not its boss, not a Fold) hide a second deck under two cells in five, its own pairs in two elements, fresh faces, never shown at the study window. A card rises face down, with the id it was dealt, when the card above leaves its cell: after every turn and after the bomb, the meteor, the Crucible, the release and the shuffles. A held cell waits for the release. When no whole pair is face down on the grid while cards wait beneath (a card moved over its partner, two over each other\u2019s, a held cell over the last one\u2019s), a waiting card steps out into the nearest open cell. The floor completes only when nothing waits beneath, and the inspector and the soak count both decks and the cards risen over (spent). Two in five, not half: half took floors 37-39 past the curve\u2019s 24 turns.'
    },
    census: { deepCounters: ['deep.layerFloors'] },
    hall: { rooms: [
        'layers-rise',
        'cartographer-turn',
        'layers-pop-risen',
        'feat-cartographer-raging',
        'feat-cartographer-felled',
        'feat-cartographer-deep'
    ] },
    codex: {
        topic: {
            list: 'scoring',
            entry: {
                id: 'sys_layers',
                title: tr.s('Layers'),
                description:
                    tr.s('In the Deep, some cells hide a second card underneath. When the card on top leaves its cell - matched, popped, bombed or melted - the card beneath **rises** into it, face down. You never see the lower deck at the start of a floor, and its pairs come in just two elements, so the longest chains of a run are dug out from under the board you learned. A floor is cleared only when nothing is left beneath.')
            }
        }
    }
});
