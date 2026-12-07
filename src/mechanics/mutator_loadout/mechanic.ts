import { defineMechanic } from '../define';

/**
 * Mutator Loadout Projection: floor pressure projection.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.mutator_loadout',
    node: {
        label: 'Mutator Loadout Projection',
        kind: 'inventory',
        role: 'floor_pressure_projection',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/mutators.ts',
            'src/shared/floor-mutator-schedule.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['activeMutators', 'gameMode', 'runSeed', 'nextFloor'],
        writes: [],
        enables: ['phase.memorize', 'progression.run_flow'],
        blocks: [],
        softlockGuards: [
            'read-only-projection',
            'active-floor-lock',
            'deterministic-floor-schedule',
            'next-floor-replacement-only'
        ],
        tests: [
            'src/shared/run-inventory.test.ts',
            'src/shared/mutators.test.ts',
            'src/shared/floor-mutator-schedule.test.ts',
            'src/shared/game.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.run_setup',
            target: 'inventory.mutator_loadout',
            kind: 'grants',
            label: 'selects mode daily or scheduled opening pressure'
        },
        {
            source: 'progression.run_flow',
            target: 'inventory.mutator_loadout',
            kind: 'modifies',
            label: 'replaces pressure only at the deterministic floor boundary'
        },
        {
            source: 'inventory.mutator_loadout',
            target: 'phase.memorize',
            kind: 'modifies',
            label: 'projects timing mutators into the study window'
        },
        {
            source: 'inventory.mutator_loadout',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows current floor pressure chips'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['score_parasite'],
        present: ['MUTATOR_IDS'],
        note: 'Exempt from the census as a pre-floor choice, but its documentation still listed a mutator removed in Gen 183. The document now lists the ten in the id list and says why the eleventh went. Gen 209 went further and made every one of the ten prove it changes the game, so the loadout is covered by measurement as well as by inventory.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'Not a run setup - the schedule hands a different mutator to every floor - but a per-floor selection rather than an event, and the census counts what accumulates within a floor. Its accountability is the mutator-effect audit, which presses all ten and requires each to move a channel a player could notice.'
        }
    },
    hall: { rooms: ['next-floor', 'short-memorize', 'dense-pickups'] },
    codex: { see: [{ list: 'core', topic: 'mutators' }] }
});
