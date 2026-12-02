import { defineMechanic } from '../define';

/**
 * The Spiral: two abyss floors survived to par a cleared outer ring seals and fresh pairs are dealt inside.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.spiral',
    node: {
        label: 'The Spiral',
        kind: 'board',
        role: 'two_abyss_floors_survived_to_par_a_cleared_outer_ring_seals_and_fresh_pairs_are_dealt_inside',
        evidence: [
            'src/shared/spiral-rules.ts',
            'src/shared/floor-mutator-schedule.ts',
            'src/shared/floor-clear-transition.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['tileStates', 'turnsThisFloor', 'spiralSurvived', 'spiralRingsSealedThisFloor'],
        writes: ['tileStates', 'spiralSurvived', 'spiralRingsSealedThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'a-spiral-ends-at-par',
            'the-last-ring-ends-the-floor',
            'nothing-is-dealt-into-a-sealed-cell'
        ],
        tests: [
            'src/shared/spiral-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.spiral',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'Survive N turns with the turns played, on the board crown'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 288,
        present: ['sealSpiralRings', 'applySpiralTurn', 'spiralHolds', 'spiral_hall', 'SPIRAL_DESCENT_FLOORS'],
        counter: 'deep.spiralRings',
        note: 'Rules 114 census (2026-11-29): 0.036 x 0.06 with the relic pool seam. Rules 110 census (2026-11-28): 0.043 x 0.07 with the relic rework. Rules 100 census (2026-10-28): 0.034 with the stop and relics that grow. Rules 97 census (2026-10-27): 0.038 with Sequences. Rules 96 census (2026-10-26): 0.040 with Triples. Rules 94 census (2026-10-25): 0.036 with the match rules. Rules 93 census (2026-10-25): 0.042 on the forty-floor Descent. Rules 91 census (2026-10-25): 0.028 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.027 after each run took its own Gate. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.030 of a run’s floors. Rules 88 census (2026-10-24): 0.032 after the meteor-wall reseed. The Spiral (2026-10-22, DGE-021, rules 85): floors 44 and 56 are survived, not cleared. A cleared live ring (outside in, \u0060boardRings\u0060) seals, and fresh pairs are dealt into the cleared cells inside it; the floor ends at par or with the last ring. Sealed cells take nothing: the void spew and the Sleepers skip them. A sealed ring is a slab of stone on the board (SpiralSeals.tsx, DGE-030).'
    },
    census: { deepCounters: ['deep.spiralRings'] },
    hall: { rooms: ['spiral-ring', 'spiral-par', 'feat-spiral-survived', 'feat-spiral-two-rings'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_spiral' }] }
});
