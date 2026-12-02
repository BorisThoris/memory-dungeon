import { defineMechanic } from '../define';

/**
 * Rarity ranks: a ranked relics strength is the rarity the shelf offered it at common rank 1 uncommon rank 2 rare rank 3 and no rank is bought.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.rarity_ranks',
    node: {
        label: 'Rarity ranks',
        kind: 'inventory',
        role: 'a_ranked_relics_strength_is_the_rarity_the_shelf_offered_it_at_common_rank_1_uncommon_rank_2_rare_rank_3_and_no_rank_is_bought',
        evidence: [
            'src/shared/rarity-rank-rules.ts',
            'src/shared/stop-choice-rules.ts',
            'src/shared/run-store-rules.ts',
            'src/shared/floor-clear-transition.ts',
            'src/renderer/components/StoreVault.tsx',
            'src/renderer/components/InventoryScreen.tsx'
        ],
        reads: ['runRulesVersion', 'storeStock', 'stopOfferRanks', 'stopSetAside', 'relics'],
        writes: ['stopOfferRanks', 'storePurchases', 'relicPaid', 'missBank'],
        enables: ['inventory.relics'],
        blocks: [],
        softlockGuards: [
            'a-ranked-relic-keeps-the-rank-it-was-bought-at',
            'offer-ranks-name-only-ranked-relics-on-the-shelf'
        ],
        tests: [
            'src/shared/rarity-rank-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.store_stop',
            target: 'inventory.rarity_ranks',
            kind: 'grants',
            label: 'a ranked relic is offered at the rarity it was drawn at'
        },
        {
            source: 'inventory.rarity_ranks',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the shelf\'s rarity chip and the strength it offers; the inventory names the rarity held'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 295,
        present: ['RARITY_RANKS_FROM', 'RANKED_RELIC_IDS', 'offerRank', 'rankedOfferListedPrice', 'drawStopShelfRanked', 'rollStopOfferRanks', 'stopOfferRanks'],
        note: 'Rules 116 (2026-11-30, ST-6): one upgrade path a player can name. Long Look, Deep Pockets, Gilded Chain and the Tallow Candle no longer sell ranks: each sits in its own rarity bucket of the shelf draw and shares one place in each other bucket (so the rare relics keep their share), and is offered at the rank of the bucket it came from (common 1, uncommon 2, rare 3), priced at what that rank cost on its own, and held at that rank to the end of the run. A held relic is never shelved, so no rank is bought again; a set-aside relic keeps its rarity. Evolutions are retired at rules 116 (`relic-evolution-rules.ts`): the chasing soak player reached one in a third to a half of careful runs at rules 115 and one in 7-9% at rules 116. The soak holds every ranked purchase to its offer and every held rank still.'
    },
    census: {
        exemption: {
            generation: 295,
            reason: 'Ranked offers are only bought at the store and the census players never shop. The whole-run soak counts the ranked relics bought by rarity and holds each purchase to its offer, and the stop-rarity-rank and stop-no-held-ranks rooms walk the offer and the missing ranks row.'
        }
    },
    hall: { rooms: ['stop-rarity-rank', 'stop-no-held-ranks', 'no-evolution-at-116'] },
    codex: { see: [{ list: 'core', topic: 'store' }, { list: 'scoring', topic: 'sys_relic_growth' }] }
});
