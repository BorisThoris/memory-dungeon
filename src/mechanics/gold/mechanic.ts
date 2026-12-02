import { defineMechanic } from '../define';

/**
 * Gold: floor clear purse.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'economy.gold',
    node: {
        label: 'Gold',
        kind: 'economy',
        role: 'floor_clear_purse',
        evidence: ['src/shared/run-store-rules.ts', 'src/renderer/components/GameScreen.tsx'],
        reads: ['levelComplete', 'lastLevelResult', 'currentStreak', 'gold', 'relics'],
        writes: ['gold'],
        enables: ['progression.store_stop'],
        blocks: [],
        softlockGuards: [],
        tests: ['src/shared/run-store-rules.test.ts', 'src/shared/run-soak.test.ts']
    },
    edges: [
        {
            source: 'progression.run_flow',
            target: 'economy.gold',
            kind: 'grants',
            label: 'floor clear pays by chain tier and turns under par'
        },
        {
            source: 'economy.gold',
            target: 'progression.store_stop',
            kind: 'consumes',
            label: 'spent at the stop every third floor'
        },
        {
            source: 'economy.gold',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'purse'
        },
        {
            source: 'board.element_alchemy',
            target: 'economy.gold',
            kind: 'modifies',
            label: 'an empowered card pays a gold when it is matched'
        },
        {
            source: 'board.element_resonance',
            target: 'economy.gold',
            kind: 'modifies',
            label: 'a blaze pays a gold for every two of its potency'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        present: ['floorClearGold', 'GOLD_BY_CLEAR_TIER', 'runGold'],
        note: 'Gold came back with the store: paid at each floor clear by chain tier and turns under par, never negative, spent only at the stop. The soak holds every purchase to its exact price and requires a run to earn some.'
    },
    census: {
        exemption: {
            generation: 262,
            reason: 'Paid at every floor clear, so a floor counter would read the clear rate back. The whole-run soak requires gold to be earned and holds every purchase to its exact price.'
        }
    },
    hall: { rooms: [
        'camp-survive',
        'camp-study',
        'camp-score',
        'misers-purse',
        'boss-wild-gold',
        'store-stop',
        'combo-income',
        'stop-interest',
        'stop-reroll',
        'stop-sell',
        'interest-coin-every-floor',
        'relic-prices-by-act',
        'hot-streak',
        'hot-streak-empty-purse',
        'blood-price',
        'stop-trait-charges',
        'realm-wildfire',
        'realm-burnout',
        'realm-vines',
        'realm-bloom',
        'realm-attunement',
        'realm-scald',
        'element-blaze'
    ] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
