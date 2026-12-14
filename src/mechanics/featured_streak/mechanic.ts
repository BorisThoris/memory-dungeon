import { defineMechanic } from '../define';

/**
 * Featured Objective Streak: featured objective streak bonus.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'objective.featured_streak',
    node: {
        label: 'Featured Objective Streak',
        kind: 'objective',
        role: 'featured_objective_streak_bonus',
        evidence: ['src/shared/secondary-objective-rules.ts', 'src/shared/game.ts'],
        reads: ['featuredObjectiveCompleted', 'featuredObjectiveStreak'],
        writes: ['featuredObjectiveStreak'],
        enables: [],
        blocks: [],
        softlockGuards: ['miss-decays-streak', 'capped-streak-bonus', 'loss-floor-does-not-increase-streak'],
        tests: ['src/shared/secondary-objective-rules.test.ts', 'src/shared/game.test.ts']
    },
    edges: [
        {
            source: 'objective.featured_streak',
            target: 'objective.floor_clear',
            kind: 'gates',
            label: 'resolves streak bonus at floor clear'
        },
        {
            source: 'objective.featured_streak',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows retained streak'
        },
        {
            source: 'core.gameplay_commands',
            target: 'objective.featured_streak',
            kind: 'triggers',
            label: 'resolves featured streak inside the typed floor clear'
        }
    ],
    ledger: {
        counter: 'featuredStreak',
        verdict: 'changed',
        generation: 262,
        gone: ['no shuffle, swap, or destroy'],
        note: 'Rules 127 census (2026-12-15): 0.648 x 0.65 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 124 census (2026-12-11): 0.657 x 0.66 with the stolen Sleeper\u2019s rule. Rules 117 census (2026-12-08): 0.658 x 0.66 with the wayfinding relics. Rules 114 census (2026-11-29): 0.651 x 0.65 with the relic pool seam. Rules 110 census (2026-11-28): 0.655 x 0.66 with the relic rework. Rules 109 census (2026-11-27): 0.650 x 0.65 with relics that decide the run. Rules 107 census (2026-10-30): 0.656 x 0.66 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.646 x 0.65 with relics that awaken. Rules 102 census (2026-10-28): 0.649 x 0.65 with fusions. Rules 101 census (2026-10-28): 0.647 x 0.65 with the build that pays. Rules 100 census (2026-10-28): 0.645 x 0.65 with the stop and relics that grow. Rules 97 census (2026-10-27): 0.661 x 0.66 with Sequences. Rules 96 census (2026-10-26): 0.651 x 0.65 with Triples. Rules 95 census (2026-10-26): 0.652 x 0.65 with Element pairs. Rules 94 census (2026-10-25): 0.654 x 0.65 with the match rules. Rules 93 census (2026-10-25): 0.653 x 0.65 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.668 x 0.67 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.675 x 0.68 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.670 x 0.67 after each run took its own Gate. Rules 83 census (2026-10-22): 0.685 x 0.69 after the Reprise reseed. Rules 82 census (2026-10-22): 0.677 x 0.68 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.683 x 0.68 after the Keeper reseed. Rules 77 census (2026-10-21): 0.681 x 0.68 after the evolutions reseed. Rules 72 census (2026-10-20): 0.682 x 0.68 after the Layers reseed. Rules 70 census (2026-10-20): 0.684 x 0.68 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.673. Rules 69 census (2026-10-19): 0.676 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.686 x 0.69 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.674 x 0.67 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.680 x 0.68 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.679 x 0.68 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.690 x 0.69 over the forty-run census (960 floors). Rules 65 census (2026-10-15): 0.700 x 0.70 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.692 x 0.69. Rules 62 census (2026-10-07): 0.787 x 0.79 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.792 x 0.79 after the rules-version reseed. Rules 55 census (2026-10-03): 0.792 x 0.79 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.808 x 0.81 after the elemental cast rules and deal reseed. Ladder carry census (2026-09-29): 0.817 x 0.82, once the whole chain ladder began crossing floors. Combo carry census (2026-09-29): 0.771 x 0.77, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.792 x 0.79 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.779 x 0.78 after the seeded opening and rules-version reseed. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.813 x 0.81, within-par reads the re-derived par. Before: The scholar-style objective told the player "no shuffle, swap, or destroy" while its rule watched one field that covers swap too, so only the dead third was cut; Gen 213 found the same phrasing describing the Scholar preset and cut it there. Gen 216 finally counted the thing: 0.821 of a run’s floors clear their featured objective, and every floor carries one. Gen 259 moved it from 0.829: the within-par objective now reads the palette its floor was dealt, so on the third of floors held to two suits it is a target rather than a formality. Its census exemption had said it needed the run-level census, which shipped at Gen 207 - the line went on excusing the mechanic for eight generations after its own stated blocker was gone. Gen 262 re-measured it from 0.808 x 0.81 once the chain began carrying one link across the stairs: floors open one match nearer Clean and end a little sooner.'
    },
    census: { counters: ['featuredStreak'] },
    hall: { rooms: ['featured-streak-miss', 'featured-streak'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_floor_schedule_and_featured_objective' }] }
});
