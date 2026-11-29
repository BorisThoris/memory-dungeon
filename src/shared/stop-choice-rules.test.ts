import { describe, expect, it } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { createNewRun, finishMemorizePhase } from './game-core';
import { finalizeLevel } from './floor-clear-transition';
import { missBankCap, missesLeft } from './miss-bank';
import { heldRelicIds, isRelicId, RELIC_SLOTS } from './run-relic-rules';
import { buyStoreItem, rerollPrice, rerollStopShelf, rollStoreStock, runGold, sellRelic, setAsideRelic, stopShelfRelics, storeOffer, storePrice, STORE_STOP_EVERY_FLOORS } from './run-store-rules';
import { storeRelicPool } from './run-soak';
import {
    drawStopShelf,
    RARITY_WEIGHTS_BY_ACT,
    RELIC_RARITY,
    RELIC_WORKS_WITH,
    relicRarity,
    STOP_CHOICE_FROM,
    STOP_SHELF_RELICS,
    stopRerollPrice,
    stopShelfRng,
    worksWithHeld
} from './stop-choice-rules';

/** A run standing at the stop on `level`, cleared through the real floor clear. */
const stopRun = (overrides: Partial<RunState> = {}, level = STORE_STOP_EVERY_FLOORS, seed = 4242): RunState => {
    const run = finishMemorizePhase(createNewRun(0, { runSeed: seed, gameMode: 'endless', echoFeedbackEnabled: false, runRulesVersionOverride: STOP_CHOICE_FROM }));
    const board = { ...run.board!, level, matchedPairs: run.board!.pairCount, tiles: run.board!.tiles.map((tile) => ({ ...tile, state: 'matched' as const })) };
    return finalizeLevel({ ...run, ...overrides, board }, board);
};

describe('the rarity shelf (rules 113)', () => {
    it('gives every relic the shelf sells a rarity and something it works with, and the build-around relics are rare', () => {
        for (const id of storeRelicPool(STOP_CHOICE_FROM)) {
            expect(RELIC_RARITY[id], id).toBeDefined();
            expect(RELIC_RARITY[id]!.why.length, id).toBeGreaterThan(20);
            expect((RELIC_WORKS_WITH[id] ?? []).length, id).toBeGreaterThan(0);
        }
        expect(relicRarity('minted_halo')).toBe('rare');
        expect(relicRarity('glass_crown')).toBe('rare');
        for (const weights of Object.values(RARITY_WEIGHTS_BY_ACT)) expect(weights.common + weights.uncommon + weights.rare).toBe(100);
        expect(RARITY_WEIGHTS_BY_ACT.gate).toEqual({ common: 70, uncommon: 25, rare: 5 });
        const rare = Object.values(RARITY_WEIGHTS_BY_ACT).map((weights) => weights.rare);
        expect([...rare].sort((a, b) => a - b)).toEqual(rare);
    });

    it('draws three relics from the seed, never one held, and one that works with the build when the run holds a relic', () => {
        const held: RelicId[] = ['glass_crown'];
        let rare = 0;
        let draws = 0;
        for (let seed = 1; seed <= 400; seed += 1) {
            const stock = rollStoreStock(seed, STORE_STOP_EVERY_FLOORS, held, STOP_CHOICE_FROM, false);
            expect(stock).toEqual(rollStoreStock(seed, STORE_STOP_EVERY_FLOORS, held, STOP_CHOICE_FROM, false));
            expect(stock.slice(0, 3)).toEqual(['miss', 'peek', 'bomb']);
            const relics = stock.filter(isRelicId);
            expect(relics).toHaveLength(STOP_SHELF_RELICS);
            expect(new Set(relics).size).toBe(relics.length);
            expect(relics).not.toContain('glass_crown');
            expect(relics).not.toContain('gamblers_purse');
            expect(relics.some((id) => worksWithHeld(id, held) !== null)).toBe(true);
            for (const id of relics) {
                draws += 1;
                if (relicRarity(id) === 'rare') rare += 1;
            }
        }
        // About 5% rare at the Gate (the synergy swap and the held Crown move it a little): never a third, never none.
        expect(rare / draws).toBeGreaterThan(0.01);
        expect(rare / draws).toBeLessThan(0.12);
    });

    it('offers the Gambler’s Purse only on a streak, as rules 112 did', () => {
        const onStreak = Array.from({ length: 400 }, (_, seed) => rollStoreStock(seed, 6, [], STOP_CHOICE_FROM, true));
        const offStreak = Array.from({ length: 400 }, (_, seed) => rollStoreStock(seed, 6, [], STOP_CHOICE_FROM, false));
        expect(onStreak.some((stock) => stock.includes('gamblers_purse'))).toBe(true);
        expect(offStreak.some((stock) => stock.includes('gamblers_purse'))).toBe(false);
    });

    it('keeps the set-aside relic in one of the three places and draws the rest; a reroll avoids the shelf it replaces', () => {
        const kept = drawStopShelf({ rng: stopShelfRng(9, 6, 0), candidates: ['long_look', 'deep_pockets', 'gilded_chain', 'second_wind', 'moss_heart'], held: [], act: 'gate', kept: ['minted_halo'] });
        expect(kept[0]).toBe('minted_halo');
        expect(kept).toHaveLength(3);
        const avoid: RelicId[] = ['long_look', 'deep_pockets', 'gilded_chain'];
        const next = drawStopShelf({ rng: stopShelfRng(9, 6, 1), candidates: ['long_look', 'deep_pockets', 'gilded_chain', 'second_wind', 'moss_heart', 'bone_heart'], held: [], act: 'gate', avoid });
        expect(next.filter((id) => avoid.includes(id))).toHaveLength(0);
        // With too few left, the shelf just shown fills the rest.
        expect(drawStopShelf({ rng: stopShelfRng(9, 6, 1), candidates: ['long_look', 'deep_pockets', 'gilded_chain', 'second_wind'], held: [], act: 'gate', avoid })).toHaveLength(3);
    });
});

