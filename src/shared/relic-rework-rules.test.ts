import { describe, expect, it } from 'vitest';
import { createNewRun } from './game-core';
import { finishMemorizePhase } from './memorize-phase-rules';
import { applyMissBudget, missBankCap, missesLeft } from './miss-bank';
import { DIAL_MAX_LIVES, dialMaxLives, frenzyDialLivesLeft, MOSS_HEART_LIVES, relicLivesHeld } from './relic-decide-rules';
import { applyRelicMatch } from './relic-match-rules';
import {
    DIAL_MAX_LIVES_FROM_110,
    LONG_LOOK_MISSES,
    longLookMissesFrom110,
    RELIC_REWORK_FROM,
    relicShelvedAt,
    TALLOW_CANDLE_MATCHES,
    tallowCandleMatchesFrom110
} from './relic-rework-rules';
import { rollStoreStock, storeOffer } from './run-store-rules';
import { relicText, type RelicId } from './run-relic-rules';
import { availableFusions, snowballBankCapDelta } from './snowball-relic-rules';
import { descentActForLevel } from './floor-mutator-schedule';
import type { RunState, Tile, TileSuit } from './contracts';

const OLD = RELIC_REWORK_FROM - 1;
const NEW = RELIC_REWORK_FROM;

const tile = (id: string, pairKey: string, suit: TileSuit, state: Tile['state'] = 'hidden'): Tile => ({ id, pairKey, symbol: pairKey, label: pairKey, state, suit });

/** A floor in play: a 4x2 board, the first two cards turned, on the rules asked for. */
const playing = (rules: number, relics: RelicId[], misses = 3, storePurchases: RunState['storePurchases'] = {}): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { runSeed: 31, gameMode: 'endless', runRulesVersionOverride: rules }));
    const tiles = [tile('a-1', 'a', 'ember', 'flipped'), tile('b-1', 'b', 'moss', 'flipped'), tile('c-1', 'c', 'bone'), tile('d-1', 'd', 'bone'), tile('a-2', 'a', 'ember'), tile('b-2', 'b', 'moss'), tile('c-2', 'c', 'bone'), tile('d-2', 'd', 'bone')];
    return {
        ...base,
        runRulesVersion: rules,
        status: 'playing',
        relics,
        storePurchases,
        missBank: [{ floor: 4, misses }],
        board: { ...base.board!, level: 4, columns: 4, rows: 2, tiles, pairCount: 4, matchedPairs: 0, flippedTileIds: ['a-1', 'b-1'] }
    };
};

const missed = (run: RunState): RunState => ({ ...run, stats: { ...run.stats, mismatches: run.stats.mismatches + 1, tries: run.stats.tries + 1 } });

