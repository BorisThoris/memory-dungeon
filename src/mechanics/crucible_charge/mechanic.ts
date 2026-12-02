import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Crucible Charge Inventory: melt a pair recast its element.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.crucible_charge',
    node: {
        label: 'Crucible Charge Inventory',
        kind: 'inventory',
        role: 'melt_a_pair_recast_its_element',
        evidence: [
            'src/shared/crucible-rules.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/components/runShellToolCatalog.ts',
            'src/renderer/components/itemEffects.ts'
        ],
        reads: ['crucibleCharges', 'tileStates', 'pairKeys', 'runStatus'],
        writes: ['crucibleCharges', 'tileStates', 'matchedPairs', 'gameplayCommands', 'gameplayEvents'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'never-the-last-pair',
            'whole-pairs-recast-in-place',
            'realm-held-cards-keep-their-element'
        ],
        tests: [
            'src/shared/crucible-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'findable.curio',
            target: 'inventory.crucible_charge',
            kind: 'grants',
            label: 'a matched Curio puts a crucible in hand'
        },
        {
            source: 'inventory.crucible_charge',
            target: 'objective.floor_clear',
            kind: 'enables',
            label: 'melts a pair, never the last one'
        },
        {
            source: 'inventory.crucible_charge',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'a melt is not a match: no chain, no pop'
        },
        {
            source: 'inventory.crucible_charge',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the crucible tool and count, the melt, the recast wave, shake and sound'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 270,
        present: ['crucibleTargetTileId', 'applyCrucible', 'crucibleCharges', 'board.transmuted'],
        note: 'The Crucible (2026-10-18), the first curio item: aimed at the one face-up card, it melts that pair (no turn, miss or score, never the last pair) and recasts every other face-down pair of its element as the element it puts out, new faces shuffled among the same cells. The pro is a free pair and a board leaning to another element; the con is that everything memorised about that element is gone. Its effect melts the pair its element\u2019s way and runs a wave of the new element across the recast cards, with a molten hiss and an A-E chime.'
    },
    census: {
        exemption: {
            generation: 270,
            reason: 'Crucibles come only from Curios and are aimed by the player; the census players never spend one. The whole-run soak uses every crucible it is given and holds each to one charge and one more pair gone, and two hall rooms walk the melt and the last-pair guard.'
        }
    },
    hall: { rooms: ['crucible', 'crucible-last-pair', 'curio'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_crucible',
                title: tr.s('Curios and the Crucible'),
                description:
                    tr.s('From floor 2 some pickups are **Curios**, a violet ring on the card once it is face up: match the pair and a **curio item** is yours, kept in the dock until you use it. A break that takes a Curio smashes it. A Curio holds a **Crucible**, a **Storm Glass**, a **Still Bell** or, once a run, the **Miser\'s Purse**. The **Crucible**: Turn a card over and press **Crucible**: that card and its twin **melt** off the board with no turn, no miss and no score (never the last pair on the floor). Then every other face-down pair of the **same element** is **recast** as the element it puts out (Fire becomes Frost, Frost becomes Grove, Grove becomes Water, Water becomes Fire), under **faces you have never seen**, shuffled among the same cells. A free pair and a board leaning to a new element, at the price of everything you remembered about the old one. Cards the realm is holding and an Hourglass keep their element. The **Storm Glass**: on a realm floor with nothing face up, break it and the realm\'s **peak** strikes now (whiteout, firestorm, springtide, thunderclap, bloom), on top of its own clock, which keeps its count. On a calm or wild floor, where the weather never comes by itself, it is the only storm there is. The cards a moving storm carried stay **lit face up until your next flip**, so you see where they went; a firestorm or a bloom lays out fires to douse and vines to cut, which pay gold. Fire that meets only Fire cards charges them instead. The **Miser\'s Purse** is offered, not forced: it waits in your dock until you press **Purse**, and once taken up it is kept to the end of the run. Every floor clear pays **twice the gold**, so the camps buy their ranks sooner, but the miss bank holds **one fewer** (and gives up its soonest-to-expire miss if it was full). The **Still Bell**: on a realm floor with nothing face up and cards held, ring it and every frozen, snowed, vined or burning card is **let go** at once - but the realm **answers** with one strike of its everyday weather, on top of its own clock. A fire or vine the bell frees pays nothing.')
            }
        }
    }
});