describe('reroll, sell and set aside (rules 113)', () => {
    it('rerolls for the spec’s 2 gold and 1 more per reroll, scaled as relics were, and draws the same shelf for the same seed', () => {
        expect([0, 1, 2].map((made) => stopRerollPrice(made, 'gate'))).toEqual([18, 27, 36]);
        expect(stopRerollPrice(0, 'living_dungeon')).toBe(36);
        const run = { ...stopRun(), gold: 200 };
        const once = rerollStopShelf(run)!;
        expect(once).not.toBeNull();
        expect(runGold(once)).toBe(200 - 18);
        expect(once.stopRerolls).toBe(1);
        expect(rerollPrice(once)).toBe(27);
        expect(rerollStopShelf(run)!.storeStock).toEqual(once.storeStock);
        expect(stopShelfRelics(once)).toHaveLength(3);
        expect(stopShelfRelics(once).filter((id) => stopShelfRelics(run).includes(id))).toHaveLength(0);
        // Never into debt.
        expect(rerollStopShelf({ ...run, gold: 17 })).toBeNull();
    });

    it('sells a relic for half what was paid for it and its ranks, frees the slot, and never sells for a profit across acts', () => {
        const start = { ...stopRun(), gold: 2_000 };
        const relic = stopShelfRelics(start)[0]!;
        const bought = buyStoreItem(start, relic)!;
        const paid = runGold(start) - runGold(bought);
        expect(bought.relicPaid?.[relic]).toBe(paid);
        const sold = sellRelic(bought, relic)!;
        expect(runGold(sold) - runGold(bought)).toBe(Math.floor(paid / 2));
        expect(sold.relics ?? []).not.toContain(relic);
        expect(sold.relicPaid?.[relic]).toBeUndefined();
        // The same relic held into the Abyss, where the shelf would price it four times higher, still sells for half what was paid.
        const deep = { ...bought, board: { ...bought.board!, level: 37 } };
        expect(storePrice(deep, relic)).toBeGreaterThan(paid);
        expect(runGold(sellRelic(deep, relic)!) - runGold(deep)).toBe(Math.floor(paid / 2));
        // A relic given (a Curio, a test hall gift) sells for nothing.
        expect(runGold(sellRelic({ ...start, relics: ['misers_purse'] }, 'misers_purse')!)).toBe(runGold(start));
        expect(sellRelic(start, 'glass_crown')).toBeNull();
    });

    it('keeps nothing of a sold relic: an awakened one bought back starts asleep', () => {
        const run = stopRun({ relics: ['minted_halo'], awakened: ['minted_halo'], relicPaid: { minted_halo: 63 } });
        expect(sellRelic(run, 'minted_halo')!.awakened ?? []).not.toContain('minted_halo');
    });

    it('makes no cheap life of Deep Pockets: selling and buying it back costs more than a life on the shelf', () => {
        // Sold for half (36 at the Gate), bought back at its full 72: a life won that way costs 36 gold and a shelf that shows it,
        // against 20 for the shelf's first life.
        const run = { ...stopRun(), gold: 2_000 };
        const bought = buyStoreItem(run, 'deep_pockets') ?? buyStoreItem({ ...run, storeStock: [...run.storeStock!, 'deep_pockets'] }, 'deep_pockets')!;
        const paid = runGold(run) - runGold(bought);
        const sold = sellRelic(bought, 'deep_pockets')!;
        const loop = paid - (runGold(sold) - runGold(bought));
        expect(loop).toBeGreaterThan(storePrice(run, 'miss'));
    });

    it('takes Deep Pockets’ slot with it when sold: the bank holds no more than its cap', () => {
        const base = stopRun({ relics: ['deep_pockets'], storePurchases: { deep_pockets: 1 }, relicPaid: { deep_pockets: 72 } });
        const full = { ...base, missBank: [{ floor: base.board!.level, misses: missBankCap(base) }] };
        const sold = sellRelic(full, 'deep_pockets')!;
        expect(missesLeft(sold)).toBeLessThanOrEqual(missBankCap(sold));
        expect(missBankCap(sold)).toBe(missBankCap(full) - 1);
    });

    it('frees a slot a full build needs: sell, then the shelf’s relic fits', () => {
        const base = stopRun();
        const shelf = stopShelfRelics(base);
        const held = (['second_wind', 'minted_halo', 'glass_crown', 'interest_coin', 'tide_heart', 'cinder_heart'] as RelicId[]).filter((id) => !shelf.includes(id)).slice(0, RELIC_SLOTS);
        const full = { ...base, gold: 2_000, relics: held, relicPaid: Object.fromEntries(held.map((id) => [id, 60])) };
        const target = shelf[0]!;
        expect(storeOffer(full).find((row) => row.id === target)?.blocked).toBe('slots');
        const sold = sellRelic(full, held[0]!)!;
        expect(heldRelicIds(sold)).toHaveLength(RELIC_SLOTS - 1);
        expect(buyStoreItem(sold, target)).not.toBeNull();
    });

    it('sets one shelf relic aside for the next stop, where it takes one of the three places; buying it clears the mark', () => {
        const run = { ...stopRun(), gold: 0 };
        const relic = stopShelfRelics(run).find((id) => id !== 'gamblers_purse')!;
        const marked = setAsideRelic(run, relic)!;
        expect(marked.stopSetAside).toBe(relic);
        expect(storeOffer(marked).find((row) => row.id === relic)?.setAside).toBe(true);
        expect(setAsideRelic(marked, relic)!.stopSetAside).toBeUndefined();
        expect(setAsideRelic(run, 'gamblers_purse')).toBeNull();
        // A reroll keeps it on the shelf.
        const rerolled = rerollStopShelf({ ...marked, gold: 100 })!;
        expect(stopShelfRelics(rerolled)).toContain(relic);
        // The next stop shelves it, and says so.
        const next = stopRun({ stopSetAside: relic, gold: 0 }, STORE_STOP_EVERY_FLOORS * 2, 99);
        expect(stopShelfRelics(next)).toContain(relic);
        expect(next.stopReturned).toBe(relic);
        expect(next.stopSetAside).toBeUndefined();
        expect(storeOffer(next).find((row) => row.id === relic)?.returned).toBe(true);
        expect(buyStoreItem({ ...marked, gold: 2_000 }, relic)!.stopSetAside).toBeUndefined();
    });

    it('sells a held relic’s ranks beside it, and never puts a held relic on the shelf', () => {
        const run = stopRun({ relics: ['long_look'], storePurchases: { long_look: 1 }, gold: 2_000 });
        expect(stopShelfRelics(run)).not.toContain('long_look');
        const rank = storeOffer(run).find((row) => row.id === 'long_look');
        expect(rank?.rank).toBe(1);
        expect(rank?.blocked).toBeNull();
    });

    it('leaves rules 112 alone: no reroll, no sale, no set-aside, and the shelf it drew', () => {
        const run = finishMemorizePhase(createNewRun(0, { runSeed: 4242, gameMode: 'endless', runRulesVersionOverride: STOP_CHOICE_FROM - 1 }));
        const board = { ...run.board!, level: STORE_STOP_EVERY_FLOORS, matchedPairs: run.board!.pairCount, tiles: run.board!.tiles.map((tile) => ({ ...tile, state: 'matched' as const })) };
        const old = { ...finalizeLevel({ ...run, relics: ['long_look'], stopSetAside: 'minted_halo' }, board), gold: 500 };
        expect(old.stopReturned).toBeUndefined();
        expect(old.storeStock).toEqual(rollStoreStock(4242, STORE_STOP_EVERY_FLOORS, ['long_look'], STOP_CHOICE_FROM - 1, old.lastLevelResult?.perfect === true));
        expect(rerollStopShelf(old)).toBeNull();
        expect(sellRelic(old, 'long_look')).toBeNull();
        expect(setAsideRelic(old, stopShelfRelics(old)[0]!)).toBeNull();
        expect(buyStoreItem(old, stopShelfRelics(old).find((id) => id !== 'long_look')!)?.relicPaid).toBeUndefined();
    });
});
