import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { flipTile, resolveBoardTurn } from './game';
import { runComboHeatPerks } from './combo-heat-perks';
import { missesLeft } from './miss-bank';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import { bellowsHeatStage, bellowsPerkCombo, fuseCordTier, KINDLING_POOL_FROM, POWDER_KEG_MISS_COST, POWDER_KEG_PAIRS } from './relic-pool-kindling';
import { room } from './test-hall-kit';

/**
 * The kindling relics (rules 119, `relic-pool-kindling.ts`) through the real turn seams. This file readies all three,
 * whatever the shipped ready list says, so the rules stay tested while a relic is held back.
 */
vi.mock('./relic-pool-kindling', async (importOriginal) => {
    const actual = await importOriginal<{ KINDLING_POOL_HOOKS: readonly RelicPoolHook[] }>();
    return { ...actual, KINDLING_POOL_READY: actual.KINDLING_POOL_HOOKS.map((hook) => hook.id) };
});

const IDS = ['bellows', 'fuse_cord', 'powder_keg'] as const;
const turn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));
const triggersOf = (run: RunState, id: RelicId) => (run.relicTriggers ?? []).filter((t) => t.id === id);
const removed = (run: RunState, pairKey: string): boolean => (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey).every((t) => t.state === 'removed');

/** The Fuse Cord's floor: the `a` pair beside the `b` pair, both Ember, and two more Ember pairs below so nothing drops. */
const FUSE_FLOOR = ['a:e b:e c:t d:m', 'a:e b:e c:t d:m', 'i:e j:e k:b l:b', 'i:e j:e k:b l:b'];
/** The Keg's floor: seven Ember pairs in one clump, more than Fever's cap of four. */
const KEG_FLOOR = ['a:e b:e c:e d:e e:e x:t', 'a:e b:e c:e d:e e:e x:t', 'f:e g:e h:m i:m j:b y:t', 'f:e g:e h:m i:m j:b y:t'];
/** Mixed elements, so a match has face-down cards beside it to light. */
const MIXED_FLOOR = ['a:e b:t c:m d:b', 'e:m f:b g:e h:t', 'b:t a:e d:b c:m', 'f:b e:m h:t g:e'];

const at = (rows: readonly string[], relics: RelicId[], { streak = 0, rules = KINDLING_POOL_FROM, misses = 4 } = {}): RunState =>
    room(rows, { misses, streak, run: { relics, runRulesVersion: rules } });