describe('the relic rework (rules 110)', () => {
    it('counts what the reworked relics give at each rank', () => {
        expect([0, 1, 2, 3].map(tallowCandleMatchesFrom110)).toEqual([0, TALLOW_CANDLE_MATCHES, TALLOW_CANDLE_MATCHES + 1, TALLOW_CANDLE_MATCHES + 2]);
        expect([0, 1, 2, 3].map(longLookMissesFrom110)).toEqual([0, LONG_LOOK_MISSES, LONG_LOOK_MISSES + 1, LONG_LOOK_MISSES + 2]);
        expect([dialMaxLives({ runRulesVersion: OLD }), dialMaxLives({ runRulesVersion: NEW })]).toEqual([DIAL_MAX_LIVES, DIAL_MAX_LIVES_FROM_110]);
    });

    it('Moss Heart: a Moss match on a full bank holds a life above the cap from rules 110, and nothing through rules 109', () => {
        for (const rules of [OLD, NEW]) {
            const full = playing(rules, ['moss_heart'], 0);
            const atCap = { ...full, missBank: [{ floor: 4, misses: missBankCap(full) }] };
            const after = applyRelicMatch(atCap, atCap, { suit: 'moss', matchedTileIds: ['b-1', 'b-2'], candleLitTileIds: [] });
            expect(missesLeft(after)).toBe(missBankCap(full));
            expect(relicLivesHeld(after, 'moss_heart')).toBe(rules >= NEW ? 1 : 0);
            // The held life forgives the next miss whole.
            if (rules >= NEW) {
                const spent = applyMissBudget(after, missed(after));
                expect(missesLeft(spent)).toBe(missBankCap(full));
                expect(relicLivesHeld(spent, 'moss_heart')).toBe(0);
                expect(spent.relicTriggers?.at(-1)).toMatchObject({ id: 'moss_heart', effect: 'free_miss' });
            }
        }
    });

    it('Moss Heart: never gives more than its lives a floor, held or banked', () => {
        let run = playing(NEW, ['moss_heart'], 0);
        run = { ...run, missBank: [{ floor: 4, misses: missBankCap(run) }] };
        for (let index = 0; index < MOSS_HEART_LIVES + 2; index += 1) run = applyRelicMatch(run, run, { suit: 'moss', matchedTileIds: ['b-1', 'b-2'], candleLitTileIds: [] });
        expect(relicLivesHeld(run, 'moss_heart')).toBe(MOSS_HEART_LIVES);
        expect(run.relicUsesThisFloor?.moss_heart).toBe(MOSS_HEART_LIVES);
    });

    it('Frenzy Dial: every grab holds a life from rules 110, every two through rules 109', () => {
        const at = (rules: number, grabs: number) => frenzyDialLivesLeft({ relics: ['frenzy_dial'], runRulesVersion: rules, flurryGrabsThisFloor: grabs });
        expect([1, 2, 5].map((grabs) => at(OLD, grabs))).toEqual([0, 1, DIAL_MAX_LIVES]);
        expect([1, 2, 5].map((grabs) => at(NEW, grabs))).toEqual([1, 2, DIAL_MAX_LIVES_FROM_110]);
    });

    it('Frenzy Dial: from rules 110 the shelf offers it only at a stop whose next floor has a Flurry', () => {
        const firstFlurry = Array.from({ length: 30 }, (_unused, index) => index + 1).find((level) => descentActForLevel(level, NEW).id !== 'gate')!;
        expect(relicShelvedAt('frenzy_dial', firstFlurry - 2, NEW)).toBe(false);
        expect(relicShelvedAt('frenzy_dial', firstFlurry - 1, NEW)).toBe(true);
        expect(relicShelvedAt('frenzy_dial', 3, OLD)).toBe(true);
        expect(relicShelvedAt('tide_heart', 3, NEW)).toBe(true);
        const shelves = (rules: number, floor: number) => Array.from({ length: 200 }, (_unused, seed) => rollStoreStock(seed * 7_919, floor, [], rules)).flat();
        expect(shelves(NEW, 3)).not.toContain('frenzy_dial');
        expect(shelves(OLD, 3)).toContain('frenzy_dial');
        expect(shelves(NEW, firstFlurry + 1)).toContain('frenzy_dial');
    });

    it('Long Look: from rules 110 a floor’s first misses light both partners until the next flip, and cost their life as ever', () => {
        const run = playing(NEW, ['long_look'], 3, { long_look: 1 });
        const after = applyMissBudget(run, missed(run));
        expect(after.lanternLitTileIds).toEqual(['a-2', 'b-2']);
        expect(missesLeft(after)).toBe(2);
        expect(after.relicTriggers?.at(-1)).toMatchObject({ id: 'long_look', effect: 'reveal', amount: 2, tileIds: ['a-2', 'b-2'] });
        // Spent for the floor after its misses.
        const spent = { ...run, relicUsesThisFloor: { long_look: LONG_LOOK_MISSES } };
        expect(applyMissBudget(spent, missed(spent)).lanternLitTileIds ?? []).toEqual([]);
        // Rules 109 light nothing.
        const old = playing(OLD, ['long_look'], 3, { long_look: 1 });
        expect(applyMissBudget(old, missed(old)).lanternLitTileIds ?? []).toEqual([]);
    });

    it('Deep Pockets: from rules 110 a miss paid from the life it adds says so; one paid under it does not', () => {
        const pocket = (rules: number, misses: number) => playing(rules, ['deep_pockets'], misses, { deep_pockets: 1 });
        const cap = missBankCap(pocket(NEW, 0));
        const paid = applyMissBudget(pocket(NEW, cap), missed(pocket(NEW, cap)));
        expect(paid.relicTriggers?.at(-1)).toMatchObject({ id: 'deep_pockets', effect: 'cap', amount: 1 });
        const under = applyMissBudget(pocket(NEW, cap - 1), missed(pocket(NEW, cap - 1)));
        expect(under.relicTriggers ?? []).toEqual([]);
        expect(applyMissBudget(pocket(OLD, cap), missed(pocket(OLD, cap))).relicTriggers ?? []).toEqual([]);
    });

    it('Glass Crown: from rules 110 it takes no life off the cap, and the Storm Crown that gave it back is no longer offered', () => {
        const crown = (rules: number): RunState => ({ ...playing(rules, ['glass_crown', 'frenzy_dial']), gold: 99 });
        expect(snowballBankCapDelta(crown(OLD))).toBe(-1);
        expect(snowballBankCapDelta(crown(NEW))).toBe(0);
        expect(missBankCap(crown(NEW))).toBe(missBankCap({ ...crown(NEW), relics: [] }));
        expect(availableFusions(crown(OLD)).map((fusion) => fusion.id)).toContain('storm_crown');
        expect(availableFusions(crown(NEW)).map((fusion) => fusion.id)).not.toContain('storm_crown');
    });

    it('says the rules-110 words on the shelf, and the rules-109 words on a rules-109 shelf', () => {
        for (const id of ['moss_heart', 'frenzy_dial', 'glass_crown', 'long_look', 'tallow_candle'] as const) {
            const shelf = (rules: number) => storeOffer({ ...playing(rules, []), storeStock: [id], gold: 99 }).find((row) => row.id === id);
            expect(shelf(NEW)?.body, id).toBe(relicText(id, { runRulesVersion: NEW }).body);
            expect(shelf(OLD)?.body, id).not.toBe(relicText(id, { runRulesVersion: NEW }).body);
        }
    });
});
