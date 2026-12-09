import { defineMechanic } from '../define';

/**
 * Dread: one coefficient of floor and realm severity entered read as eight named tiers that never fall.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.dread',
    node: {
        label: 'Dread',
        kind: 'progression',
        role: 'one_coefficient_of_floor_and_realm_severity_entered_read_as_eight_named_tiers_that_never_fall',
        evidence: [
            'src/shared/dread-rules.ts',
            'src/shared/realm-rules.ts',
            'src/renderer/components/RunShell.tsx',
            'src/renderer/components/GameOverScreen.tsx'
        ],
        reads: ['realmSeverity', 'nextFloor', 'dreadRagingFloors', 'dreadWildFloors'],
        writes: ['dreadRagingFloors', 'dreadWildFloors'],
        enables: [],
        blocks: [],
        softlockGuards: ['dread-never-falls'],
        tests: [
            'src/shared/dread-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts',
            'src/renderer/components/RunShell.test.tsx'
        ]
    },
    edges: [
        {
            source: 'progression.dread',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the tier beside the floor, a bar toward the next tier named before it arrives, and the tier reached on the results'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 273,
        present: ['dreadForRun', 'dreadTier', 'DREAD_TIERS', 'countDreadFloor', 'dreadRagingFloors'],
        counter: 'deep.dreadAwake',
        note: 'Rules 118 census (2026-12-09): 0.614 x 0.61 with the second wayfinding relics. Rules 93 census (2026-10-25): 0.612 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.730 of a run’s floors. Dread (2026-10-19, DGE-003): one number, three per floor multiplied by 1.15 for every raging floor and 1.05 for every wild floor entered, read as eight named tiers from Quiet to It is coming, the next always named on the run bar before it arrives. Realm severities are seeded at each clear and a sway tip keeps the severity, so play never moves it; it never falls, and past the last tier it counts doublings. The priced composition arrives with DGE-009, whose board builder spends it, in one rules bump.'
    },
    census: { deepCounters: ['deep.dreadAwake'] },
    hall: { rooms: ['dread-stirs'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_dread' }] }
});
