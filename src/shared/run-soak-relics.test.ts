import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { GAME_RULES_VERSION, type RelicId } from './contracts';
import { descentLengthFor } from './descent-length-rules';
import { evolvingSoakPlayer, flagRelicValues, INFORMED_SOAK_PLAYERS, SOAK_PLAYERS, soakActOf, soakPoolPurchases, soakRelicMeasure, soakRun, storeRelicPool, type SoakRelicValue, type SoakRunReport, type SoakStoreArm } from './run-soak';
import { relicRarity, STOP_CHOICE_FROM } from './stop-choice-rules';
import { TRAIT_CHARGES_FROM } from './trait-sighting';
import { RARITY_RANKS_FROM } from './rarity-rank-rules';
import { censusTimeout } from '../test/censusTimeout';
import { heldBackRelics, PICK_SHARE_JUDGED_BY_VALUE, pickShareBar, pickShareLow, runRelicValue, withRelicsReady, withRelicsUnready } from '../../scripts/soak-relic-value';
import { ABLATION_BUYER_VALUES, ablationPickShares, applyAblationBuyer, parseReady, parseUnready } from '../../scripts/soak-store-ablation';
import { relicDesign } from './relic-design-rules';
import { RELIC_POOL_READY } from './relic-pool-rules';

/** The most seeds (each played by every soak player) the ST-4 test plays looking for a purchase of every ready pool relic. */
const POOL_SOAK_SEED_CAP = 8;
/**
 * Not rare, yet seldom bought by the soak players, so it may need the buyer that wants only it. Hot Streak (uncommon): with
 * the shelf at 27 (rules 120) the ablation's informed buyers took it in 1 of 200 runs each, 0% of first purchases, and
 * no soak player bought it in 12 seeds here (measured 2026-12-09); it was already under the 1/(2N) pick-share bar at 25.
 * The cause is the buyer, not the pool's size (the shelf dilution study, 2026-12-09, 400 seeds on two bases): it is shelved
 * only on a streak and acts on gold, which the planned buyer ranks below lives, knowledge and mistakes, so the average player
 * took it in 1 run of 100 with the shelf at 21 as at 27 (offered 20 and 21 times, affordable 11 and 12, per 100 runs).
 * Stasis Anchor (uncommon): at rules 121, whose reseed moves every floor, no soak player bought it in 8 seeds here; the
 * rules-121 ablation's informed buyers took it in 1-2% of first purchases (under the 1.85% bar of a 27-relic shelf).
 */
const POOL_SOAK_SELDOM_BOUGHT: readonly RelicId[] = ['hot_streak', 'stasis_anchor'];
/** The most seeds a buyer that wants only a still-unbought rare relic plays to buy it (it took one for Blood Price). */
const POOL_SOAK_TARGET_SEEDS = 12;

/*
 * The relic-value instruments of the run soak (`run-soak.ts`), split from `run-soak.test.ts` so the two halves
 * run on separate cores of vitest's census project (`vitest.config.mts`): together they were a four-minute file,
 * the census tail.
 */

