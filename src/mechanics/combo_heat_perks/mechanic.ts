import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Heat Perks: a hot combo lights cards beside a match widens the pop and lengthens the reach.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.combo_heat_perks',
    node: {
        label: 'Heat Perks',
        kind: 'board',
        role: 'a_hot_combo_lights_cards_beside_a_match_widens_the_pop_and_lengthens_the_reach',
        evidence: [
            'src/shared/combo-heat-perks.ts',
            'src/shared/chunk-break-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/copy/comboHeatPerksCopy.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['currentStreak', 'tileStates', 'activeMutators', 'relics'],
        writes: ['lanternLitTileIds', 'heatPerkTurnsThisFloor'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'heat-carried-into-the-turn',
            'no-perk-touches-the-miss-bank',
            'afterglow-capped-at-the-lantern'
        ],
        tests: [
            'src/shared/combo-heat-perks.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.combo_heat_perks',
            kind: 'triggers',
            label: 'a match at Hot or better lights the cards beside it'
        },
        {
            source: 'board.combo_heat_perks',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the rail names the perks under the combo; lit faces show on the board'
        }
    ],
    ledger: {
        counter: 'heatPerkTurns',
        verdict: 'changed',
        generation: 264,
        present: ['comboHeatPerks', 'runComboHeatPerks', 'COMBO_HEAT_PERKS', 'heatPerkTurnsThisFloor'],
        note: 'Rules 127 census (2026-12-15): 0.446 x 1.05 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.408 x 0.99 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 124 census (2026-12-11): 0.425 x 1.12 with the stolen Sleeper\u2019s rule. Rules 122 census (2026-12-10): 0.421 x 1.13 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.404 x 0.99 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.467 x 1.15 with the workshop relics. Rules 119 census (2026-12-09): 0.433 x 1.07 with the kindling relics. Rules 117 census (2026-12-08): 0.458 x 1.15 with the wayfinding relics. Rules 116 census (2026-11-30): 0.463 x 1.16 with one upgrade path. Rules 115 census (2026-11-30): 0.458 x 1.19 with the trait charges. Rules 114 census (2026-11-29): 0.408 x 1.07 with the relic pool seam. Rules 113 census (2026-11-29): 0.412 x 1.02 with the stop’s choices. Rules 112 census (2026-11-29): 0.433 x 1.14 with the streak relics. Rules 111 census (2026-11-28): 0.446 x 1.06 with scarce gold. Rules 110 census (2026-11-28): 0.400 x 1.01 with the relic rework. Rules 109 census (2026-11-27): 0.442 x 1.18 with relics that decide the run. Rules 108 census (2026-11-09): 0.404 x 1.06 with the Turncoat retired. Rules 107 census (2026-10-30): 0.404 x 1.04 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.429 x 1.07 with the combo that pays. Rules 105 census (2026-10-29): 0.433 x 1.04 with the crawl retired. Rules 103 census (2026-10-28): 0.500 x 1.30 with relics that awaken. Rules 102 census (2026-10-28): 0.421 x 1.14 with fusions. Rules 101 census (2026-10-28): 0.442 x 1.20 with the build that pays. Rules 100 census (2026-10-28): 0.367 x 1.03 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.388 x 0.97 with the Flurry. Rules 98 census (2026-10-27): 0.400 x 0.90 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.404 x 1.10 with Triples. Rules 95 census (2026-10-26): 0.371 x 0.88 with Element pairs. Rules 94 census (2026-10-25): 0.463 x 1.25 with the match rules. Rules 92 census (2026-10-25): 0.442 x 1.24 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.433 x 1.09 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.396 x 0.84 after each run took its own Gate. Rules 89 census (2026-10-24): 0.408 x 1.06 after the verb staircase. Rules 88 census (2026-10-24): 0.421 x 1.12 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.383 x 1.08 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.421 x 0.99 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.408 x 1.02 after the Spiral reseed. Rules 84 census (2026-10-22): 0.404 x 1.00 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.442 x 1.09 after the Reprise reseed. Rules 82 census (2026-10-22): 0.463 x 1.24 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.467 x 1.22 after the Keeper reseed. Rules 80 census (2026-10-21): 0.404 x 0.99 after the Masks reseed. Rules 79 census (2026-10-21): 0.429 x 1.16 after the Carve reseed. Rules 78 census (2026-10-21): 0.425 x 0.99 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.454 x 1.21 after the evolutions reseed. Rules 76 census (2026-10-21): 0.396 x 1.04 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.500 x 1.20 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.421 x 1.00 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.429 x 0.98 after the miss bank reseed. Rules 72 census (2026-10-20): 0.396 x 1.07 after the Layers reseed. Rules 71 census (2026-10-20): 0.417 x 1.02 after the Fold reseed. Rules 70 census (2026-10-20): 0.408 x 1.04 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.379 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.417 x 0.99 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.408 x 1.02 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.408 x 1.06 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.404 x 1.02 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.404 x 1.03 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.400 x 1.07. Rules 63 census (2026-10-09): 0.408 x 1.17 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.421 x 1.16 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.479 x 1.25 after the rules-version reseed. Rules 55 census (2026-10-03): 0.421 x 1.05 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.438 x 1.19 after the elemental cast rules and deal reseed. Heat perks census (2026-09-30): 0.412 x 1.10, with the combo’s afterglow and wider pop on the reference player’s hot floors. Heat perks (2026-09-30). Until now the combo heat was presentation only, and the combo study said so on purpose. The owner overrode it: the hot player gets a different board, the way NBA Jam, Peggle and the pool tables do it. From Hot every match lights face-down cards beside it until the next flip (one, two at Blazing, three from Inferno - the lantern on a shorter wick); from Blazing a break may take one pair over its rung cap; from Inferno the first wave walks a step further. Measured first (yarn sim:pop-share, perfect player): matched share of a floor 0.38 before the perks, 0.34 with them, biggest break 0.34 to 0.38 of the board; a second pair at Legendary read 0.33 and 0.41 and was cut. The heat carried into the turn is what counts. No perk touches the miss bank: a run stays as punishing at Legendary as at cold, so the combo has more to lose for having burned. Counted by matches resolved with any perk on; the reference player never misses, so the census reads it on most floors past the first.'
    },
    census: { counters: ['heatPerkTurns'] },
    hall: { rooms: ['heat-afterglow', 'heat-pop'] },
    codex: {
        topic: {
            list: 'scoring',
            entry: {
                id: 'sys_combo_heat_perks',
                title: tr.s('Heat: what a hot combo changes'),
                description:
                    tr.s('Your **combo** carries from floor to floor until a miss, and past **Warm** (3) it gets hot: **Hot** at 6, **Blazing** at 10, **Inferno** at 16, **Legendary** at 25, and an **ascension** every 25 after. Heat changes the board, not just the room. **Afterglow**: from Hot, every match lights face-down cards touching it until your next flip - **one** at Hot, **two** at Blazing, **three** from Inferno - nothing spent, not a peek. **The wider pop**: from Blazing a break may take **one pair more** than its rung allows. **The longer reach**: from Inferno the first wave walks **a step further** along the clump. The heat you carry **into** a turn is what counts, and it buys **no misses**: a miss at any heat ends the combo and costs the bank the same.')
            }
        }
    }
});
