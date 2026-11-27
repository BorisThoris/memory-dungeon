import { describe, expect, it } from 'vitest';
import { createNewRun } from './game-core';
import { finishMemorizePhase } from './memorize-phase-rules';
import { applyMissBudget, missBankCap, missesLeft } from './miss-bank';
import {
    DIAL_MAX_LIVES,
    frenzyDialLivesLeft,
    isRecastRelic,
    MOSS_HEART_LIVES,
    recordFrenzyDialGrab,
    relicMissWaiver,
    TIDE_HEART_FREE_MISSES
} from './relic-decide-rules';
import { applyRelicMatch } from './relic-match-rules';
import { buyStoreItem, rollStoreStock, storeOffer } from './run-store-rules';
import { relicText, type RelicId } from './run-relic-rules';
import { availableFusions, awakenGrownRelics, buildPaidGold, relicAwakens, relicScoreFactors } from './snowball-relic-rules';
import type { RunState, Tile, TileSuit } from './contracts';

const tile = (id: string, pairKey: string, suit: TileSuit, state: Tile['state'] = 'hidden'): Tile => ({ id, pairKey, symbol: pairKey, label: pairKey, state, suit });

/** A floor in play: a 4x2 board, the first two cards turned, on the rules asked for. */
const playing = (rules: number, relics: RelicId[], suits: [TileSuit, TileSuit] = ['ember', 'moss'], misses = 3): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { runSeed: 31, gameMode: 'endless', runRulesVersionOverride: rules }));
    const tiles = [tile('a-1', 'a', suits[0], 'flipped'), tile('b-1', 'b', suits[1], 'flipped'), tile('c-1', 'c', 'bone'), tile('d-1', 'd', 'bone'), tile('a-2', 'a', suits[0]), tile('b-2', 'b', suits[1]), tile('c-2', 'c', 'bone'), tile('d-2', 'd', 'bone')];
    return {
        ...base,
        runRulesVersion: rules,
        status: 'playing',
        relics,
        missBank: [{ floor: 4, misses }],
        board: { ...base.board!, level: 4, columns: 4, rows: 2, tiles, pairCount: 4, matchedPairs: 0, flippedTileIds: ['a-1', 'b-1'] }
    };
};

const missed = (run: RunState, tries = 1): RunState => ({ ...run, stats: { ...run.stats, mismatches: run.stats.mismatches + 1, tries: run.stats.tries + tries } });

/** Two misses in a row on the same floor, the second turning the same cards. */
const twoMisses = (run: RunState): [RunState, RunState] => {
    const first = applyMissBudget(run, missed(run));
    const second = applyMissBudget(first, missed(first));
    return [first, second];
};

