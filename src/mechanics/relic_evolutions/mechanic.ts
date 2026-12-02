import { defineMechanic } from '../define';

/**
 * Relic evolutions: two relics at rank 3 with the bosss blueprint evolve at camp once for gold into one of six evolutions.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.relic_evolutions',
    node: {
        label: 'Relic evolutions',
        kind: 'inventory',
        role: 'two_relics_at_rank_3_with_the_bosss_blueprint_evolve_at_camp_once_for_gold_into_one_of_six_evolutions',
        evidence: [
            'src/shared/relic-evolution-rules.ts',
            'src/shared/automatic-camp-rules.ts',
            'src/shared/miss-bank.ts',
            'src/shared/wanderer-rules.ts',
            'src/shared/hold-rules.ts',
            'src/shared/flip-tile-transition.ts',
            'src/renderer/components/InventoryScreen.tsx'
        ],
        reads: ['blueprints', 'storePurchases', 'gold', 'evolutions'],
        writes: ['evolutions', 'gold'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'an-evolution-needs-its-blueprint',
            'two-evolutions-never-share-a-first-ingredient',
            'the-vault-catches-once-a-floor'
        ],
        tests: [
            'src/shared/relic-evolution-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'inventory.relic_evolutions',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the evolutions held and the blueprints waiting, in the inventory, and the camp line that evolved one'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 295,
        present: ['availableEvolutions', 'applyEvolution', 'misersVaultCatches', 'footprintTurns', 'KEYSTONE_HEART_PAIRS', 'campUpgradeIdsFor', 'EVOLUTIONS_RETIRED_FROM'],
        note: 'Retired from rules 116 (2026-12-01, ST-6): with ranks folded into rarity two ingredients at rank 2 rarely meet. A soak player chasing evolutions on purpose (the raging door, the ingredients first) reached one in 33-53% of careful runs at rules 115 and one in 7-9% at rules 116, the planned buyers and the deep census none, under ST-6\u2019s one-in-five bar; so no new run offers one and the raging door pays the wild gold instead of a blueprint. A run begun before keeps every branch. Relic evolutions (2026-10-21, DGE-014, rules 77): two relics at rank 3 (rank 2 from rules 111) plus the act boss\u2019s blueprint evolve at camp, once, for thirty gold. Live until rules 116: Lantern of Recall, Miser\u2019s Vault, Cartographer\u2019s Thread, Keystone Heart, Unmasking Glass and Echo Chamber.'
    },
    census: {
        exemption: {
            generation: 295,
            reason: 'Retired from rules 116: no new run offers an evolution and no blueprint drops, so the deep census counter that watched them was removed. A run begun before keeps them; the soak requires that none is bought and no blueprint drops at rules 116, and the evolution-at-camp and no-evolution-at-116 rooms walk both sides.'
        }
    },
    hall: { rooms: [
        'evolution-at-camp',
        'misers-vault',
        'no-evolution-at-116',
        'feat-first-evolution',
        'feat-vault-saved'
    ] },
    codex: { none: 'From rules 116 no evolution is bought and no blueprint drops, so the Codex has no entry for evolutions.' }
});
