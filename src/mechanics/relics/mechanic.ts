import { defineMechanic } from '../define';

/**
 * Relics: bought run long passive.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.relics',
    node: {
        label: 'Relics',
        kind: 'inventory',
        role: 'bought_run_long_passive',
        evidence: ['src/shared/run-relic-rules.ts'],
        reads: ['relics'],
        writes: [],
        enables: [],
        blocks: [],
        softlockGuards: [],
        tests: ['src/shared/run-relic-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        {
            source: 'inventory.rarity_ranks',
            target: 'inventory.relics',
            kind: 'modifies',
            label: 'the offer\'s rarity is the rank the relic is held at'
        },
        {
            source: 'progression.store_stop',
            target: 'inventory.relics',
            kind: 'grants',
            label: 'relics are bought'
        },
        {
            source: 'inventory.relics',
            target: 'economy.miss_bank',
            kind: 'modifies',
            label: 'Deep Pockets raises the bank cap'
        },
        {
            source: 'inventory.relics',
            target: 'economy.gold',
            kind: 'modifies',
            label: 'Gilded Chain pays for a Fever clear'
        },
        {
            source: 'inventory.relics',
            target: 'phase.memorize',
            kind: 'modifies',
            label: 'Long Look lengthens the memorize window'
        },
        {
            source: 'inventory.relics',
            target: 'economy.miss_bank',
            kind: 'modifies',
            label: 'the Miser\'s Purse takes one slot from the bank'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        present: ['RELICS', 'hasRelic', 'LONG_LOOK_MS', 'tallow_candle', 'misers_purse', 'misersPurseGold', 'RELIC_SLOTS', 'giveUpRelic', 'SNOWBALL_RELICS', 'relicScoreMultiplier', 'countElementMatch', 'interestFor', 'availableFusions', 'applyFusion', 'heartGoldFor', 'floorKeepsCrown', 'AWAKENINGS', 'awakenGrownRelics', 'snowballRelicTitle'],
        note: 'Rules 100 (2026-10-28): relics that grow - eight new ones (four Hearts, Minted Halo, Frenzy Dial, Glass Crown, Interest Coin), each multiplying every match by something the run does, and multiplying each other. The owner asked for a build that snowballs; in the 60-seed soak the careful player’s build peaked at ×24.6 and the planned player’s at ×46.9. Rules 76 (2026-10-21, DGE-013): four relic slots (RELIC_SLOTS); the camp never buys a fifth, and the Purse on a full set names the relic it replaces, its ranks gone with it. Today the camp sells three ranked relics and a Curio the Purse, so the ceiling is met but not passed; it is the ground DGE-014\u2019s evolutions stand on. Rules 58 camps sell three ranks of Long Look, Deep Pockets and Gilded Chain. Ranks add study time, miss capacity or gold on every fifth consecutive match. Gold and ranks persist across floors and reset with a new run. Historical relics remain effective under their original rules.'
    },
    census: {
        exemption: {
            generation: 262,
            reason: 'Relics are only bought at the store and the census players never shop. The whole-run soak requires a relic to be bought, and the Deep Pockets and Long Look rooms walk their effects.'
        }
    },
    hall: { rooms: [
        'relic-awakens',
        'misers-purse-offer',
        'misers-purse',
        'build-stop',
        'fuse-stop',
        'deep-pockets',
        'long-look',
        'tallow-candle',
        'tallow-candle-matches',
        'long-look-partners',
        'deep-pockets-paid',
        'stop-sell',
        'stop-hold',
        'stop-synergy',
        'interest-coin-every-floor',
        'tallow-candle-three',
        'stop-rarity-rank'
    ] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
