import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Looking Glass: mirrors the board across its long side on every third match.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.looking_glass',
    node: {
        label: 'Looking Glass',
        kind: 'hazard',
        role: 'mirrors_the_board_across_its_long_side_on_every_third_match',
        evidence: [
            'src/shared/looking-glass-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/copy/lookingGlassBeat.ts'
        ],
        reads: ['tileStates', 'pinnedTileIds', 'activeMutators', 'matchResolutionsThisFloor'],
        writes: ['tileStates', 'lookingGlassTurnsThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['pinned-cards-never-move', 'pair-just-matched-stays', 'permutation-keeps-every-card'],
        tests: ['src/shared/looking-glass-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'hazard.looking_glass',
            kind: 'triggers',
            label: 'every third match turns the board in the mirror'
        },
        {
            source: 'power.pin',
            target: 'hazard.looking_glass',
            kind: 'counterplay',
            label: 'a pinned card stays where it is'
        },
        {
            source: 'hazard.looking_glass',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'every turn of the glass is announced'
        }
    ],
    ledger: {
        counter: 'lookingGlassTurns',
        verdict: 'changed',
        generation: 265,
        present: ['lookingGlassSwaps', 'lookingGlassTurnsOnMatch', 'mirror_hall', 'LOOKING_GLASS_EVERY_MATCHES'],
        note: 'Rules 127 census (2026-12-15): 0.042 x 0.09 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.042 x 0.08 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.042 x 0.10 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.042 x 0.08 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.042 x 0.09 with the Pendulum on the shelf. Rules 118 census (2026-12-09): 0.042 x 0.08 with the second wayfinding relics. Rules 116 census (2026-11-30): 0.042 x 0.09 with one upgrade path. Rules 112 census (2026-11-29): 0.042 x 0.08 with the streak relics. Rules 110 census (2026-11-28): 0.042 x 0.09 with the relic rework. Rules 108 census (2026-11-09): 0.042 x 0.08 with the Turncoat retired. Rules 106 census (2026-10-30): 0.042 x 0.09 with the combo that pays. Rules 103 census (2026-10-28): 0.042 x 0.08 with relics that awaken. Rules 102 census (2026-10-28): 0.042 x 0.09 with fusions. Rules 99 census (2026-10-27): 0.042 x 0.08 with the Flurry. Rules 97 census (2026-10-27): 0.042 x 0.09 with Sequences. Rules 94 census (2026-10-25): 0.042 x 0.08 with the match rules. Rules 93 census (2026-10-25): 0.042 x 0.09 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.042 x 0.08 after the omens began to grow with the runs played. Rules 90 census (2026-10-24): 0.042 x 0.09 after each run took its own Gate. Rules 87 census (2026-10-23): 0.042 x 0.10 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.042 x 0.09 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.042 x 0.10 after the Spiral reseed. Rules 84 census (2026-10-22): 0.042 x 0.11 after the Sleepers reseed. Rules 81 census (2026-10-22): 0.042 x 0.10 after the Keeper reseed. Rules 80 census (2026-10-21): 0.042 x 0.09 after the Masks reseed. Rules 79 census (2026-10-21): 0.042 x 0.10 after the Carve reseed. Rules 77 census (2026-10-21): 0.042 x 0.11 after the evolutions reseed. Rules 74 census (2026-10-21): 0.042 x 0.10 after the Layers-apart reseed. Rules 72 census (2026-10-20): 0.042 x 0.09 after the Layers reseed. Rules 67 census (2026-10-18): 0.042 x 0.10 after the reseed that brought the Storm Glass. The looking glass (2026-10-17). Every mover in the game made knowledge go stale: the restless floor moves cards the player may never have seen, the skittish hall nudges the two just missed, the magpie puts a cleared pair back. This one keeps every fact true and transforms all of them at once: on every third match of the floor the board turns over in a mirror across its long side (left to right on a wide board, top to bottom on a tall one), each card trading places with its reflection. Pinned cards and the pair just matched stay. Its clock is the player\u2019s matches, so they always know when it is coming. It opens the floor-9 boss rotation as the Looking-Glass Hall, taking the turn of the spotlight hunt, which floor 12 already is every cycle. Census 0.042 x 0.09 of floors: floor 9 of the first cycle, about two turns of the glass a visit.'
    },
    census: { counters: ['lookingGlassTurns'] },
    hall: { rooms: ['looking-glass'] },
    codex: {
        mutator: {
            id: 'looking_glass',
            title: tr.s('Looking glass'),
            description:
                tr.s('Every **third match** of the floor turns the board over in a **mirror**: each card trades places with its reflection across the board\u2019s long side - left and right on a wide board, top and bottom on a tall one. Everything you know stays true, only reflected. **Pinned** cards stay put, and so does the pair you just matched.')
        }
    }
});