describe('the relic-value instruments (R7, R9, R14)', () => {
    const informed = INFORMED_SOAK_PLAYERS['informed-careful'];
    const pool = storeRelicPool();

    it('knows the shelf: every relic a stop can sell, and none the Curio gives', () => {
        expect(pool.length).toBeGreaterThanOrEqual(10);
        expect(pool).toEqual(expect.arrayContaining(['deep_pockets', 'long_look', 'tallow_candle', 'second_wind']));
        expect(pool).not.toContain('misers_purse');
        expect(soakActOf(1, GAME_RULES_VERSION)).toBe('gate');
        expect(soakActOf(descentLengthFor(GAME_RULES_VERSION) + 1, GAME_RULES_VERSION)).toBe('endless');
    });

    it('gives a relic free at the first stop, with the store off, and dates its payback', () => {
        const runs = [7_001, 7_002, 7_003].map((seed) => ({
            base: soakRun({ seed, player: informed, playerName: 'informed-careful', maxFloors: 7, storeArm: 'none' }),
            given: soakRun({ seed, player: informed, playerName: 'informed-careful', maxFloors: 7, storeArm: 'none', giftRelic: 'tallow_candle' })
        }));
        for (const { base, given } of runs) {
            expect(given.violations).toEqual([]);
            expect(given.purchases).toBe(0);
            if (given.stops.length === 0) continue;
            const record = given.relicLedger.tallow_candle!;
            // Given after the first stop's floor, through the store's purchase, with the purse untouched.
            expect(record.gifted).toBe(true);
            expect(record.boughtFloor).toBe(given.stops[0]!.floor);
            expect(given.stops[0]!.bought).toEqual(['tallow_candle']);
            expect(given.stops[0]!.gold).toBe(base.stops[0]!.gold);
            // The Candle pays on the next floor's first match (`trigger`): one floor after the stop.
            if (given.floorsCleared > given.stops[0]!.floor) expect(record.paybackFloor).toBe(record.boughtFloor! + 1);
        }
        expect(runs.filter(({ given }) => given.relicLedger.tallow_candle!.paybackFloor != null).length, 'no gifted run reached its payback').toBeGreaterThan(0);
        // Up to the stop the twin runs are the same run.
        expect(runs.every(({ base, given }) => base.floorStarts[0]!.bank === given.floorStarts[0]!.bank)).toBe(true);
    });

    it('plays the relics on a streak (rules 112): the Purse given only after a clean floor, winning and losing; the Dial and the Tide Heart firing', () => {
        const average = INFORMED_SOAK_PLAYERS['informed-average'];
        const purse = [8_001, 8_002, 8_003, 8_004, 8_005, 8_006].map((seed) => soakRun({ seed, player: average, playerName: 'informed-average', maxFloors: 14, storeArm: 'none', giftRelic: 'gamblers_purse' }));
        for (const report of purse) {
            expect(report.violations).toEqual([]);
            const record = report.relicLedger.gamblers_purse!;
            if (!record.gifted) continue;
            // Given at the first stop whose floor was cleared without a miss: the stop's own floor shows it.
            expect(report.stops.find((stop) => stop.floor === record.boughtFloor)?.bought).toContain('gamblers_purse');
        }
        expect(purse.some((report) => report.relicLedger.gamblers_purse!.gifted), 'no run reached a stop on a streak').toBe(true);
        expect(purse.reduce((sum, report) => sum + report.relicLedger.gamblers_purse!.won, 0), 'the Purse never won').toBeGreaterThan(0);
        expect(purse.reduce((sum, report) => sum + report.relicLedger.gamblers_purse!.lost, 0), 'the Purse never lost').toBeGreaterThan(0);
        for (const id of ['frenzy_dial', 'tide_heart'] as const) {
            const runs = [8_101, 8_102, 8_103].map((seed) => soakRun({ seed, player: average, playerName: 'informed-average', maxFloors: 8, storeArm: 'none', giftRelic: id }));
            expect(runs.flatMap((report) => report.violations)).toEqual([]);
            expect(runs.reduce((sum, report) => sum + report.relicLedger[id]!.triggers, 0), `${id} never fired`).toBeGreaterThan(0);
        }
    });

    it('buys every ready pool relic somewhere across the soak players, and counts it in the report (ST-4, rules 114)', () => {
        // The requirement grows as the families mark relics ready. Seeds are played, every player each, until each ready
        // relic has been bought at a stop, up to a cap: a rare relic, or a gamble shelved only on a streak, can take a while.
        const players = Object.entries({ ...SOAK_PLAYERS, ...INFORMED_SOAK_PLAYERS });
        const reports: ReturnType<typeof soakRun>[] = [];
        let missing = soakPoolPurchases(reports).map((entry) => entry.id);
        for (let index = 0; index < POOL_SOAK_SEED_CAP && missing.length > 0; index += 1) {
            for (const [name, player] of players) reports.push(soakRun({ seed: 31_337 + index * 7_919, player, playerName: name, maxFloors: 30 }));
            missing = soakPoolPurchases(reports).filter((entry) => entry.bought === 0).map((entry) => entry.id);
        }
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
        /*
         * With all eighteen ready (2026-11-30) a rare relic can outlast any sane cap: over 60 seeds (480 runs) Blood Price
         * was shelved 84 times, affordable 22, bought 5, first on the 45th seed; every other relic by the fifth. So a relic
         * the soak players have not bought by the cap is bought by a buyer that wants only it (the `value` buyer, from a
         * real seeded shelf with its own gold, never a gift), which proves it can be bought; and only a rare one may need
         * that, so a common or uncommon relic nobody buys still fails here. Blood Price: the careful value buyer takes it
         * on its first seed (measured 2026-11-30).
         */
        const wanted: RelicId[] = [];
        for (const id of missing) {
            // A relic judged under the value buyer (`PICK_SHARE_JUDGED_BY_VALUE`) is seldom taken by the category order by design.
            if (!POOL_SOAK_SELDOM_BOUGHT.includes(id) && PICK_SHARE_JUDGED_BY_VALUE[id] == null) expect(relicRarity(id), `${id} is not rare, yet no soak player bought it in ${POOL_SOAK_SEED_CAP} seeds`).toBe('rare');
            const player = { ...SOAK_PLAYERS.careful, buyer: 'value' as const, relicValue: { [id]: 1 } };
            for (let index = 0; index < POOL_SOAK_TARGET_SEEDS && !wanted.includes(id); index += 1) {
                const report = soakRun({ seed: 61_001 + index * 7_919, player, playerName: `wants-${id}`, maxFloors: 30 });
                expect(report.violations).toEqual([]);
                if (soakPoolPurchases([report]).some((entry) => entry.id === id && entry.bought > 0)) wanted.push(id);
            }
        }
        expect(missing.filter((id) => !wanted.includes(id)), 'never bought, even by a buyer that wants nothing else').toEqual([]);
    }, censusTimeout(300_000));

    it('plays the risk relics (rules 114): each fires when given, Hot Streak wins and loses gold, and none breaks an invariant', () => {
        const average = INFORMED_SOAK_PLAYERS['informed-average'];
        // The three that ship; the Clean Sweep is held back at rules 114 (`RISK_POOL_READY`), so given, it never acts.
        for (const id of ['hot_streak', 'blood_price', 'mend_thread'] as const) {
            const runs = [8_201, 8_202, 8_203, 8_204, 8_205, 8_206].map((seed) => soakRun({ seed, player: average, playerName: 'informed-average', maxFloors: 14, storeArm: 'none', giftRelic: id }));
            expect(runs.flatMap((report) => report.violations)).toEqual([]);
            expect(runs.some((report) => report.relicLedger[id]!.gifted), `${id} was never given`).toBe(true);
            expect(runs.reduce((sum, report) => sum + report.relicLedger[id]!.triggers, 0), `${id} never fired`).toBeGreaterThan(0);
            if (id === 'hot_streak') {
                expect(runs.reduce((sum, report) => sum + report.relicLedger[id]!.won, 0), 'Hot Streak never won').toBeGreaterThan(0);
                expect(runs.reduce((sum, report) => sum + report.relicLedger[id]!.lost, 0), 'Hot Streak never lost').toBeGreaterThan(0);
            }
        }
    });

    it('makes every stop a choice (rules 113): rerolls, sales and set-asides happen, each counted, and older rules report none', () => {
        const players = { careful: SOAK_PLAYERS.careful, average: SOAK_PLAYERS.average, ...INFORMED_SOAK_PLAYERS };
        const tallies = Object.entries(players).flatMap(([name, player]) =>
            Array.from({ length: 4 }, (_unused, index) => soakRun({ seed: 17_011 + index * 7_919, player, playerName: name, maxFloors: 24 }))
        );
        expect(tallies.flatMap((report) => report.violations)).toEqual([]);
        const sum = (key: keyof NonNullable<(typeof tallies)[number]['stopChoice']>): number => tallies.reduce((total, report) => total + (report.stopChoice?.[key] ?? 0), 0);
        expect(sum('stops')).toBeGreaterThan(0);
        expect(sum('rerolls'), 'no player ever rerolled').toBeGreaterThan(0);
        expect(sum('sells'), 'no player ever sold a relic').toBeGreaterThan(0);
        expect(sum('setAsides'), 'no player ever set a relic aside').toBeGreaterThan(0);
        expect(sum('returned'), 'no set-aside relic ever came back').toBeGreaterThan(0);
        expect(sum('worksWithOffered'), 'no shelf ever offered a relic that works with the build').toBeGreaterThan(0);
        expect(sum('stopsWithChoice')).toBeLessThanOrEqual(sum('stops'));
        // The planned buyer's choices are rules, not dice: it rerolls a shelf with nothing it wants, and sells for one it needs more.
        const planned = tallies.filter((report) => report.stopChoice && report.memory != null);
        expect(planned.some((report) => report.stopChoice!.rerolls + report.stopChoice!.sells + report.stopChoice!.setAsides > 0)).toBe(true);
        const old = soakRun({ seed: 17_011, player: SOAK_PLAYERS.average, playerName: 'average', maxFloors: 12, rulesVersion: STOP_CHOICE_FROM - 1 });
        expect(old.stopChoice).toBeUndefined();
    });

    it('splits the rules-113 store at rules 115: no-held-ranks never buys a held relic\'s ranks row, no-choices never rerolls, sells or sets aside', () => {
        // Played at rules 115, the last rules with a ranks row (rules 116 sells no rank, `rarity-rank-rules.ts`). With the rules-114 pool on the shelf the normal store
        // buys a held relic's ranks on 3 of these ten seeds (indexes 3, 6 and 9; measured 2026-11-30), where three seeds
        // had been enough at rules 113 (2 0 0 on the first three): fewer seeds would find no ranks buy to split off.
        const play = (storeArm: SoakStoreArm) =>
            Array.from({ length: 10 }, (_unused, index) => soakRun({ seed: 17_011 + index * 7_919, player: informed, playerName: 'informed-careful', maxFloors: 18, storeArm, rulesVersion: RARITY_RANKS_FROM - 1 }));
        const sum = (reports: ReturnType<typeof play>, key: keyof NonNullable<ReturnType<typeof play>[number]['stopChoice']>): number => reports.reduce((total, report) => total + (report.stopChoice?.[key] ?? 0), 0);
        const normal = play('normal');
        const noRanks = play('no-held-ranks');
        const noChoices = play('no-choices');
        const neither = play('no-ranks-no-choices');
        for (const reports of [normal, noRanks, noChoices, neither]) expect(reports.flatMap((report) => report.violations)).toEqual([]);
        // The normal store buys from the ranks row and makes choices; each split arm drops exactly its part.
        expect(sum(normal, 'heldRankBuys'), 'the normal store never bought a held relic\'s ranks').toBeGreaterThan(0);
        expect(sum(normal, 'rerolls') + sum(normal, 'sells') + sum(normal, 'setAsides')).toBeGreaterThan(0);
        expect(sum(noRanks, 'heldRankBuys')).toBe(0);
        expect(sum(noRanks, 'rerolls') + sum(noRanks, 'sells') + sum(noRanks, 'setAsides')).toBeGreaterThan(0);
        expect(sum(noChoices, 'rerolls') + sum(noChoices, 'sells') + sum(noChoices, 'setAsides')).toBe(0);
        expect(sum(noChoices, 'heldRankBuys')).toBeGreaterThan(0);
        expect(sum(neither, 'heldRankBuys') + sum(neither, 'rerolls') + sum(neither, 'sells') + sum(neither, 'setAsides')).toBe(0);
        // They are not the normal store under another name.
        const runsOf = (reports: ReturnType<typeof play>) => JSON.stringify(reports.map((report) => [report.floorsCleared, report.purchases, report.goldAtEnd]));
        expect(runsOf(noRanks)).not.toBe(runsOf(normal));
        expect(runsOf(noChoices)).not.toBe(runsOf(normal));
    }, censusTimeout(300_000));

    it('buys ranked relics at the rarity they were found at (rules 116), counts them by rarity, and buys no rank', () => {
        const players = { careful: SOAK_PLAYERS.careful, average: SOAK_PLAYERS.average, ...INFORMED_SOAK_PLAYERS };
        /*
         * Seeds are played, every player each, from four up to twelve, until an uncommon or rare ranked relic is bought: it
         * is rarer than a common one, and each rules bump reseeds the draw. Measured 2026-12-10 on these seeds: four gave
         * one at rules 122 and none at 123 (the Pendulum's reseed); twelve give 8 at either (122: 25/7/1, 123: 25/6/2).
         */
        const reports: ReturnType<typeof soakRun>[] = [];
        const boughtAt = (rank: number): number => reports.reduce((sum, report) => sum + report.rankedOffersBought[rank]!, 0);
        for (let index = 0; index < 12 && (index < 4 || boughtAt(1) + boughtAt(2) === 0); index += 1) {
            for (const [name, player] of Object.entries(players)) reports.push(soakRun({ seed: 29_011 + index * 7_919, player, playerName: name, maxFloors: 24 }));
        }
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
        const bought = [0, 1, 2].map(boughtAt);
        expect(bought[0], 'no common ranked relic bought').toBeGreaterThan(0);
        expect(bought[1]! + bought[2]!, 'no uncommon or rare ranked relic bought').toBeGreaterThan(0);
        expect(reports.reduce((sum, report) => sum + (report.stopChoice?.heldRankBuys ?? 0), 0)).toBe(0);
        // Rules 115 sold ranks one by one, so its runs count no ranked offer.
        const old = soakRun({ seed: 29_011, player: INFORMED_SOAK_PLAYERS['informed-careful'], playerName: 'informed-careful', maxFloors: 12, rulesVersion: RARITY_RANKS_FROM - 1 });
        expect(old.rankedOffersBought).toEqual([0, 0, 0]);
    }, censusTimeout(300_000));

    it('plays the evolution chaser (ST-6): the raging door before the boss, a blueprint, and an evolution on some seed', () => {
        const chaser = evolvingSoakPlayer(INFORMED_SOAK_PLAYERS['informed-careful']);
        const reports = Array.from({ length: 6 }, (_unused, index) => soakRun({ seed: 31_337 + index * 7_919, player: chaser, playerName: 'informed-careful', maxFloors: 24, rulesVersion: RARITY_RANKS_FROM - 1 }));
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
        expect(reports.some((report) => report.blueprints > 0), 'the chaser never took a blueprint').toBe(true);
        expect(reports.some((report) => report.evolutions > 0), 'the chaser never evolved').toBe(true);
    }, censusTimeout(300_000));

    it('buys and spends the trait charges (rules 115), counts them, and the no-charges arm sells neither', () => {
        // Informed players at today's rules, where the charges are on the shelf; the planned buy takes one of each with what is left.
        const play = (storeArm: SoakStoreArm, player: 'informed-careful' | 'informed-average') =>
            Array.from({ length: 6 }, (_unused, index) => soakRun({ seed: 23_011 + index * 7_919, player: INFORMED_SOAK_PLAYERS[player], playerName: player, maxFloors: 18, storeArm }));
        const normal = [...play('normal', 'informed-careful'), ...play('normal', 'informed-average')];
        const without = play('no-charges', 'informed-careful');
        for (const reports of [normal, without]) expect(reports.flatMap((report) => report.violations)).toEqual([]);
        const total = (reports: typeof normal, read: (report: (typeof normal)[number]) => number): number => reports.reduce((sum, report) => sum + read(report), 0);
        expect(total(normal, (r) => r.sweepsBought), 'no run bought a sweep').toBeGreaterThan(0);
        expect(total(normal, (r) => r.sweepsUsed), 'no run spent a sweep').toBeGreaterThan(0);
        expect(total(normal, (r) => r.inscriptionsBought), 'no run bought an inscription').toBeGreaterThan(0);
        expect(total(normal, (r) => r.inscriptionsUsed), 'no run spent an inscription').toBeGreaterThan(0);
        expect(total(without, (r) => r.sweepsBought + r.inscriptionsBought + r.sweepsUsed + r.inscriptionsUsed)).toBe(0);
        // The bypass guard's counts: matched pairs, and of them those with a half never seen.
        const memories = normal.flatMap((report) => (report.memory ? [report.memory] : []));
        expect(memories.reduce((sum, memory) => sum + memory.pairsMatched, 0)).toBeGreaterThan(0);
        expect(memories.every((memory) => memory.unseenMatched <= memory.pairsMatched && memory.pairsMatched <= memory.pairsGone)).toBe(true);
        // Older rules shelve neither, so a rules-114 run buys none.
        const old = soakRun({ seed: 23_011, player: INFORMED_SOAK_PLAYERS['informed-careful'], playerName: 'informed-careful', maxFloors: 12, rulesVersion: TRAIT_CHARGES_FROM - 1 });
        expect(old.sweepsBought + old.inscriptionsBought + old.sweepsUsed + old.inscriptionsUsed).toBe(0);
    }, censusTimeout(300_000));

    it('records every stop: its act, its shelf, what was bought and what was passed over', () => {
        const values = Object.fromEntries(pool.map((id, index) => [id, index + 1]));
        for (const buyer of ['random-relic', 'value', 'planned'] as const) {
            const player = { ...informed, buyer, relicValue: values };
            const reports = [7_001, 7_002, 7_003].map((seed) => soakRun({ seed, player, playerName: 'informed-careful', maxFloors: 9 }));
            expect(reports.flatMap((report) => report.violations)).toEqual([]);
            const stops = reports.flatMap((report) => report.stops);
            expect(stops.length).toBeGreaterThan(0);
            for (const stop of stops) {
                expect(['gate', 'living_dungeon', 'deep', 'abyss', 'endless']).toContain(stop.act);
                // The shelf is the one the stop opened with; the planned buyer may reroll it (rules 113) and buy from the new one.
                for (const id of [...(buyer === 'planned' ? [] : stop.bought), ...stop.passed]) expect(stop.shelf).toContain(id);
                expect(stop.bought.filter((id) => stop.passed.includes(id))).toEqual([]);
                // The choosing buyers take one relic a stop at most; the value buyer the dearest-valued it could afford.
                if (buyer !== 'planned') expect(stop.bought.length).toBeLessThanOrEqual(1);
                if (buyer === 'value' && stop.bought.length === 1) for (const other of stop.passed) expect(values[other]!).toBeLessThan(values[stop.bought[0]!]!);
            }
            if (buyer !== 'planned') expect(stops.some((stop) => stop.bought.length === 1), `${buyer} never bought a relic`).toBe(true);
        }
    });

    it('flags a dominant relic and a useless one by the documented rule', () => {
        const value = (id: RelicId, mean: number, low: number): SoakRelicValue => ({ id, mean, low, high: mean + 1, median: mean, better: 0, same: 0, worse: 0 });
        const flags = flagRelicValues([value('deep_pockets', 5, 3), value('long_look', 1, 0.6), value('tallow_candle', 1.2, 0.7), value('gilded_chain', 0.3, -0.2)]);
        expect(flags.map((entry) => entry.flag)).toEqual(['dominant', null, null, 'useless']);
        // Rules 110: a gold or score relic is judged in its own measure, never against floors, and never dominant.
        const priced = (id: RelicId, measure: 'gold' | 'score', mean: number, low: number): SoakRelicValue => ({ ...value(id, mean, low), measure });
        const mixed = flagRelicValues([value('tide_heart', 2, 1.5), value('moss_heart', 1.8, 1.2), priced('gilded_chain', 'gold', 30, 25), priced('interest_coin', 'gold', 0.2, 0.05), priced('minted_halo', 'score', 300_000, 250_000), priced('glass_crown', 'score', 4_000, -100)]);
        expect(mixed.map((entry) => entry.flag)).toEqual([null, null, null, null, null, 'useless']);
        expect(soakRelicMeasure('gilded_chain')).toBe('gold');
        expect(soakRelicMeasure('glass_crown')).toBe('score');
        expect(soakRelicMeasure('long_look')).toBe('floors');
        // Twice the median but its interval not clear of the next best: not dominant.
        expect(flagRelicValues([value('deep_pockets', 5, 1), value('long_look', 1, 0.6), value('tallow_candle', 1.2, 0.7)])[0]!.flag).toBeNull();
    });
});

