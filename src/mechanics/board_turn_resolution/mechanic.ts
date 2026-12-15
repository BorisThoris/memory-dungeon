import { defineMechanic } from '../define';

/**
 * Typed Board Turn Resolution: single command match mismatch gambit and pair floor clear transition.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'core.board_turn_resolution',
    node: {
        label: 'Typed Board Turn Resolution',
        kind: 'core',
        role: 'single_command_match_mismatch_gambit_and_pair_floor_clear_transition',
        evidence: [
            'src/shared/board-turn-transition.ts',
            'src/shared/floor-clear-transition.ts',
            'src/shared/gameplay-effect-transition.ts',
            'src/shared/gameplay-core-contracts.ts',
            'src/shared/gameplay-core.ts',
            'src/shared/gameplay-core-adapters.ts',
            'src/shared/game.ts'
        ],
        reads: [
            'flippedTileIds',
            'tileStates',
            'pairKeys',
            'tileTraitKind',
            'findableKind',
            'wildMatchesRemaining',
            'encorePairKeys',
            'runStatus'
        ],
        writes: ['tileStates', 'matchedPairs', 'score', 'tries', 'gameplayCommands', 'gameplayEvents'],
        enables: ['objective.floor_clear', 'simulation.gameplay_replay', 'persistence.run_summary'],
        blocks: [],
        softlockGuards: [
            'strict-command-schema',
            'exactly-two-or-three-flips',
            'deterministic-event-sequence',
            'atomic-pair-floor-clear',
            'single-outer-command-journal',
            'explicit-exit-destroy-finalizer-boundary'
        ],
        tests: [
            'src/shared/gameplay-core.test.ts',
            'src/shared/game.test.ts',
            'src/shared/gameplay-effect-transition.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.gameplay_commands',
            target: 'core.board_turn_resolution',
            kind: 'triggers',
            label: 'submits one strict delayed turn command'
        },
        {
            source: 'core.board_turn_resolution',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'projects source feedback from one ordered event envelope'
        }
    ],
    ledger: {
        counter: 'matchResolutions',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 127 census (2026-12-15): 1.000 x 8.56 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 1.000 x 8.62 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 1.000 x 8.53 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 1.000 x 8.54 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 1.000 x 8.55 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 1.000 x 8.57 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 1.000 x 8.62 with the loom relics built and held back. Rules 120 census (2026-12-09): 1.000 x 8.47 with the workshop relics. Rules 119 census (2026-12-09): 1.000 x 8.55 with the kindling relics. Rules 118 census (2026-12-09): 1.000 x 8.43 with the second wayfinding relics. Rules 117 census (2026-12-08): 1.000 x 8.47 with the wayfinding relics. Rules 116 census (2026-11-30): 1.000 x 8.62 with one upgrade path. Rules 115 census (2026-11-30): 1.000 x 8.49 with the trait charges. Rules 114 census (2026-11-29): 1.000 x 8.63 with the relic pool seam. Rules 113 census (2026-11-29): 1.000 x 8.74 with the stop’s choices. Rules 112 census (2026-11-29): 1.000 x 8.50 with the streak relics. Rules 111 census (2026-11-28): 1.000 x 8.49 with scarce gold. Rules 110 census (2026-11-28): 1.000 x 8.54 with the relic rework. Rules 109 census (2026-11-27): 1.000 x 8.57 with relics that decide the run. Rules 108 census (2026-11-09): 1.000 x 8.52 with the Turncoat retired. Rules 107 census (2026-10-30): 1.000 x 8.59 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 1.000 x 8.55 with the combo that pays. Rules 105 census (2026-10-29): 1.000 x 8.57 with the crawl retired. Rules 103 census (2026-10-28): 1.000 x 8.48 with relics that awaken. Rules 102 census (2026-10-28): 1.000 x 8.56 with fusions. Rules 101 census (2026-10-28): 1.000 x 8.55 with the build that pays. Rules 100 census (2026-10-28): 1.000 x 8.65 with the stop and relics that grow. Rules 99 census (2026-10-27): 1.000 x 8.58 with the Flurry. Rules 97 census (2026-10-27): 1.000 x 8.63 with Sequences. Rules 95 census (2026-10-26): 1.000 x 8.60 with Element pairs. Rules 94 census (2026-10-25): 1.000 x 8.63 with the match rules. Rules 93 census (2026-10-25): 1.000 x 8.58 on the forty-floor Descent. Rules 92 census (2026-10-25): 1.000 x 8.42 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 1.000 x 8.39 after the Hold release learned to burst. Rules 90 census (2026-10-24): 1.000 x 8.47 after each run took its own Gate. Rules 89 census (2026-10-24): 1.000 x 8.57 after the verb staircase. Rules 88 census (2026-10-24): 1.000 x 8.54 after the meteor-wall reseed. Rules 87 census (2026-10-23): 1.000 x 8.45 after the Dread-spends reseed. Rules 86 census (2026-10-22): 1.000 x 8.34 after the learned-rule reseed. Rules 85 census (2026-10-22): 1.000 x 8.45 after the Spiral reseed. Rules 84 census (2026-10-22): 1.000 x 8.46 after the Sleepers reseed. Rules 83 census (2026-10-22): 1.000 x 8.49 after the Reprise reseed. Rules 82 census (2026-10-22): 1.000 x 8.52 after the Cartographer reseed. Rules 81 census (2026-10-22): 1.000 x 8.55 after the Keeper reseed. Rules 79 census (2026-10-21): 1.000 x 8.47 after the Carve reseed. Rules 78 census (2026-10-21): 1.000 x 8.34 after the complete Warden reseed. Rules 77 census (2026-10-21): 1.000 x 8.56 after the evolutions reseed. Rules 76 census (2026-10-21): 1.000 x 8.47 after the relic-slots reseed. Rules 75 census (2026-10-21): 1.000 x 8.41 after the boss-doors reseed. Rules 74 census (2026-10-21): 1.000 x 8.49 after the Layers-apart reseed. Rules 73 census (2026-10-21): 1.000 x 8.54 after the miss bank reseed. Rules 72 census (2026-10-20): 1.000 x 8.55 after the Layers reseed. Rules 71 census (2026-10-20): 1.000 x 8.41 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 1.000 x 8.49. Rules 69 census (2026-10-19): 1.000 x 8.50 after the Still Bell reseed. Rules 68 census (2026-10-18): 1.000 x 8.41 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 1.000 x 8.52 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 1.000 x 8.50 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 1.000 x 8.55 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 1.000 x 8.58 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 1.000 x 8.50. Rules 63 census (2026-10-09): 1.000 x 8.71 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 1.000 x 8.59 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 1.000 x 8.68 after the rules-version reseed. Rules 55 census (2026-10-03): 1.000 x 8.51 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 1.000 x 8.62 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 1.000 x 8.48, after a miss began ending the combo. Rules 51 census (2026-09-28): 1.000 x 8.35 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 1.000 x 8.41 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 1.000 x 8.40. Before: Re-measured 2026-09-23 after the pop was capped by rung: 1.000 x 8.43, because a floor is matched by hand now and takes twice the turns it did. Before: The census reads 1.000 x 4.80 on the reference pass: every floor resolves turns, which is the one row that would be alarming at any other value. Re-measured at Gen 213 against par as Gen 211 left it; Gen 260 took it from 4.95 to 4.80 a floor, because a narrow palette on the recovery floor clears in fewer turns. Par follows it - `parTurnsForBoard` reads the palette since Gen 259 - so this is the shorter floor rather than a looser one. Gen 263: 8.40 to 8.41 turns a floor once floor 11 began moving the cards a miss showed. The lantern hall took it to 8.43.'
    },
    census: { counters: ['matchResolutions'] },
    hall: { rooms: ['pairs', 'combo-ends-on-miss', 'miss-bank-edge'] },
    codex: { see: [{ list: 'core', topic: 'pairs' }] }
});
