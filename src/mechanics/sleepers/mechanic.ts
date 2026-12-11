import { defineMechanic } from '../define';

/**
 * Sleepers: from the abyss some pairs come back four turns after a match unless a chain of three kept them down.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.sleepers',
    node: {
        label: 'Sleepers',
        kind: 'board',
        role: 'from_the_abyss_some_pairs_come_back_four_turns_after_a_match_unless_a_chain_of_three_kept_them_down',
        evidence: [
            'src/shared/sleeper-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/floor-clear-transition.ts',
            'src/renderer/copy/oddCardBeat.ts'
        ],
        reads: ['tileStates', 'sleepingPairs', 'currentStreak', 'sleepersWokenThisFloor'],
        writes: ['tileStates', 'sleepingPairs', 'sleepersWokenThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'a-cleared-board-wakes-its-sleepers',
            'a-sleeper-wakes-face-down',
            'the-screen-never-sees-which-pair-sleeps'
        ],
        tests: [
            'src/shared/sleeper-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.sleepers',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the Sleepers line in the key while any stands or sleeps, and a Sleeper named on its face'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 287,
        present: ['dealSleepers', 'applySleeperTurn', 'wakeSleeper', 'wakeAllSleepers', 'SLEEPER_CHAIN_HOLDS'],
        counter: 'deep.sleepersWoken',
        note: 'Rules 124 (2026-12-11, the owner\u2019s ruling): a Sleeper the magpie takes back while it sleeps leaves the sleeping list, so it neither comes back at its wake turn after a pop or a dig took it nor counts as kept down (`SLEEPER_STOLEN_LEAVES_LIST_FROM`). Rules 123 census (2026-12-10): 0.125 x 0.18 with the Pendulum on the shelf. Rules 122 (2026-12-10): a Sleeper wakes free of the realm\u2019s holds (frost, snow, vines, bloom, a fuse), so a pair the magpie took back while it slept and a pop or a dig took with vines on cannot come back held alone (`SLEEPER_WAKES_CLEAN_FROM`). Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.087 x 0.13 with the loom relics built and held back. Rules 119 census (2026-12-09): 0.125 x 0.19 with the kindling relics. Rules 116 census (2026-11-30): 0.107 x 0.14 with one upgrade path. Rules 114 census (2026-11-29): 0.141 x 0.20 with the relic pool seam. Rules 111 census (2026-11-28): 0.109 x 0.16 with scarce gold. Rules 107 census (2026-10-30): 0.114 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.118 with relics that awaken. Rules 102 census (2026-10-28): 0.096 with fusions. Rules 101 census (2026-10-28): 0.132 with the build that pays. Rules 100 census (2026-10-28): 0.121 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.120 with the Flurry. Rules 98 census (2026-10-27): 0.138 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.154 with Sequences. Rules 96 census (2026-10-26): 0.123 with Triples. Rules 95 census (2026-10-26): 0.143 with Element pairs. Rules 94 census (2026-10-25): 0.129 with the match rules. Rules 92 census (2026-10-25): 0.134 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.146 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.145 after each run took its own Gate. Rules 89 census (2026-10-24): 0.140 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.136 of a run’s floors. Rules 88 census (2026-10-24): 0.131 after the meteor-wall reseed. Sleepers (2026-10-22, DGE-020, rules 84): from the Abyss two pairs a floor (three from 51) come back face down in other cleared cells four turns after a match on a chain under three; a chain of three keeps them down. A board cleared with one asleep wakes it. Face only, never on the back (the owner\u2019s rule for face-down cards); the plan\u2019s Dread price became a floor count.'
    },
    census: { deepCounters: ['deep.sleepersWoken'] },
    hall: { rooms: [
        'sleeper-wakes',
        'gate-omens-remembered',
        'sleeper-chain',
        'feat-sleepers-kept',
        'feat-sleeper-woken',
        'sleeper-wakes-unheld',
        'magpie-stolen-sleeper',
        'magpie-stolen-sleeper-popped'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_sleepers' }] }
});
