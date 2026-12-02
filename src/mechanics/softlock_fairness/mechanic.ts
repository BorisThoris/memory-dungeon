import { defineMechanic } from '../define';

/**
 * Softlock Fairness: invariant gate.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'safety.softlock_fairness',
    node: {
        label: 'Softlock Fairness',
        kind: 'safety',
        role: 'invariant_gate',
        evidence: [
            'src/shared/board-inspection.ts',
            'src/shared/softlock-fairness.test.ts',
            'src/shared/softlock-generator-contract.ts'
        ],
        reads: ['tileStates', 'tileTraitKind'],
        writes: ['fairnessReport', 'repairPlan'],
        enables: ['objective.floor_clear'],
        blocks: ['invalid_generation'],
        softlockGuards: ['inspectBoardFairness'],
        tests: ['src/shared/softlock-fairness.test.ts', 'src/shared/softlock-generator-contract.test.ts']
    },
    edges: [
        {
            source: 'safety.softlock_fairness',
            target: 'objective.floor_clear',
            kind: 'guarded_by',
            label: 'completion route'
        },
        {
            source: 'simulation.build_evaluation',
            target: 'safety.softlock_fairness',
            kind: 'guarded_by',
            label: 'keeps per-seed survival within profile bounds'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['runSoftlockSeedGate'],
        note: 'A guarantee rather than an occurrence, so its gate is the softlock seed sweep - 0 issue floors across the endless health check - not an occupancy row. Re-run at Gen 261 against the par Gens 220 and 259 set and the palette Gen 260 dealt: 430 of 430 playable floors and 0 fairness issues on every seed in the sweep, which is the first time this has been checked since par stopped being one rate for every palette.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'A guarantee rather than an occurrence: a counter would read zero on a healthy game and zero on a broken one. Its gate is the softlock seed sweep, which proves it never fails.'
        }
    },
    hall: { rooms: [
        'wild-run',
        'realm-overgrowth',
        'realm-snare',
        'element-frost',
        'element-grove',
        'element-blocks'
    ] },
    codex: { none: 'Softlock fairness is a guarantee the generator and the gates keep; nothing about it is for the player to learn.' }
});
