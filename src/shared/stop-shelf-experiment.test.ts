import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GAME_RULES_VERSION, type RelicId } from './contracts';
import { isRelicId } from './run-relic-rules';
import { rollStopOfferRanks, rollStoreStock } from './run-store-rules';
import { soakRun, INFORMED_SOAK_PLAYERS } from './run-soak';
import { drawStopShelf, noteStopShelfSeen, STOP_SHELF_EXPERIMENT, STOP_SHELF_RELICS, stopActForLevel, stopShelfRng, withStopShelfExperiment } from './stop-choice-rules';
import { parseShelfExperiment } from '../../scripts/soak-store-ablation';

/**
 * The shelf-growth experiment (2026-12-15, `yarn soak --ablate-store --shelf-draw=unseen-first --shelf-places=4`) is
 * measurement only: by default every shelf draws exactly as before it existed.
 */
const drawsHash = (): string => {
    const hash = createHash('sha256');
    for (let seed = 1; seed <= 120; seed += 1)
        for (let floor = 3; floor <= 60; floor += 3) {
            const owned: RelicId[] = seed % 3 === 0 ? ['tallow_candle', 'pendulum'] : [];
            const aside: RelicId | undefined = seed % 5 === 0 ? 'deep_pockets' : undefined;
            const stock = rollStoreStock(seed * 7_919 + 1, floor, owned, GAME_RULES_VERSION, seed % 2 === 0, aside, aside ? 2 : undefined);
            const ranks = rollStopOfferRanks(seed * 7_919 + 1, floor, owned, GAME_RULES_VERSION, seed % 2 === 0, aside, aside ? 2 : undefined);
            const shelf = stock.filter(isRelicId);
            const reroll = drawStopShelf({
                rng: stopShelfRng(seed, floor, 1),
                candidates: [...shelf, 'flint', 'moss_heart', 'compass_needle', 'bellows', 'lodestone', 'second_wind'],
                held: owned,
                act: stopActForLevel(floor, GAME_RULES_VERSION),
                avoid: shelf,
                rulesVersion: GAME_RULES_VERSION
            });
            hash.update(`${seed}:${floor}:${stock.join(',')}|${JSON.stringify(ranks)}|${reroll.join(',')}\n`);
        }
    return hash.digest('hex');
};

/**
 * The same draws on the tree before the experiment existed (8884b2cc, rules 127). A rules change that moves the shelf moves
 * this too: re-pin it from a checkout without the change, never from this one.
 */
const DRAWS_BEFORE_THE_EXPERIMENT = 'd1cbde8287ca46d000f5585a473cc2afb59c52429019e26906a442f18e4f36cb';

describe('the shelf-growth experiment (measurement only)', () => {
    it('defaults off: three places, no preference, and the draws of the tree before it', () => {
        expect(STOP_SHELF_EXPERIMENT.places).toBe(STOP_SHELF_RELICS);
        expect(STOP_SHELF_EXPERIMENT.unseenFirst).toBe(false);
        expect(parseShelfExperiment(undefined, undefined)).toEqual({ places: STOP_SHELF_RELICS, unseenFirst: false });
        expect(parseShelfExperiment('today', undefined)).toEqual({ places: STOP_SHELF_RELICS, unseenFirst: false });
        expect(() => parseShelfExperiment('fresh', undefined)).toThrow();
        expect(() => parseShelfExperiment(undefined, '0')).toThrow();
        // Off, a shelf the soak noted is not remembered, so it cannot steer a draw.
        noteStopShelfSeen(['flint', 'moss_heart']);
        expect(STOP_SHELF_EXPERIMENT.seen.size).toBe(0);
        expect(drawsHash()).toBe(DRAWS_BEFORE_THE_EXPERIMENT);
    });

    it('a fourth place fills four, and the shipped draw comes back after it, even after a throw', async () => {
        await withStopShelfExperiment({ places: 4 }, () => {
            const shelf = rollStoreStock(31_337, 3, [], GAME_RULES_VERSION).filter(isRelicId);
            expect(shelf).toHaveLength(4);
            expect(drawsHash()).not.toBe(DRAWS_BEFORE_THE_EXPERIMENT);
        });
        await expect(withStopShelfExperiment({ places: 4, unseenFirst: true }, () => {
            throw new Error('mid-run');
        })).rejects.toThrow('mid-run');
        expect(STOP_SHELF_EXPERIMENT).toMatchObject({ places: STOP_SHELF_RELICS, unseenFirst: false });
        expect(STOP_SHELF_EXPERIMENT.seen.size).toBe(0);
        expect(drawsHash()).toBe(DRAWS_BEFORE_THE_EXPERIMENT);
    });

    it('unseen-first draws past a shelf already shown, and only reads what the soak noted', async () => {
        await withStopShelfExperiment({ unseenFirst: true }, () => {
            const first = rollStoreStock(31_337, 6, [], GAME_RULES_VERSION).filter(isRelicId);
            // Nothing noted yet: the shipped draw, and drawing it again changes nothing.
            expect(rollStoreStock(31_337, 6, [], GAME_RULES_VERSION).filter(isRelicId)).toEqual(first);
            noteStopShelfSeen(first);
            const next = rollStoreStock(31_337, 6, [], GAME_RULES_VERSION).filter(isRelicId);
            expect(next).toHaveLength(STOP_SHELF_RELICS);
            expect(next.filter((id) => first.includes(id))).toEqual([]);
        });
    });

    it('a whole soak run under unseen-first is shown more distinct relics than the shipped draw', async () => {
        const distinct = (): number => {
            const report = soakRun({ seed: 31_337, player: INFORMED_SOAK_PLAYERS['informed-careful'], playerName: 'informed-careful', maxFloors: 30, maxActions: 12_000, storeArm: 'normal' });
            return Object.values(report.relicLedger).filter((record) => (record?.offered ?? 0) > 0).length;
        };
        const today = distinct();
        const unseen = await withStopShelfExperiment({ unseenFirst: true }, distinct);
        expect(unseen).toBeGreaterThan(today);
        expect(distinct()).toBe(today);
    }, 120_000);
});