describe('relics that decide the run: the miss they forgive (rules 109)', () => {
    it('forgives nothing on rules 108, whatever is held', () => {
        const run = playing(108, ['second_wind', 'tide_heart', 'frenzy_dial'], ['tide', 'tide']);
        expect(relicMissWaiver(run, missed({ ...run, flurryGrabsThisFloor: 4 }))).toBeNull();
        const after = applyMissBudget(run, missed(run));
        expect(missesLeft(after)).toBe(2);
        expect(after.relicTriggers).toBeUndefined();
    });

    it('Second Wind: the first miss on a floor costs no life and says so; the second costs one', () => {
        const [first, second] = twoMisses(playing(109, ['second_wind']));
        expect(missesLeft(first)).toBe(3);
        expect(first.relicTriggers?.at(-1)).toMatchObject({ id: 'second_wind', effect: 'free_miss', amount: 1, floor: 4 });
        expect(first.relicUsesThisFloor?.second_wind).toBe(1);
        expect(missesLeft(second)).toBe(2);
        expect(second.relicTriggers).toHaveLength(1);
    });

    it('Second Wind saves a run on an empty bank, and forgives a Heavy miss whole', () => {
        const empty = playing(109, ['second_wind'], ['ember', 'moss'], 0);
        const saved = applyMissBudget(empty, missed(empty, 2));
        expect(saved.status).toBe('playing');
        expect(saved.missesSpentThisRun ?? 0).toBe(empty.missesSpentThisRun ?? 0);
        const again = applyMissBudget(saved, missed(saved));
        expect(again.status).toBe('gameOver');
    });

    it('Tide Heart: misses that turn a Tide card are free, twice a floor; one that turns none is charged', () => {
        const tide = playing(109, ['tide_heart'], ['tide', 'moss']);
        let run = tide;
        for (let i = 0; i < TIDE_HEART_FREE_MISSES; i += 1) run = applyMissBudget(run, missed(run));
        expect(missesLeft(run)).toBe(3);
        expect(run.relicTriggers?.filter((entry) => entry.id === 'tide_heart')).toHaveLength(TIDE_HEART_FREE_MISSES);
        expect(run.relicTriggers?.[0]?.tileIds).toEqual(['a-1', 'b-1']);
        expect(missesLeft(applyMissBudget(run, missed(run)))).toBe(2);
        const dry = playing(109, ['tide_heart'], ['ember', 'moss']);
        expect(missesLeft(applyMissBudget(dry, missed(dry)))).toBe(2);
    });

    it('Frenzy Dial: grabs bank lives above the cap, two per life, at most two, spent by misses', () => {
        const run = { ...playing(109, ['frenzy_dial']), flurryGrabsThisFloor: 4 };
        expect(frenzyDialLivesLeft(run)).toBe(2);
        expect(frenzyDialLivesLeft({ ...run, flurryGrabsThisFloor: 9 })).toBe(DIAL_MAX_LIVES);
        expect(frenzyDialLivesLeft({ ...run, runRulesVersion: 108 })).toBe(0);
        const [first, second] = twoMisses(run);
        const third = applyMissBudget(second, missed(second));
        expect([missesLeft(first), missesLeft(second), missesLeft(third)]).toEqual([3, 3, 2]);
        expect(frenzyDialLivesLeft(second)).toBe(0);
    });

    it('Frenzy Dial: a grab that banks a life says so, one that does not stays quiet', () => {
        const run = playing(109, ['frenzy_dial']);
        const banked = recordFrenzyDialGrab({ ...run, flurryGrabsThisFloor: 1 }, { ...run, flurryGrabsThisFloor: 2 });
        expect(banked.relicTriggers?.at(-1)).toMatchObject({ id: 'frenzy_dial', effect: 'life', amount: 1 });
        expect(recordFrenzyDialGrab({ ...run, flurryGrabsThisFloor: 2 }, { ...run, flurryGrabsThisFloor: 3 }).relicTriggers).toBeUndefined();
        expect(recordFrenzyDialGrab({ ...run, flurryGrabsThisFloor: 5 }, { ...run, flurryGrabsThisFloor: 6 }).relicTriggers).toBeUndefined();
    });

    it('spends one waiver per miss, the narrowest first', () => {
        const run = playing(109, ['tide_heart', 'second_wind'], ['tide', 'moss']);
        const first = applyMissBudget(run, missed(run));
        expect(first.relicTriggers?.at(-1)?.id).toBe('tide_heart');
        expect(first.relicUsesThisFloor?.second_wind ?? 0).toBe(0);
    });
});