/**
 * `yarn soak --relic-value --include-held` (`scripts/soak-relic-value.ts`): the held-back pool relics, readied for the
 * report's store-off runs alone. The shelf and the shipped ready set must come out exactly as they went in.
 */
describe('the relic-value report, held-back relics', () => {
    it('names the twenty-three held-back relics (ST-4’s eleven, the rules-117 Scout’s Cord, the rules-118 Plumb Line, the rules-119 Fuse Cord and Powder Keg, the rules-120 Almanac, the Kinship Knot and Surveyor’s Chain, redesigned at rules 125 and still held, the rules-126 Sickle and Gleaner’s Basket, and the rules-127 Flint, Anvil and Quench Tongs), none of them on a shelf', () => {
        expect([...heldBackRelics()].sort()).toEqual(
            ['almanac', 'anvil', 'chalk_mark', 'clean_sweep', 'conduit_lens', 'cornerstone', 'echo_bell', 'echo_drum', 'flint', 'fuse_cord', 'gleaners_basket', 'heavy_mallet', 'keystone', 'kinship_knot', 'plumb_line', 'powder_keg', 'quench_tongs', 'scouts_cord', 'sickle', 'spyglass', 'stasis_seal', 'surveyors_chain', 'whisper_coin'].sort()
        );
        const shelf = storeRelicPool();
        for (const id of heldBackRelics()) expect(shelf, id).not.toContain(id);
    });

    it('readies them only while the measurement plays, then restores the ready set', async () => {
        const before = [...RELIC_POOL_READY].sort();
        const gift = (): number => {
            const report = soakRun({ seed: 9_001, player: INFORMED_SOAK_PLAYERS['informed-average']!, playerName: 'informed-average', maxFloors: 6, storeArm: 'none', giftRelic: 'keystone' });
            return report.relicLedger.keystone?.gifted ? 1 : 0;
        };
        // Held back, it is never given (no shelf would offer it); readied, the first stop gives it.
        expect(gift()).toBe(0);
        const during = await withRelicsReady(heldBackRelics(), () => ({ ready: heldBackRelics().length, given: gift() }));
        expect(during).toEqual({ ready: 0, given: 1 });
        expect([...RELIC_POOL_READY].sort()).toEqual(before);
        expect(heldBackRelics()).toHaveLength(23);
    }, censusTimeout(300_000));
});

