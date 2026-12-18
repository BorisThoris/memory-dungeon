import { defineMechanic } from '../define';

/**
 * Seeded trials: today's descent and the weekly trial, one seed per UTC day or ISO week, each with modifiers drawn from
 * pieces a share key carries (`daily-seed.ts`, `trial-modifiers.ts`).
 *
 * Written by `yarn new:mechanic progression.seeded_trials`: this file is the only place its graph node and edges, ledger entry,
 * census answer, hall rooms and Codex copy are written (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.seeded_trials',
    node: {
        label: 'Seeded trials',
        kind: 'progression',
        role: 'one_seed_a_day_and_one_a_week_with_fixed_modifiers_the_first_attempt_counts_on_its_own_board',
        evidence: [
            'src/shared/daily-seed.ts',
            'src/shared/trial-modifiers.ts',
            'src/renderer/store/runStartState.ts',
            'src/renderer/store/runResolutionController.ts',
            'src/renderer/components/ChooseYourPathScreen.tsx',
            'src/main/steam-leaderboards.ts',
            'scripts/sim-trials.ts'
        ],
        reads: ['dailySeed', 'weeklyTrial', 'wardenOutcome', 'depth', 'startingKit'],
        writes: ['dailySeed', 'weeklyTrial'],
        enables: [],
        blocks: [],
        softlockGuards: ['every-weeks-set-measured-at-the-warden-bar', 'a-trial-opens-one-depth-past-the-ladder-at-most'],
        tests: ['src/shared/daily-seed.test.ts', 'src/shared/trial-modifiers.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'hazard.warden', target: 'progression.seeded_trials', kind: 'triggers', label: 'the counted attempt ends, the Warden felled or not, and the period keeps it' },
        { source: 'progression.seeded_trials', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the day’s modifier and the week’s set on their entries, in the run details and on the results' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 308,
        present: ['weeklyWeekKeyUtc', 'weeklyShareKey', 'weeklyLeaderboardName', 'weeklyTrialModifiers', 'dailyModifierForDateKey', 'DAILY_MODIFIERS_FROM', 'trialShareKey', 'isCountedWeeklyRun', 'weeklyTrial'],
        note: 'The endgame audit\'s largest gaps (2026-12-18, `docs/product/SEEDED_TRIALS_2026-12-18.md`): a weekly trial (one seed per ISO week, two or three modifiers from the kits, the vows, Wild and Depths 1-3) and a modifier of the day for the daily from 2026-12-19 UTC. Both reuse the daily\'s share key, first-attempt record and Steam board (`WEEKLY_<YYYYWww>_R<rules>_<set>`). Kept as `playerStats.weeklyTrial` (save policy v20). Checked by unit tests, the `seeded-trials` hall room and `yarn sim:trials` (every set of 52 weeks at the Warden bar).'
    },
    census: {
        exemption: {
            generation: 308,
            reason: 'A trial is a seed and a setup chosen before the first floor; every rule it plays is an existing one the census already counts, so there is nothing new on a floor to count. The sim and the hall room hold the trial itself.'
        }
    },
    hall: { rooms: ['seeded-trials'] },
    soak: {
        invariants: [
            'a trial or a challenge keeps its setup in play: Depth, kit, vows, Wild and its mark never change',
            'a Pin-vowed run never places more pins than its vow allows'
        ]
    },
    codex: { none: 'The Codex does not describe seeds or share keys (the daily has no topic either); each trial names its modifiers on its own entry, and every modifier has its own Codex topic already.' }
});
