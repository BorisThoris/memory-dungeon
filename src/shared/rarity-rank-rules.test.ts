import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { createNewRun } from './game';
import { missesLeft } from './miss-bank';
import { campUpgradeIdsFor, isRelicId, relicRank } from './run-relic-rules';
import { buyStoreItem, rerollStopShelf, rollStopOfferRanks, rollStoreStock, storeOffer, storePrice } from './run-store-rules';
import { INFORMED_SOAK_PLAYERS, SOAK_PLAYERS, soakRun } from './run-soak';
import { drawStopShelf, drawStopShelfRanked, stopShelfRng } from './stop-choice-rules';
import { isRankedOffer, offerRank, RANKED_RELIC_IDS, rankedOfferListedPrice, RARITY_RANKS_FROM, rarityOfRank, rarityRanks } from './rarity-rank-rules';
import { RELIC_PRICE_SCALE } from './scarce-gold-rules';

const run116 = (extra: Partial<RunState> = {}): RunState => ({
    ...createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 4_242, runRulesVersionOverride: RARITY_RANKS_FROM }),
    gold: 9_999,
    status: 'levelComplete',
    ...extra
});

describe('one upgrade path (rules 116): a ranked relic is the rarity it was found at', () => {
    it('is gated at rules 116, over the four relics the camp ranked', () => {
        expect(rarityRanks({ runRulesVersion: RARITY_RANKS_FROM - 1 })).toBe(false);
        expect(rarityRanks({ runRulesVersion: RARITY_RANKS_FROM })).toBe(true);
        expect([...RANKED_RELIC_IDS]).toEqual([...campUpgradeIdsFor({ runRulesVersion: RARITY_RANKS_FROM })]);
        expect(isRankedOffer({ runRulesVersion: RARITY_RANKS_FROM - 1 }, 'long_look')).toBe(false);
        expect(isRankedOffer({ runRulesVersion: RARITY_RANKS_FROM }, 'second_wind')).toBe(false);
        expect([1, 2, 3].map(rarityOfRank)).toEqual(['common', 'uncommon', 'rare']);
    });

    it('prices an offer at what its rank cost on its own at rules 115', () => {
        expect([1, 2, 3].map((rank) => rankedOfferListedPrice(8, 6, rank))).toEqual([8, 14, 20]);
        expect([1, 2, 3].map((rank) => rankedOfferListedPrice(6, 5, rank))).toEqual([6, 11, 16]);
    });

    it('draws a rules-115 shelf exactly as before when nothing is ranked', () => {
        const candidates: RelicId[] = ['long_look', 'deep_pockets', 'gilded_chain', 'tallow_candle', 'second_wind', 'minted_halo', 'glass_crown', 'mend_thread', 'tide_heart'];
        for (let seed = 1; seed <= 200; seed += 1) {
            const args = { candidates, held: seed % 3 === 0 ? (['second_wind'] as RelicId[]) : [], act: 'gate' as const, rulesVersion: RARITY_RANKS_FROM - 1 };
            const plain = drawStopShelf({ ...args, rng: stopShelfRng(seed, 3, 0) });
            const ranked = drawStopShelfRanked({ ...args, rng: stopShelfRng(seed, 3, 0) });
            expect(ranked.shelf).toEqual(plain);
            expect(ranked.ranks).toEqual({});
        }
        expect(rollStopOfferRanks(77, 3, [], RARITY_RANKS_FROM - 1)).toEqual({});
    });

    it('offers each ranked relic at all three rarities, names a rank for every one on the shelf and for no other', () => {
        const seen = new Set<string>();
        for (let seed = 1; seed <= 600; seed += 1) {
            const floor = 3 * (1 + (seed % 13));
            const shelf = rollStoreStock(seed * 7_919, floor, [], RARITY_RANKS_FROM).filter(isRelicId);
            const ranks = rollStopOfferRanks(seed * 7_919, floor, [], RARITY_RANKS_FROM);
            for (const id of shelf.filter((item) => RANKED_RELIC_IDS.includes(item))) {
                expect(ranks[id], `${id} at seed ${seed}`).toBeGreaterThanOrEqual(1);
                expect(ranks[id]).toBeLessThanOrEqual(3);
                seen.add(`${id}@${ranks[id]}`);
            }
            expect(Object.keys(ranks).every((id) => shelf.includes(id as RelicId))).toBe(true);
            expect(new Set(shelf).size).toBe(shelf.length);
        }
        for (const id of RANKED_RELIC_IDS) for (const rank of [1, 2, 3]) expect(seen.has(`${id}@${rank}`), `${id} never offered at rank ${rank}`).toBe(true);
    });

    it('sells an offer at its rank and price, holds that rank, and sells no rank of a held relic', () => {
        for (const rank of [1, 2, 3]) {
            const stop = run116({ storeStock: ['miss', 'long_look'], stopOfferRanks: { long_look: rank } });
            const row = storeOffer(stop).find((candidate) => candidate.id === 'long_look')!;
            expect(row.rarity).toBe(rarityOfRank(rank));
            expect(row.rank).toBeUndefined();
            expect(row.price).toBe(Math.ceil(rankedOfferListedPrice(8, 6, rank) * RELIC_PRICE_SCALE));
            const bought = buyStoreItem(stop, 'long_look')!;
            expect(relicRank(bought, 'long_look')).toBe(rank);
            expect(bought.relicPaid?.long_look).toBe(row.price);
            expect(storeOffer({ ...bought, storeStock: ['miss'] }).some((candidate) => candidate.id === 'long_look')).toBe(false);
        }
        // The rules-115 stop sells the next rank beside a held relic.
        const held = run116({ relics: ['deep_pockets'], storePurchases: { deep_pockets: 1 }, storeStock: ['miss'] });
        expect(storeOffer(held).some((row) => row.id === 'deep_pockets')).toBe(false);
        expect(storeOffer({ ...held, runRulesVersion: RARITY_RANKS_FROM - 1 }).find((row) => row.id === 'deep_pockets')?.rank).toBe(1);
    });

    it('lets a rare Deep Pockets restore a miss for each rank, as three rank purchases did', () => {
        const stop = run116({ storeStock: ['miss', 'deep_pockets'], stopOfferRanks: { deep_pockets: 3 } });
        const bought = buyStoreItem(stop, 'deep_pockets')!;
        expect(relicRank(bought, 'deep_pockets')).toBe(3);
        expect((missesLeft(bought) ?? 0) - (missesLeft(stop) ?? 0)).toBe(3);
        expect(storePrice(stop, 'deep_pockets')).toBe(Math.ceil(20 * RELIC_PRICE_SCALE));
    });

    it('keeps a set-aside relic’s rarity through a reroll', () => {
        const stop = run116({ board: { ...run116().board!, level: 9 }, storeStock: ['miss', 'long_look', 'second_wind', 'mend_thread'], stopOfferRanks: { long_look: 3 }, stopSetAside: 'long_look' });
        const rerolled = rerollStopShelf(stop)!;
        expect(rerolled.storeStock).toContain('long_look');
        expect(offerRank(rerolled, 'long_look')).toBe(3);
        expect(Object.keys(rerolled.stopOfferRanks ?? {}).every((id) => rerolled.storeStock!.includes(id as RelicId))).toBe(true);
    });
});

