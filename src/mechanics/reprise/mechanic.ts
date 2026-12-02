import { defineMechanic } from '../define';

/**
 * Reprise: once a floor from the abyss the last three turns pay again matches score and link misses cost.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.reprise',
    node: {
        label: 'Reprise',
        kind: 'power',
        role: 'once_a_floor_from_the_abyss_the_last_three_turns_pay_again_matches_score_and_link_misses_cost',
        evidence: [
            'src/shared/reprise-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/miss-bank.ts',
            'src/renderer/store/useAppStore.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['repriseTurns', 'repriseUsedThisFloor', 'totalScore'],
        writes: ['repriseTurns', 'repriseUsedThisFloor', 'totalScore'],
        enables: [],
        blocks: [],
        softlockGuards: ['reprise-costs-no-turn', 'reprise-once-a-floor', 'a-replayed-miss-charges-the-bank'],
        tests: [
            'src/shared/reprise-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'power.reprise',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the Reprise tool, its badge the matches it would pay again, and why it waits'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 286,
        present: ['canReprise', 'recordRepriseTurn', 'repriseTurnsFor', 'verbReached'],
        counter: 'deep.reprises',
        note: 'Rules 114 census (2026-11-29): 0.826 with the relic pool seam. Rules 96 census (2026-10-26): 0.824 with Triples. Rules 94 census (2026-10-25): 0.826 with the match rules. Rules 93 census (2026-10-25): 0.822 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.848 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.846 after the Hold release learned to burst. Rules 89 census (2026-10-24): 0.847 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.394 of a run’s floors. Reprise (2026-10-22, DGE-019, rules 83): from the Abyss, once a floor, the last three turns pay again in order - each match its score and a chain link, each miss its miss and the chain. No card moves, no turn counts. The owner chose replaying outcomes over cells or cards. The Echo Chamber evolution replays five and is live.'
    },
    census: { deepCounters: ['deep.reprises'] },
    hall: { rooms: ['reprise-pays', 'reprise-miss', 'feat-five-reprises', 'feat-first-reprise'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_reprise' }] }
});
