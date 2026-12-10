import { defineMechanic } from '../define';

/**
 * Store Stop: every third floor spend stop.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.store_stop',
    node: {
        label: 'Store Stop',
        kind: 'progression',
        role: 'every_third_floor_spend_stop',
        evidence: [
            'src/shared/run-store-rules.ts',
            'src/shared/stop-choice-rules.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: [
            'gold',
            'storePurchases',
            'relics',
            'relicPaid',
            'stopRerolls',
            'stopSetAside',
            'stopReturned',
            'stopOfferRanks',
            'relicBans',
            'levelComplete',
            'nextFloor'
        ],
        writes: [
            'gold',
            'storePurchases',
            'bombCharges',
            'sweepCharges',
            'inscribeCharges',
            'relics',
            'peekCharges',
            'shuffleCharges',
            'relicPaid',
            'stopRerolls',
            'stopSetAside',
            'stopReturned',
            'stopOfferRanks',
            'missBank'
        ],
        enables: ['power.bomb', 'power.sweep', 'power.inscribe', 'inventory.relics'],
        blocks: [],
        softlockGuards: [],
        tests: ['src/shared/run-store-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        {
            source: 'progression.store_stop',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'store sheet on the floor-clear beat'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        present: ['STORE_STOP_EVERY_FLOORS', 'isStoreStopFloor', 'buyStoreItem', 'STOP_RELIC_OFFER', 'evolveAtStop', 'STOP_CHOICE_FROM', 'drawStopShelf', 'RELIC_RARITY', 'RELIC_WORKS_WITH', 'worksWithHeld', 'stopRerollPrice', 'relicSellValue', 'rerollStopShelf', 'sellRelic', 'setAsideRelic', 'stopShelfRelics'],
        note: 'Rules 113 (2026-11-29, ST-3): every stop a real choice. The shelf draws three relics by rarity (70/25/5 at the Gate, rising to 50/30/20 in Endless), never one held, and swaps the last for one that works with the build when none does; a reroll costs the spec’s 2 gold +1 per reroll scaled like relic prices (18, 27, 36 at the Gate); a relic sells for half the gold paid for it and its ranks, freeing the slot; one shelf relic can be set aside to the next stop. In the 200-seed ablation the store is worth +4.14 floors to the average player (+3.46 at rules 112) and +9.50 to the careful one, and careful runs ending with over two stops of gold fell from 26% to 3%. Rules 100 (2026-10-28): the stop is the player’s again - the automatic camp (rules 61) stops buying, and every third floor the stop opens with misses, a peek, a bomb and three relics drawn from the seed out of twelve, and any evolution on offer; Descend goes on. Before it every deep run bought the same four relics (240 over 60 careful soak runs). Rules 58 replace elemental purchases with camp every third floor. Gold buys three ranked run upgrades or misses, peeks and bombs. Descriptions show each next benefit and exact shortfall. The practice room buys Long Look; the soak verifies spending and the new economy.'
    },
    census: {
        exemption: {
            generation: 262,
            reason: 'The census players never shop, so a row would read zero on a working store. The whole-run soak shops at every stop it reaches, rerolls, sells and sets aside and counts each, and the store-stop, stop-reroll, stop-sell, stop-hold and stop-synergy hall rooms walk them.'
        }
    },
    hall: { rooms: [
        'camp-survive',
        'camp-study',
        'camp-score',
        'evolution-at-camp',
        'store-stop',
        'build-stop',
        'fuse-stop',
        'stop-interest',
        'stop-reroll',
        'stop-sell',
        'stop-hold',
        'stop-synergy',
        'relic-prices-by-act',
        'stop-trait-charges',
        'stop-rarity-rank',
        'stop-no-held-ranks',
        'feat-first-evolution'
    ] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
