import { defineMechanic } from '../define';

/**
 * Gambit Token: per floor third flip resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.gambit_token',
    node: {
        label: 'Gambit Token',
        kind: 'inventory',
        role: 'per_floor_third_flip_resource',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/run-creation-rules.ts',
            'src/shared/next-floor-run-state-rules.ts',
            'src/shared/flip-tile-transition.ts'
        ],
        reads: ['gambitAvailableThisFloor', 'gambitThirdFlipUsed'],
        writes: ['gambitAvailableThisFloor', 'gambitThirdFlipUsed'],
        enables: ['power.gambit'],
        blocks: [],
        softlockGuards: ['one-per-floor', 'rearmed-at-floor-start', 'non-stackable-token'],
        tests: [
            'src/shared/run-inventory.test.ts',
            'src/shared/game.test.ts',
            'src/shared/next-floor-run-state-rules.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.run_flow',
            target: 'inventory.gambit_token',
            kind: 'grants',
            label: 'rearms one Gambit token at run and floor start'
        },
        {
            source: 'inventory.gambit_token',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows whether the floor rescue remains'
        }
    ],
    ledger: {
        verdict: 'confirmed',
        generation: 261,
        present: ['gambitAvailableThisFloor', 'gambitThirdFlipUsed'],
        note: 'A per-floor flag rather than a tally, read through the census as 0 or 1, because the gambit either happened on a floor or did not. Two fields carry it - whether the window is open and whether the flip was taken - and both are still written by the floor transition.'
    },
    census: { counters: ['gambit'] },
    hall: { rooms: ['gambit'] },
    codex: { see: [{ list: 'power', topic: 'power_gambit' }] }
});
