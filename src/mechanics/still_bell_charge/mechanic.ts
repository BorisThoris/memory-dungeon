import { defineMechanic } from '../define';

/**
 * Still Bell Charge Inventory: free the realm holds and take its answer.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.still_bell_charge',
    node: {
        label: 'Still Bell Charge Inventory',
        kind: 'inventory',
        role: 'free_the_realm_holds_and_take_its_answer',
        evidence: [
            'src/shared/still-bell-rules.ts',
            'src/shared/realm-weather-rules.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/components/itemEffects.ts'
        ],
        reads: ['stillBellCharges', 'tileStates', 'runStatus'],
        writes: ['stillBellCharges', 'tileStates', 'gameplayCommands', 'gameplayEvents'],
        enables: ['board.realm_weather'],
        blocks: [],
        softlockGuards: ['turnable-pair-always-left', 'weather-clock-keeps-its-count', 'tile-ids-kept'],
        tests: [
            'src/shared/still-bell-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'findable.curio',
            target: 'inventory.still_bell_charge',
            kind: 'grants',
            label: 'from rules 69 a matched Curio may hold a still bell'
        },
        {
            source: 'inventory.still_bell_charge',
            target: 'board.realm_weather',
            kind: 'triggers',
            label: 'the held cards go free, and the realm answers with one strike'
        },
        {
            source: 'inventory.still_bell_charge',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the bell tool and count, the ring over the freed cards, the answer, and the bell'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 272,
        present: ['canRingStillBell', 'applyStillBell', 'stillBellCharges', 'realm.stilled'],
        note: 'The Still Bell (2026-10-19), the fourth curio item and the owner\u2019s neutralizer: on a realm floor with nothing face up and cards held, every frozen, snowed, vined or burning card is let go at once, and the realm answers with one strike of its everyday weather on top of its clock, which keeps its count. A freed fire or vine pays nothing. Its effect is a still white ring and a breath of vapour on each card let go, then the answer sparking in the realm\u2019s colour, over a long hand bell on A.'
    },
    census: {
        exemption: {
            generation: 272,
            reason: 'Still bells come only from Curios and are rung by the player when the realm holds cards; the census players never ring one. The whole-run soak rings every bell it can and holds each to one charge with the clock untouched, and two hall rooms walk a thaw answered by a blizzard and a bell with nothing to free.'
        }
    },
    hall: { rooms: ['still-bell-quiet', 'still-bell'] },
    codex: { see: [{ list: 'power', topic: 'power_crucible' }] }
});
