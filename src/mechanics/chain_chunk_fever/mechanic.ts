import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Chain, Chunk and Fever: live pop chain tiered ripple and treasure spill.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.chain_chunk_fever',
    node: {
        label: 'Chain, Chunk and Fever',
        kind: 'board',
        role: 'live_pop_chain_tiered_ripple_and_treasure_spill',
        evidence: [
            'src/shared/chain-tier-rules.ts',
            'src/shared/chunk-break-rules.ts',
            'src/shared/tile-suit-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/copy/chainBeat.ts',
            'src/renderer/components/tileBoardBreakWave.ts',
            'src/renderer/components/boardGroupArcs.ts',
            'src/shared/combo-heat-rules.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['currentStreak', 'chunkPairsThisChain', 'tileStates', 'pairKeys', 'runSeed'],
        writes: [
            'tileStates',
            'matchedPairs',
            'score',
            'chunkPairsThisChain',
            'feedbackLines',
            'chunkPairsDroppedThisFloor',
            'chunkDropsThisRun',
            'bestRippleThisFloor',
            'bestRippleThisRun'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'chain-gated-no-recall-credit',
            'rating-unmoved-by-chunks',
            'floor-relative-rungs',
            'the-drop-holds-on-jobs',
            'pop-is-contact-both-halves-touch',
            'matched-pair-never-retaken',
            'halo-never-seeds-a-wave'
        ],
        tests: [
            'src/shared/chunk-break-rules.test.ts',
            'src/shared/chain-tier-rules.test.ts',
            'src/shared/tile-suit-rules.test.ts',
            'src/shared/cascade-balance-simulation.test.ts',
            'src/shared/release-checklist.test.ts',
            'src/renderer/components/RunShell.test.tsx',
            'src/renderer/components/tileBoardBreakWave.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.chain_chunk_fever',
            kind: 'consequence',
            label: 'a match at Clean or better breaks the clump around it'
        },
        {
            source: 'board.chain_chunk_fever',
            target: 'objective.floor_clear',
            kind: 'modifies',
            label: 'removes cascaded pairs toward the clear, never the exit'
        },
        {
            source: 'board.chain_chunk_fever',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'tier name, break pulse, style line, floor-clear recap'
        },
        {
            source: 'board.chain_chunk_fever',
            target: 'core.gameplay_commands',
            kind: 'triggers',
            label: 'chunk facts on the board.turn_resolved event'
        },
        {
            source: 'board.chain_chunk_fever',
            target: 'board.combo_heat_perks',
            kind: 'triggers',
            label: 'the combo\'s heat switches the perks on'
        },
        {
            source: 'board.combo_heat_perks',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'lifts the break cap from Blazing and the reach from Inferno'
        },
        {
            source: 'board.layers',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'a card that rose is face down and unknown, and the pop takes it like any other: the deepest chains are dug out from under the board'
        },
        {
            source: 'board.fold',
            target: 'board.chain_chunk_fever',
            kind: 'modifies',
            label: 'the pop walks no contact through the wall, and through the doorway only when the match stood in it'
        }
    ],
    ledger: {
        counter: 'feverBreaks',
        verdict: 'confirmed',
        generation: 261,
        // The combo pays (rules 106): the match at the ladder's multiplier, gold at its rungs.
        present: ['comboMultiplierFor', 'comboRungGold', 'COMBO_PAYS_FROM'],
        note: 'Rules 126 census (2026-12-14): 0.292 x 0.34 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.362 x 0.44 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.333 x 0.42 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.308 x 0.42 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.396 x 0.48 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.296 x 0.37 with the loom relics built and held back. Rules 118 census (2026-12-09): 0.362 x 0.46 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.333 x 0.43 with the wayfinding relics. Rules 115 census (2026-11-30): 0.400 x 0.50 with the trait charges. Rules 114 census (2026-11-29): 0.308 x 0.37 with the relic pool seam. Rules 113 census (2026-11-29): 0.321 x 0.40 with the stop’s choices. Rules 112 census (2026-11-29): 0.358 x 0.45 with the streak relics. Rules 111 census (2026-11-28): 0.342 x 0.42 with scarce gold. Rules 110 census (2026-11-28): 0.325 x 0.40 with the relic rework. Rules 109 census (2026-11-27): 0.329 x 0.40 with relics that decide the run. Rules 108 census (2026-11-09): 0.350 x 0.41 with the Turncoat retired. Rules 107 census (2026-10-30): 0.292 x 0.38 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.346 x 0.41 with the combo that pays. Rules 105 census (2026-10-29): 0.296 x 0.35 with the crawl retired. Rules 103 census (2026-10-28): 0.421 x 0.52 with relics that awaken. Rules 102 census (2026-10-28): 0.362 x 0.45 with fusions. Rules 100 census (2026-10-28): 0.317 x 0.42 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.292 x 0.34 with the Flurry. Rules 98 census (2026-10-27): 0.263 x 0.32 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.313 x 0.39 with Sequences. Rules 96 census (2026-10-26): 0.321 x 0.41 with Triples. Rules 95 census (2026-10-26): 0.275 x 0.35 with Element pairs. Rules 94 census (2026-10-25): 0.354 x 0.45 with the match rules. Rules 93 census (2026-10-25): 0.313 x 0.41 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.375 x 0.47 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.342 x 0.43 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.308 x 0.38 after each run took its own Gate. Rules 89 census (2026-10-24): 0.346 x 0.44 after the verb staircase. Rules 88 census (2026-10-24): 0.333 x 0.41 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.329 x 0.43 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.379 x 0.48 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.329 x 0.42 after the Spiral reseed. Rules 84 census (2026-10-22): 0.346 x 0.41 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.308 x 0.40 after the Reprise reseed. Rules 82 census (2026-10-22): 0.362 x 0.47 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.338 x 0.41 after the Keeper reseed. Rules 80 census (2026-10-21): 0.321 x 0.40 after the Masks reseed. Rules 79 census (2026-10-21): 0.346 x 0.46 after the Carve reseed. Rules 78 census (2026-10-21): 0.367 x 0.45 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.342 x 0.44 after the evolutions reseed. Rules 76 census (2026-10-21): 0.300 x 0.39 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.379 x 0.45 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.325 x 0.39 after the Layers-apart reseed. Rules 71 census (2026-10-20): 0.317 x 0.40 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 0.287. Rules 69 census (2026-10-19): 0.283 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.342 x 0.42 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.300 x 0.36 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.271 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.321 x 0.39 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.313 x 0.38 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.358 x 0.43. Rules 63 census (2026-10-09): 0.304 x 0.39 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.329 x 0.43 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.346 x 0.44 after the rules-version reseed. Rules 55 census (2026-10-03): 0.308 x 0.38 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.358 x 0.44 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.321 x 0.42, because a miss now ends the combo instead of halving it, so the ladder climbs again from zero after every miss; the combo crosses floors whole but the ladder still takes one link. Rules 51 census (2026-09-28): 0.350 x 0.45 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.333 x 0.39 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.371 x 0.46. On 2026-09-23, after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.383 x 0.47, Fever lands on more floors because momentum is matches now and a floor has twice as many. Before: Ladder re-measured at none 1.63 / clean 2.40 / sharp 6.12 / fever 7.70 pairs per match, and the multiplier climbs strictly at every rung. Fever itself lands on 0.217 of floors, which is the top of the ladder being reachable rather than decorative. sim:cascade and sim:pop both hold their bands. Gen 260 moved both numbers: giving the recovery floor a two-suit deal put four more floors a cycle on the narrow palette, where one suit sits in bigger clumps - so a break takes more pairs and a floor ends sooner, which is fewer floors reaching the top rung and a larger break when one does. The meter follows it; CHAIN_RUNG_PAIRS says eight pairs at Fever now. Gen 262 also stopped the stairs wiping the chain: a floor clear is the first link of the next floor’s chain (`chain-carryover-rules.ts`), one link and no tier, because capping the carry one under Sharp ended five of the curve’s floors in under two turns. Gen 263 re-measured it from 0.392 x 0.47 when floor 11 traded a flat score tax for skittish cards. Gen 263 re-measured it from 0.388 x 0.47 when floor 10 became the lantern hall.'
    },
    census: { counters: ['chunkBreaks', 'chunkPairsDropped', 'feverBreaks'] },
    hall: { rooms: [
        'clean-pop',
        'fever-bridge',
        'cash-in',
        'combo-carries',
        'combo-pays',
        'combo-ends-on-miss',
        'chain-earns-miss',
        'severance-drop',
        'endless-rent-paid',
        'layers-pop-risen',
        'fold-cross',
        'sleeper-chain',
        'hold-release',
        'combo-income',
        'frenzy-dial-combo',
        'gamblers-purse-loss',
        'gamblers-purse-win',
        'hot-streak',
        'blood-price',
        'heat-pop',
        'zone',
        'n-back',
        'colossus-fever',
        'feat-sleepers-kept',
        'feat-endless-floor'
    ] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'chain_chunk_fever',
                title: tr.s('Chain, chunk and Fever'),
                description:
                    tr.s('**On a realm floor - every floor of a run - a match takes its own pair and nothing else. What pops is the reaction** (see **Resonance and reactions**): match one element twice, then another, and the reaction bursts the nearest pairs of both, as many of each as its potency. The rungs below still multiply what a burst pays and still climb with every pair it takes; the contact rule that follows is the old pop, which a floor outside any realm still plays by. ') +
                    tr.s('A match on its own just matches. Build a chain of three (Clean) and matches start to **pop**: a same-suit pair the two tiles you matched are touching breaks away with them. ') +
                    tr.s('A pop only ever takes what it is touching - a pair goes when the wave holds **both** halves, and nothing is ever taken across a gap - and it is capped by the rung: up to one extra pair at Clean, two at Sharp, four at Fever, nearest first. These are extra pairs beyond the pair you matched, and the layout decides how many are in reach. A **breather** allows one extra pair at every rung, including before Clean. ') +
                    tr.s('Sharp, a little over half the floor\'s pairs of momentum and four at least, runs the reaction one wave on from where the pop stopped. ') +
                    tr.s('Fever, three quarters and seven at least, runs it three waves and lets it **bridge** into the one clump its cards were touching, whatever that suit is. Every pair a break takes adds to the chain\'s momentum. ') +
                    tr.s('Treasure inside a break spills and pays as if you had matched it. Each popped pair starts at **60% of a base match\'s score**, then the break multiplies by its tier (Clean ×2, Sharp ×4, Fever ×8) and ripple (×1.75 for a second wave, up to ×6). **The combo pays:** the pair you matched is paid at the same multiplier, so the ×N beside the combo is what every match is worth - ×1 Lone, ×2 Clean, ×4 Sharp, ×8 Fever, and past Fever one more for every three links, without end. Each step the multiplier climbs drops a coin into the purse, so a long streak buys the store’s items. A miss drops it all back to ×1. Broken pairs give no recall credit - memory still pays best - but they ') +
                    tr.s('clear the floor faster, and a longer ripple pays more. A miss ends the chain and puts the fire out. ') +
                    tr.s('A suit that can no longer pop - no two of its pairs within reach of each other - loses its last pair on its own: that is the drop, and it happens at any chain, so the last pair of a suit is never a pair you have to grind out. ') +
                    tr.s('A break with a shape gets a name on the run line: a ripple that ran on, a drop, a long clump, a bridge into the suit next door, a treasure spill, a clean sweep of a suit. ') +
                    tr.s('Clear the floor with momentum still standing and the floor-end bonus multiplies with the tier: 1.5x at Clean, 2.5x at Sharp, 5x at Fever - Extreme Fever. Never the rating. ') +
                    tr.s('Your **combo carries from floor to floor until you miss** - the chain, its tier, its cascade and early-start momentum, all of it. A floor cleared at Fever opens the next one at Fever, and the only thing that ends it is a miss. ') +
                    tr.s('Past Fever the combo keeps heating: **Warm** from 3, **Hot** from 6, **Blazing** from 10, **Inferno** from 16, **Legendary** from 25. The heat changes nothing a rule reads - the rungs still decide what a break takes - but the whole game answers it: flames climb the chain rail, the combo number burns, embers rise off the cards, the torches and the ring go wild, lightning through every pop forks and thickens, and the edges of the screen glow in the stage\'s colour. ') +
                    tr.s('Every run has a **temper**, rolled from its seed: most burn **Ember**; some run **Frost**, and the combo goes cold instead - Chill, Cold, Frozen, Glacial, Absolute Zero - with snow drifting down off the cards; some run **Storm**. One run in fifty is **Prismatic**, the rare one: every colour at once, and its stamps say so. The temper changes nothing a rule reads, and on a floor in a realm the heat burns in the realm\u2019s own element instead - frost, ember, storm, tide or grove. A combo of fifty, and of every hundred, gets a stamp of its own.')
            }
        }
    }
});
