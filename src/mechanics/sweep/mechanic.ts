import { defineMechanic } from '../define';

/**
 * Sweep: bought trait pair thinning resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.sweep',
    node: {
        label: 'Sweep',
        kind: 'power',
        role: 'bought_trait_pair_thinning_resource',
        evidence: [
            'src/shared/trait-charge-rules.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/components/runShellToolCatalog.ts'
        ],
        reads: [
            'sweepCharges',
            'sweepsThisFloor',
            'tileTraitKind',
            'sightedTileIds',
            'tileStates',
            'pairKeys',
            'runStatus'
        ],
        writes: [
            'sweepCharges',
            'sweepsThisFloor',
            'tileStates',
            'matchedPairs',
            'gameplayCommands',
            'gameplayEvents'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [],
        tests: [
            'src/shared/trait-charge-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.store_stop',
            target: 'power.sweep',
            kind: 'grants',
            label: 'sweeps are bought'
        },
        {
            source: 'power.sweep',
            target: 'objective.floor_clear',
            kind: 'enables',
            label: 'takes a face-down pair of a named trait, never the last one'
        },
        {
            source: 'power.sweep',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'sweep tool and charges in the dock'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 294,
        // The trait charges (rules 115, `trait-charge-rules.ts`).
        present: ['TRAIT_CHARGES_FROM', 'sweepBlocked', 'sweepTargetPair', 'applySweep', 'takePairOffBoard', 'sweepCharges'],
        note: 'Rules 115 (2026-11-30, ST-5): the stop sells a Sweep beside the bomb, priced like it and dearer each time. Spent on the board, it names a trait by a card picked through the dock, and one face-down pair carrying that trait leaves the bomb’s way: no turn, miss or score, never the floor’s last pair, and greyed with the reason when no pair can go. The pair is drawn from the seed among those the player has not turned a card of. The soak holds every sweep to one charge and one pair of its trait.'
    },
    census: {
        exemption: {
            generation: 294,
            reason: 'Sweeps are only bought at the store and the census players never shop. The whole-run soak buys and spends them and requires both, and the sweep, sweep-last-pair and sweep-no-pair hall rooms walk the pick and the guards.'
        }
    },
    hall: { rooms: ['sweep', 'sweep-last-pair', 'sweep-no-pair', 'stop-trait-charges'] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