describe('the kindling relics (rules 119)', () => {
    it('are ready in this file, and act and shelve only from rules 119', () => {
        for (const id of IDS) {
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(relicPoolOffered(id, KINDLING_POOL_FROM), id).toBe(true);
            expect(relicPoolOffered(id, KINDLING_POOL_FROM - 1), id).toBe(false);
            expect(poolRelicLive(at(FUSE_FLOOR, [id]), id)).toBe(true);
            expect(poolRelicLive(at(FUSE_FLOOR, [id], { rules: KINDLING_POOL_FROM - 1 }), id)).toBe(false);
        }
        // On rules 118 none of them answers: no pop past the rung, no light at Warm, a Fever miss at its plain cost.
        const fuse = turn(at(FUSE_FLOOR, ['fuse_cord'], { rules: KINDLING_POOL_FROM - 1 }), 'a-1', 'a-2');
        expect(removed(fuse, 'b')).toBe(false);
        expect(runComboHeatPerks(at(MIXED_FLOOR, ['bellows'], { streak: 3, rules: KINDLING_POOL_FROM - 1 })).afterglow).toBe(0);
        const keg = at(KEG_FLOOR, ['powder_keg'], { streak: 10, rules: KINDLING_POOL_FROM - 1 });
        expect(missesLeft(turn(keg, 'x-1', 'y-1'))).toBe(missesLeft(keg)! - 1);
    });

    it('Bellows reads the heat one stage hotter from Warm, and only the perks', () => {
        expect(bellowsHeatStage(0)).toBe('cold');
        expect(bellowsHeatStage(2)).toBe('cold');
        expect(bellowsHeatStage(3)).toBe('hot');
        expect(bellowsHeatStage(6)).toBe('blazing');
        expect(bellowsHeatStage(10)).toBe('inferno');
        expect(bellowsHeatStage(40)).toBe('legendary');
        expect(bellowsPerkCombo(3)).toBe(6);
        expect(bellowsPerkCombo(0)).toBe(0);
        expect(bellowsPerkCombo(30)).toBe(30);
        const warm = at(MIXED_FLOOR, ['bellows'], { streak: 3 });
        expect(runComboHeatPerks(warm)).toMatchObject({ stage: 'hot', afterglow: 1 });
        expect(runComboHeatPerks(at(MIXED_FLOOR, [], { streak: 3 }))).toMatchObject({ stage: 'warm', afterglow: 0 });
        expect(runComboHeatPerks(at(MIXED_FLOOR, ['bellows'], { streak: 0 }))).toMatchObject({ stage: 'cold', afterglow: 0 });
        // A match at Warm lights one card beside it, and says so; without the Bellows it lights none.
        const lit = turn(warm, 'a-1', 'a-2');
        expect(lit.lanternLitTileIds).toHaveLength(1);
        expect(triggersOf(lit, 'bellows').map((t) => [t.effect, t.amount])).toEqual([['light', 1]]);
        expect(turn(at(MIXED_FLOOR, [], { streak: 3 }), 'a-1', 'a-2').lanternLitTileIds).toEqual([]);
    });

    it('Fuse Cord pops the floor’s first match one rung higher, and only the first', () => {
        expect(fuseCordTier('none')).toBe('clean');
        expect(fuseCordTier('sharp')).toBe('fever');
        expect(fuseCordTier('fever')).toBe('fever');
        const first = turn(at(FUSE_FLOOR, ['fuse_cord']), 'a-1', 'a-2');
        expect(removed(first, 'b')).toBe(true);
        expect(removed(first, 'i')).toBe(false);
        expect(triggersOf(first, 'fuse_cord').map((t) => [t.effect, t.amount])).toEqual([['pop', 1]]);
        // Without the Cord the first link pops nothing.
        expect(removed(turn(at(FUSE_FLOOR, []), 'a-1', 'a-2'), 'b')).toBe(false);
        // The floor's second match is at its own rung: the Cord says nothing.
        const second = turn(first, 'c-1', 'c-2');
        expect(triggersOf(second, 'fuse_cord')).toHaveLength(1);
        // A first match after another (a miss between) still is not the floor's first.
        const late = turn(turn(at(FUSE_FLOOR, ['fuse_cord']), 'c-1', 'c-2'), 'a-1', 'a-2');
        expect(removed(late, 'b')).toBe(false);
        expect(triggersOf(late, 'fuse_cord')).toEqual([]);
    });

    it('Powder Keg widens a Fever pop and makes a Fever miss dearer', () => {
        const keg = at(KEG_FLOOR, ['powder_keg'], { streak: 10 });
        const popped = turn(keg, 'a-1', 'a-2');
        expect(triggersOf(popped, 'powder_keg').map((t) => [t.effect, t.amount])).toEqual([['pop', POWDER_KEG_PAIRS]]);
        const plain = turn(at(KEG_FLOOR, [], { streak: 10 }), 'a-1', 'a-2');
        expect((popped.board?.matchedPairs ?? 0) - (plain.board?.matchedPairs ?? 0)).toBe(POWDER_KEG_PAIRS);
        // A miss at Fever costs one more, and the board is told.
        const missed = turn(keg, 'x-1', 'y-1');
        expect(missesLeft(missed)).toBe(missesLeft(keg)! - 1 - POWDER_KEG_MISS_COST);
        expect(triggersOf(missed, 'powder_keg').map((t) => [t.effect, t.amount])).toEqual([['loss', POWDER_KEG_MISS_COST]]);
        // Below Fever it changes nothing.
        const cold = at(KEG_FLOOR, ['powder_keg'], { streak: 0 });
        expect(missesLeft(turn(cold, 'x-1', 'y-1'))).toBe(missesLeft(cold)! - 1);
        expect(triggersOf(turn(cold, 'a-1', 'a-2'), 'powder_keg')).toEqual([]);
    });
});