describe('relics that decide the run: on a match (rules 109)', () => {
    /** The run after `a` matched: its two cards gone from play, the turn counted. */
    const matched = (run: RunState): RunState => ({
        ...run,
        turnsThisFloor: 1,
        board: { ...run.board!, matchedPairs: 1, flippedTileIds: [], tiles: run.board!.tiles.map((t) => (t.pairKey === 'a' ? { ...t, state: 'matched' as const } : t.state === 'flipped' ? { ...t, state: 'hidden' as const } : t)) },
        lanternLitTileIds: []
    });
    const input = (run: RunState) => ({ suit: run.board!.tiles[0]!.suit, matchedTileIds: ['a-1', 'a-2'], candleLitTileIds: [] as string[] });

    it('Cinder Heart lights the face-down cards beside an Ember match, and nothing on rules 108 or for another element', () => {
        const run = playing(109, ['cinder_heart'], ['ember', 'moss']);
        const after = applyRelicMatch(run, matched(run), input(run));
        const lit = after.lanternLitTileIds;
        expect(lit.length).toBeGreaterThan(0);
        expect(lit.length).toBeLessThanOrEqual(3);
        expect(lit.every((id) => after.board!.tiles.find((t) => t.id === id)?.state === 'hidden')).toBe(true);
        expect(after.relicTriggers?.at(-1)).toMatchObject({ id: 'cinder_heart', effect: 'light', amount: lit.length, tileIds: lit });
        const old = playing(108, ['cinder_heart'], ['ember', 'moss']);
        expect(applyRelicMatch(old, matched(old), input(old))).toEqual(matched(old));
        const moss = playing(109, ['cinder_heart'], ['moss', 'ember']);
        expect(applyRelicMatch(moss, matched(moss), input(moss)).lanternLitTileIds).toEqual([]);
    });

    it('Bone Heart shows one face-down card after a Bone match, the same one for the same seed', () => {
        const run = playing(109, ['bone_heart'], ['bone', 'moss']);
        const after = applyRelicMatch(run, matched(run), input(run));
        expect(after.lanternLitTileIds).toHaveLength(1);
        expect(after.board!.tiles.find((t) => t.id === after.lanternLitTileIds[0])?.state).toBe('hidden');
        expect(after.relicTriggers?.at(-1)).toMatchObject({ id: 'bone_heart', effect: 'reveal', amount: 1 });
        expect(applyRelicMatch(run, matched(run), input(run)).lanternLitTileIds).toEqual(after.lanternLitTileIds);
    });

    it('Moss Heart gives back a lost life twice a floor, never past the cap, and spends nothing at the cap', () => {
        const run = playing(109, ['moss_heart'], ['moss', 'ember'], 1);
        let current = matched(run);
        for (let i = 0; i < MOSS_HEART_LIVES + 1; i += 1) current = applyRelicMatch(run, current, input(run));
        expect(missesLeft(current)).toBe(1 + MOSS_HEART_LIVES);
        expect(current.relicUsesThisFloor?.moss_heart).toBe(MOSS_HEART_LIVES);
        const full = playing(109, ['moss_heart'], ['moss', 'ember'], 1);
        const capped = { ...matched(full), missBank: [{ floor: 4, misses: missBankCap(full) }] };
        const after = applyRelicMatch(full, capped, input(full));
        expect(missesLeft(after)).toBe(missBankCap(full));
        expect(after.relicUsesThisFloor?.moss_heart ?? 0).toBe(0);
        expect(after.relicTriggers).toBeUndefined();
    });

    it('records the Tallow Candle lighting on rules 109 only', () => {
        const run = playing(109, ['tallow_candle']);
        expect(applyRelicMatch(run, matched(run), { ...input(run), candleLitTileIds: ['c-1'] }).relicTriggers?.at(-1)).toMatchObject({ id: 'tallow_candle', effect: 'light', tileIds: ['c-1'] });
        const old = playing(108, ['tallow_candle']);
        expect(applyRelicMatch(old, matched(old), { ...input(old), candleLitTileIds: ['c-1'] }).relicTriggers).toBeUndefined();
    });
});

