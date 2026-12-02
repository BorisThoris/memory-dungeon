import { defineMechanic } from '../define';

/**
 * Storm Glass Charge Inventory: call the realm peak now.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.storm_glass_charge',
    node: {
        label: 'Storm Glass Charge Inventory',
        kind: 'inventory',
        role: 'call_the_realm_peak_now',
        evidence: [
            'src/shared/storm-glass-rules.ts',
            'src/shared/realm-weather-rules.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/components/itemEffects.ts'
        ],
        reads: ['stormGlassCharges', 'tileStates', 'runStatus'],
        writes: ['stormGlassCharges', 'tileStates', 'gameplayCommands', 'gameplayEvents'],
        enables: ['board.realm_weather'],
        blocks: [],
        softlockGuards: ['turnable-pair-always-left', 'weather-clock-keeps-its-count', 'tile-ids-kept'],
        tests: [
            'src/shared/storm-glass-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'findable.curio',
            target: 'inventory.storm_glass_charge',
            kind: 'grants',
            label: 'from rules 67 a matched Curio may hold a storm glass'
        },
        {
            source: 'inventory.storm_glass_charge',
            target: 'board.realm_weather',
            kind: 'triggers',
            label: 'the realm’s peak strikes now, on top of its clock'
        },
        {
            source: 'inventory.storm_glass_charge',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the storm glass tool and count, the shattered glass, the storm, the lit cards, shake and sound'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 271,
        present: ['canBreakStormGlass', 'applyStormGlass', 'callRealmWeather', 'stormGlassCharges'],
        note: 'The Storm Glass (2026-10-18), the second curio item and the owner\u2019s arena trigger: on a realm floor with nothing face up it calls the realm\u2019s peak now - whiteout, firestorm, springtide, thunderclap, bloom - on top of the clock, which keeps its count. On calm and wild floors, where the clock never runs, it is the only weather there is. A called storm blows at least as hard as a raging one and is struck again if it found nothing (fire that only met its own kind charges those cards instead); the cards a moving storm moved stay lit until the next flip. Its effect is glass shards and the realm\u2019s light on every card it reached, a bolt running card to card, and a high shatter over a rolling storm.'
    },
    census: {
        exemption: {
            generation: 271,
            reason: 'Storm glasses come only from Curios and are broken by the player; the census players never spend one. The whole-run soak breaks every glass it is given and holds each to one charge with the weather clock untouched, and two hall rooms walk a called springtide and the glass dark off a realm.'
        }
    },
    hall: { rooms: ['storm-glass-dark', 'storm-glass'] },
    codex: { see: [{ list: 'power', topic: 'power_crucible' }] }
});
