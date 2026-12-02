import { defineMechanic } from '../define';

/**
 * Meteor Charge Inventory: area strike resource.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.meteor_charge',
    node: {
        label: 'Meteor Charge Inventory',
        kind: 'inventory',
        role: 'area_strike_resource',
        evidence: [
            'src/shared/run-inventory.ts',
            'src/shared/meteor-rules.ts',
            'src/renderer/components/MeteorStrike.tsx',
            'src/renderer/components/itemEffects.ts'
        ],
        reads: ['meteorCharges', 'tileStates'],
        writes: ['meteorCharges', 'tileStates'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'non-negative-counter',
            'takes-whole-pairs-only',
            'realm-guard-frees-holds-that-leave-no-pair'
        ],
        tests: ['src/shared/run-inventory.test.ts', 'src/renderer/components/itemEffects.test.ts']
    },
    edges: [
        {
            source: 'inventory.meteor_charge',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the meteor tool\'s count, the strike, its shockwaves, shake and sound'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 268,
        present: ['callMeteor', 'canAimMeteor', 'meteor_charge', 'METEOR_IMPACT_DELAY_SECONDS'],
        note: 'The meteor (2026-10-08): the owner asked for actual effects on meteors and bombs. A strike now lands with two shockwaves, a crater of fire, thrown molten shards and dust, the largest trauma pulse an item adds (0.85, shake scaled by the Screen shake setting), and a CC0 impact under its own falling whistle, timed to the strike shader.'
    },
    census: {
        exemption: {
            generation: 268,
            reason: 'The census players never spend a meteor, which is aimed by the player. Its strike is covered by the meteor rules and the item-effects tests, which check the impact recipe, its timing and its trauma.'
        }
    },
    hall: { rooms: ['meteor-strike', 'meteor-shard'] },
    codex: { none: 'The Codex has no entry for the meteor: its findables entry names only the score glint.' }
});