describe('relics that decide the run: what retires (rules 109)', () => {
    it('recasts the Hearts and the Dial, not the greed pieces', () => {
        expect(isRecastRelic({ runRulesVersion: 109 }, 'cinder_heart')).toBe(true);
        expect(isRecastRelic({ runRulesVersion: 108 }, 'cinder_heart')).toBe(false);
        expect(isRecastRelic({ runRulesVersion: 109 }, 'minted_halo')).toBe(false);
    });

    it('takes the Hearts and the Dial out of the score build, so the build pays only on what is left', () => {
        const held = { relics: ['cinder_heart', 'frenzy_dial', 'glass_crown'] as RelicId[], elementMatchesThisRun: { ember: 20 }, flurryGrabsThisRun: 10, cleanFloorStreak: 2 };
        expect(relicScoreFactors({ ...held, runRulesVersion: 108 }).map((entry) => entry.id)).toEqual(['cinder_heart', 'frenzy_dial', 'glass_crown']);
        expect(relicScoreFactors({ ...held, runRulesVersion: 109 }).map((entry) => entry.id)).toEqual(['glass_crown']);
        expect(buildPaidGold({ ...held, runRulesVersion: 109 }, 10)).toBe(15);
    });

    it('retires Twin Hearts and the Gilded Heart, and the Hearts’ and Dial’s awakenings', () => {
        const run = { relics: ['cinder_heart', 'tide_heart', 'minted_halo'] as RelicId[], gold: 40, elementMatchesThisRun: { ember: 30 } };
        expect(availableFusions({ ...run, runRulesVersion: 108 }).map((fusion) => fusion.id)).toEqual(['twin_hearts', 'gilded_heart']);
        expect(availableFusions({ ...run, runRulesVersion: 109 })).toEqual([]);
        expect((awakenGrownRelics({ ...run, runRulesVersion: 109 }) as { awakened?: RelicId[] }).awakened ?? []).toEqual(['minted_halo']);
        expect((awakenGrownRelics({ ...run, runRulesVersion: 108 }) as { awakened?: RelicId[] }).awakened).toEqual(['cinder_heart', 'minted_halo']);
        expect(relicAwakens({ runRulesVersion: 109 }, 'tide_heart')).toBe(false);
        expect(relicAwakens({ runRulesVersion: 109 }, 'glass_crown')).toBe(true);
    });

    it('says what each relic does under the run’s rules', () => {
        expect(relicText('moss_heart', { runRulesVersion: 108 }).body).toContain('3%');
        expect(relicText('moss_heart', { runRulesVersion: 109 }).body).toContain('life');
        expect(relicText('minted_halo', { runRulesVersion: 109 })).toEqual(relicText('minted_halo', { runRulesVersion: 108 }));
    });
});

describe('the rules-109 stop', () => {
    it('draws Second Wind only from rules 109, and leaves older shelves as they were', () => {
        const seen = (rules: number) => new Set(Array.from({ length: 40 }, (_, floor) => rollStoreStock(5, floor * 3, [], rules)).flat());
        expect(seen(108).has('second_wind')).toBe(false);
        expect(seen(109).has('second_wind')).toBe(true);
    });

    it('sells a life for the gold held, once a stop, when the bank is short and the purse cannot pay (R11)', () => {
        const run = { ...playing(109, []), gold: 1, storeStock: undefined, missBank: [{ floor: 4, misses: 1 }] };
        const row = storeOffer(run).find((entry) => entry.id === 'miss')!;
        expect(row).toMatchObject({ price: 1, blocked: null, mercy: true });
        const bought = buyStoreItem(run, 'miss')!;
        expect(missesLeft(bought)).toBe(2);
        expect(bought.gold).toBe(0);
        expect(storeOffer(bought).find((entry) => entry.id === 'miss')).toMatchObject({ blocked: 'gold' });
        const old = { ...run, runRulesVersion: 108 };
        expect(storeOffer(old).find((entry) => entry.id === 'miss')).toMatchObject({ blocked: 'gold' });
        expect(storeOffer(old).find((entry) => entry.id === 'miss')?.mercy).toBeUndefined();
    });

    it('describes the recast relics on the shelf the rules-109 way', () => {
        const run = { ...playing(109, []), gold: 50, storeStock: undefined };
        expect(storeOffer(run).find((entry) => entry.id === 'tide_heart')?.body).toContain('Tide card');
        expect(storeOffer(run).find((entry) => entry.id === 'second_wind')).toMatchObject({ price: 10, blocked: null });
        expect(storeOffer({ ...run, runRulesVersion: 108 }).find((entry) => entry.id === 'second_wind')).toBeUndefined();
    });
});