/**
 * `yarn soak --ablate-store --ready=<ids>` (`scripts/soak-store-ablation.ts`): a held relic on the shelf for one
 * ablation, to see whether the store's gain holds with it. Only held relics are accepted, the shelf offers the relic
 * only while it is readied, and the pick-share bar counts each relic's first purchase once a run.
 */
describe('the store ablation, a held relic readied', () => {
    it('accepts held-back relics only', () => {
        expect(parseReady(undefined)).toEqual([]);
        expect(parseReady('')).toEqual([]);
        expect(parseReady('cornerstone,stasis_seal,cornerstone')).toEqual(['cornerstone', 'stasis_seal']);
        expect(() => parseReady('mend_thread')).toThrow(/not a held-back pool relic/u);
        expect(() => parseReady('cornerstne')).toThrow(/not a held-back pool relic/u);
    });

    it('shelves the relic in the store-on arm only while readied, then restores the ready set', async () => {
        const before = [...RELIC_POOL_READY].sort();
        const offered = (): number =>
            [9_101, 9_102, 9_103, 9_104].reduce((sum, seed) => sum + (soakRun({ seed, player: INFORMED_SOAK_PLAYERS['informed-careful']!, playerName: 'informed-careful', maxFloors: 12, storeArm: 'normal' }).relicLedger.cornerstone?.offered ?? 0), 0);
        expect(offered()).toBe(0);
        const during = await withRelicsReady(parseReady('cornerstone'), () => ({ offered: offered(), shelvable: storeRelicPool().includes('cornerstone') }));
        expect(during.shelvable).toBe(true);
        expect(during.offered).toBeGreaterThan(0);
        expect([...RELIC_POOL_READY].sort()).toEqual(before);
        expect(storeRelicPool()).not.toContain('cornerstone');
    }, censusTimeout(300_000));

    it('exempts only the Pendulum from the LOW bar, a shipped relic the value buyer takes, and never from HIGH', () => {
        // ST-4's exemption (`PICK_SHARE_JUDGED_BY_VALUE`): judged under `--buyer=value` because it passes R7, R9 and the
        // store's gain (the 2026-12-10 buyer diagnostic, re-measured at rules 123). A new entry needs the owner's word.
        expect(Object.keys(PICK_SHARE_JUDGED_BY_VALUE)).toEqual(['pendulum']);
        for (const [id, why] of Object.entries(PICK_SHARE_JUDGED_BY_VALUE) as Array<[RelicId, string]>) {
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(storeRelicPool(), id).toContain(id);
            expect(why, id).toMatch(/2026-12-10 buyer diagnostic/u);
            for (const table of Object.values(ABLATION_BUYER_VALUES)) expect(table[id], id).toBeTypeOf('number');
        }
        const low = pickShareLow(28);
        expect(pickShareBar('pendulum', 0.009, 100, low, true)).toBe('LOW, exempt');
        // Under the value buyer it is judged by, a LOW is a LOW.
        expect(pickShareBar('pendulum', 0.009, 100, low, false)).toBe('LOW');
        expect(pickShareBar('cornerstone', 0.009, 100, low, true)).toBe('LOW');
        expect(pickShareBar('pendulum', 0.3, 100, low, true)).toBe('HIGH');
        expect(pickShareBar('pendulum', 0.05, 100, low, true)).toBe('ok');
        expect(pickShareBar('pendulum', 0, 0, low, true)).toBe('-');
    });

    it('counts a relic once a run, in the normal arm, against 1/(2N) and 25%', () => {
        const record = (boughtFloor: number | null, gifted = false) => ({ boughtFloor, gifted }) as unknown as NonNullable<SoakRunReport['relicLedger'][RelicId]>;
        const runs = [
            { player: 'p', arm: 'normal' as SoakStoreArm, relicLedger: { cornerstone: record(3), mend_thread: record(6) } },
            { player: 'p', arm: 'normal' as SoakStoreArm, relicLedger: { cornerstone: record(3), lead_apron: record(null), deep_pockets: record(3, true) } },
            // Another arm and another player are not counted.
            { player: 'p', arm: 'none' as SoakStoreArm, relicLedger: { lead_apron: record(3) } },
            { player: 'q', arm: 'normal' as SoakStoreArm, relicLedger: { lead_apron: record(3) } }
        ];
        const pool: RelicId[] = ['cornerstone', 'mend_thread', 'lead_apron', 'deep_pockets'];
        const shares = ablationPickShares(runs, 'p', pool);
        expect(shares.total).toBe(3);
        expect(shares.low).toBeCloseTo(1 / 8);
        expect(shares.shares.map((share) => [share.id, share.picks, share.bar])).toEqual([
            ['cornerstone', 2, 'HIGH'],
            ['mend_thread', 1, 'HIGH'],
            ['lead_apron', 0, 'LOW'],
            ['deep_pockets', 0, 'LOW']
        ]);
    });
});

