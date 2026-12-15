import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Lantern Light: every match shows up to three face down neighbours until the next flip.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.lantern_light',
    node: {
        label: 'Lantern Light',
        kind: 'board',
        role: 'every_match_shows_up_to_three_face_down_neighbours_until_the_next_flip',
        evidence: [
            'src/shared/lantern-light-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/copy/lanternLightBeat.ts'
        ],
        reads: ['tileStates', 'matchedPairs', 'activeMutators', 'runSeed'],
        writes: ['lanternLitTileIds', 'lanternLightsThisFloor'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['hidden-cards-only', 'cleared-on-next-flip'],
        tests: ['src/shared/lantern-light-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.lantern_light',
            kind: 'triggers',
            label: 'a match lights the cards beside it'
        },
        {
            source: 'board.chain_chunk_fever',
            target: 'board.lantern_light',
            kind: 'modifies',
            label: 'a pop clears cards the lantern would have lit'
        },
        {
            source: 'board.lantern_light',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'lit faces show on the board'
        },
        {
            source: 'inventory.relics',
            target: 'board.lantern_light',
            kind: 'modifies',
            label: 'Tallow Candle lights the first match of every floor'
        },
        {
            source: 'board.combo_heat_perks',
            target: 'board.lantern_light',
            kind: 'modifies',
            label: 'the afterglow is the lantern\'s light on a shorter wick'
        }
    ],
    ledger: {
        counter: 'lanternLights',
        verdict: 'changed',
        generation: 261,
        present: ['resolveLanternLight', 'lantern_hall', 'LANTERN_MAX_LIT'],
        note: 'Rules 127 census (2026-12-15): 0.021 x 0.10 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.021 x 0.12 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 123 census (2026-12-10): 0.021 x 0.10 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.021 x 0.11 with the Sleepers\u2019 clean wake. Rules 117 census (2026-12-08): 0.021 x 0.10 with the wayfinding relics. Rules 116 census (2026-11-30): 0.021 x 0.11 with one upgrade path. Rules 112 census (2026-11-29): 0.021 x 0.10 with the streak relics. Rules 110 census (2026-11-28): 0.021 x 0.11 with the relic rework. Rules 109 census (2026-11-27): 0.021 x 0.13 with relics that decide the run. Rules 107 census (2026-10-30): 0.021 x 0.11 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.021 x 0.10 with relics that awaken. Rules 102 census (2026-10-28): 0.021 x 0.11 with fusions. Rules 101 census (2026-10-28): 0.021 x 0.10 with the build that pays. Rules 99 census (2026-10-27): 0.021 x 0.11 with the Flurry. Rules 98 census (2026-10-27): 0.021 x 0.12 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.021 x 0.11 with Sequences. Rules 96 census (2026-10-26): 0.021 x 0.10 with Triples. Rules 94 census (2026-10-25): 0.021 x 0.11 with the match rules. Rules 93 census (2026-10-25): 0.021 x 0.10 on the forty-floor Descent. Rules 91 census (2026-10-25): 0.083 x 0.65 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.083 x 0.59 after each run took its own Gate. Rules 89 census (2026-10-24): 0.083 x 0.65 after the verb staircase. Rules 88 census (2026-10-24): 0.083 x 0.67 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.083 x 0.68 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.083 x 0.70 after the learned-rule reseed. Rules 84 census (2026-10-22): 0.083 x 0.69 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.083 x 0.65 after the Reprise reseed. Rules 81 census (2026-10-22): 0.083 x 0.69 after the Keeper reseed. Rules 80 census (2026-10-21): 0.083 x 0.68 after the Masks reseed. Rules 79 census (2026-10-21): 0.083 x 0.70 after the Carve reseed. Rules 78 census (2026-10-21): 0.083 x 0.68 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.083 x 0.72 after the evolutions reseed. Rules 76 census (2026-10-21): 0.083 x 0.69 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.083 x 0.65 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.083 x 0.67 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.083 x 0.63 after the miss bank reseed. Rules 72 census (2026-10-20): 0.083 x 0.67 after the Layers reseed. Rules 71 census (2026-10-20): 0.083 x 0.66 after the Fold reseed. Rules 70 census (2026-10-20): 0.083 x 0.69 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.083 x 0.68 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.083 x 0.69 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.083 x 0.65 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.083 x 0.68 after the reseed that brought the Curios. Rules 65 census (2026-10-15): 0.083 x 0.67 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.083 x 0.68. Rules 63 census (2026-10-09): 0.083 x 0.70 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.083 x 0.71 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.083 x 0.70 after the rules-version reseed. Rules 55 census (2026-10-03): 0.083 x 0.67 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.083 x 0.64 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.083 x 0.69, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.083 x 0.67 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.083 x 0.66 after the seeded opening and rules-version reseed. Gen 263. Floor 10 was the second treasure gallery of the cycle, the same room as floor 3 with a different objective. It is the Lantern Hall now: every match lights up to three face-down cards touching the matched pair until the next flip. The reward-shaped dynamic beside the skittish hall and the restless floor: its clock is the player’s matches, and it makes where to match a choice, since a pair at the edge lights little and one in the unread middle the most. It is not a peek - its own field, so no objective or achievement that forbids peeking is tripped. Census 0.083 x 0.70 of floors: every floor 10 of the cycle, about eight lights a visit.'
    },
    census: { counters: ['lanternLights'] },
    hall: { rooms: ['lantern'] },
    codex: {
        mutator: {
            id: 'lantern_light',
            title: tr.s('Lantern light'),
            description:
                tr.s('Every **match** lights the cards beside it: up to **three** of the face-down cards touching the matched pair show their faces until you **turn the next card**. Nothing is spent. A pair matched at the edge lights little; one matched where you have not looked lights the most - so choose where to match.')
        }
    }
});