describe('rules-115 runs replay exactly after the rules-116 bump', () => {
    it('hashes the same soak runs, action by action, as 082aaee8 did', () => {
        /*
         * Eight soak players, two seeds, ten floors, every action's state folded into one digest: the status, the floor,
         * the score, the gold, the bank, the relics, the purchases and the shelf. Measured on 082aaee8 (rules 115, before
         * ST-6). The ad-hoc check of the bump played 96 runs (12 seeds, 24 floors) the same way: bcedb300...637a before and after.
         */
        const total = createHash('sha256');
        // The players of 082aaee8: a player added since (the ban list's `banning`, 2026-12-10; the starting kits' `kitted`, 2026-12-11) plays a run no old replay holds.
        for (const [name, player] of Object.entries({ ...SOAK_PLAYERS, ...INFORMED_SOAK_PLAYERS }).filter(([name]) => name !== 'banning' && name !== 'kitted')) {
            const hash = createHash('sha256');
            for (let index = 0; index < 2; index += 1) {
                const report = soakRun({
                    seed: 50_021 + index * 7_919,
                    player,
                    playerName: name,
                    maxFloors: 10,
                    rulesVersion: RARITY_RANKS_FROM - 1,
                    observe: (_before, next, action) => {
                        hash.update(`${action}|${next.status}|${next.board?.level ?? 0}|${next.stats?.totalScore ?? 0}|${next.gold ?? 0}|${JSON.stringify(next.missBank ?? null)}|${(next.relics ?? []).join(',')}|${JSON.stringify(next.storePurchases ?? {})}|${(next.storeStock ?? []).join(',')}\n`);
                    }
                });
                hash.update(`report ${report.floorsCleared} ${report.turns} ${report.ended} ${report.violations.length}\n`);
            }
            total.update(hash.digest('hex'));
        }
        expect(total.digest('hex')).toBe('da261568bce92a88bce0fc60973b0a4c988f5ed7607c04925d96bdcdeb357047');
    }, 300_000);
});