/**
 * `yarn soak --ablate-store --unready=<ids>` (`scripts/soak-store-ablation.ts`): shipped pool relics off the shelf for one
 * ablation, so a smaller pool can be measured on the current rules (the shelf dilution study at rules 120). Only shipped
 * pool relics are accepted, and the ready set is put back afterwards.
 */
describe('the store ablation, shipped relics unreadied', () => {
    const SINCE_116: RelicId[] = ['compass_needle', 'masons_square', 'lodestone', 'bellows', 'jewelers_loupe', 'gravediggers_spade'];

    it('accepts shipped pool relics only', () => {
        expect(parseUnready(undefined)).toEqual([]);
        expect(parseUnready('')).toEqual([]);
        expect(parseUnready('bellows,lodestone,bellows')).toEqual(['bellows', 'lodestone']);
        // Held back (no shelf offers it), a reworked Heart (readiness switches its rule, not its place), a camp relic, a typo.
        expect(() => parseUnready('cornerstone')).toThrow(/not a shipped pool relic/u);
        expect(() => parseUnready('cinder_heart')).toThrow(/not a shipped pool relic/u);
        expect(() => parseUnready('deep_pockets')).toThrow(/not a shipped pool relic/u);
        expect(() => parseUnready('belows')).toThrow(/not a shipped pool relic/u);
    });

    it('takes them off the shelf only while the measurement plays, then restores the ready set', async () => {
        const before = [...RELIC_POOL_READY].sort();
        const shelf = storeRelicPool();
        const during = await withRelicsUnready(parseUnready(SINCE_116.join(',')), () => storeRelicPool());
        expect(during).toHaveLength(shelf.length - SINCE_116.length);
        for (const id of SINCE_116) expect(during, id).not.toContain(id);
        expect([...RELIC_POOL_READY].sort()).toEqual(before);
        expect(storeRelicPool()).toEqual(shelf);
    }, censusTimeout(300_000));
});

/**
 * `yarn soak --ablate-store --buyer=value` (`scripts/soak-store-ablation.ts`, measurement only, 2026-12-10): the planned buyer
 * ranks relics by a measured value table (`plannedValues`) instead of by what they act on, to ask whether ST-4's pick-share bar
 * measures the relics or the buyer. The default (category) buyer is untouched.
 */
describe('the store ablation, the value buyer', () => {
    /** The shelf `ABLATION_BUYER_VALUES` was measured on (rules 121, 27 relics, 2026-12-10). */
    const TABLE_SHELF_121: RelicId[] = [
        'deep_pockets', 'gilded_chain', 'long_look', 'tallow_candle', 'cinder_heart', 'tide_heart', 'moss_heart', 'bone_heart', 'minted_halo',
        'frenzy_dial', 'glass_crown', 'interest_coin', 'second_wind', 'gamblers_purse', 'lead_apron', 'conduit_coil', 'stasis_anchor',
        'cartographers_pin', 'hot_streak', 'blood_price', 'mend_thread', 'compass_needle', 'masons_square', 'lodestone', 'bellows',
        'jewelers_loupe', 'gravediggers_spade'
    ];

    it('gives the informed players their value table only when asked, and rejects an unknown buyer', () => {
        const players = { ...INFORMED_SOAK_PLAYERS };
        expect(applyAblationBuyer(players, undefined)).toBe('category');
        expect(applyAblationBuyer(players, 'category')).toBe('category');
        expect(players).toEqual(INFORMED_SOAK_PLAYERS);
        for (const player of Object.values(players)) expect(player.plannedValues).toBeUndefined();
        expect(applyAblationBuyer(players, 'value')).toBe('value');
        for (const name of Object.keys(INFORMED_SOAK_PLAYERS) as Array<keyof typeof INFORMED_SOAK_PLAYERS>) {
            expect(players[name]!.plannedValues).toBe(ABLATION_BUYER_VALUES[name]);
            // The table is dated (rules 121): every relic of the 27-relic shelf it was measured on, and the five candidates, has a
            // value. A relic readied later reads 0 to the buyer; the table is not tied to the live shelf.
            for (const id of [...TABLE_SHELF_121, 'pendulum', 'surveyors_chain', 'cornerstone', 'stasis_seal', 'heavy_mallet', 'clean_sweep'] as RelicId[]) expect(ABLATION_BUYER_VALUES[name][id], `${name} ${id}`).toBeTypeOf('number');
        }
        expect(() => applyAblationBuyer({ ...INFORMED_SOAK_PLAYERS }, 'random')).toThrow(/the buyers are category, value/u);
        expect(() => applyAblationBuyer({ careful: SOAK_PLAYERS.careful }, 'value')).toThrow(/no value table for careful/u);
    });

    it('buys by the table: a table that puts gold first buys gold relics the category order leaves', () => {
        const table = Object.fromEntries(storeRelicPool().map((id) => [id, relicDesign(id)?.actsOn === 'gold' ? 10 : 1]));
        const careful = INFORMED_SOAK_PLAYERS['informed-careful']!;
        const goldFirsts = (player: typeof careful): number =>
            [9_201, 9_202, 9_203, 9_204]
                .map((seed) => soakRun({ seed, player, playerName: 'informed-careful', maxFloors: 12, storeArm: 'normal' }))
                .reduce((sum, report) => {
                    expect(report.violations).toEqual([]);
                    return sum + Object.entries(report.relicLedger).filter(([id, record]) => record?.boughtFloor != null && !record.gifted && relicDesign(id as RelicId)?.actsOn === 'gold').length;
                }, 0);
        expect(goldFirsts({ ...careful, plannedValues: table })).toBeGreaterThan(goldFirsts(careful));
    }, censusTimeout(300_000));

    it('gifts with the store on when asked (`--gift-arm=normal`), readying only the gifted held relic, then restores the ready set', async () => {
        const before = [...RELIC_POOL_READY].sort();
        const dir = mkdtempSync(join(tmpdir(), 'gift-arm-'));
        const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
        try {
            const json = join(dir, 'value.json');
            await runRelicValue(['--relics=cornerstone', '--include-held', '--gift-arm=normal', '--choice=off', '--seeds=2', '--floors=8', '--players=informed-careful', `--json=${json}`]);
            const runs = (JSON.parse(readFileSync(json, 'utf8')) as { runs: Array<{ arm: string; giftFloor: number | null; violations: number }> }).runs;
            expect(runs.map((run) => run.arm).sort()).toEqual(['base', 'base', 'cornerstone', 'cornerstone']);
            // The gift was given, so the held relic was ready for its own run.
            for (const run of runs.filter((each) => each.arm === 'cornerstone')) expect(run.giftFloor).not.toBeNull();
            expect(runs.reduce((sum, run) => sum + run.violations, 0)).toBe(0);
        } finally {
            out.mockRestore();
            rmSync(dir, { recursive: true, force: true });
        }
        expect([...RELIC_POOL_READY].sort()).toEqual(before);
    }, censusTimeout(300_000));
});
