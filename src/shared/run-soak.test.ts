import { describe, expect, it } from 'vitest';

import { GAME_RULES_VERSION, type RelicId } from './contracts';
import { descentLengthFor } from './descent-length-rules';
import { createNewRun } from './game';
import { evolvingSoakPlayer, flagRelicValues, INFORMED_SOAK_PLAYERS, SOAK_INVARIANTS, SOAK_PLAYERS, soakActOf, soakPoolPurchases, soakRelicMeasure, soakRun, storeRelicPool, type SoakRelicValue, type SoakStoreArm } from './run-soak';
import { relicRarity, STOP_CHOICE_FROM } from './stop-choice-rules';
import { TRAIT_CHARGES_FROM } from './trait-sighting';
import { RARITY_RANKS_FROM } from './rarity-rank-rules';
import { RELIC_IDS } from './run-relic-rules';

const SOAK_SEEDS = Number(process.env.RUN_SOAK_SEEDS ?? 12);
/** The most seeds (each played by every soak player) the ST-4 test plays looking for a purchase of every ready pool relic. */
const POOL_SOAK_SEED_CAP = 8;
/** The most seeds a buyer that wants only a still-unbought rare relic plays to buy it (it took one for Blood Price). */
const POOL_SOAK_TARGET_SEEDS = 12;

/*
 * Whole runs, every action checked (`run-soak.ts`). The seed count is small for the unit suite;
 * `RUN_SOAK_SEEDS=500 yarn vitest run src/shared/run-soak.test.ts` is the long soak.
 */
describe('the run soak', () => {
    for (const [name, player] of Object.entries(SOAK_PLAYERS)) {
        it(`keeps every invariant through whole runs played ${name}`, () => {
            const reports = Array.from({ length: SOAK_SEEDS }, (_unused, index) =>
                soakRun({ seed: 7_001 + index * 104_729, player, playerName: name })
            );
            const violations = reports.flatMap((report) => report.violations);
            expect(violations, JSON.stringify(violations.slice(0, 3), null, 2)).toEqual([]);
            // And it actually played: floors cleared, stops shopped, bombs thrown.
            expect(reports.reduce((sum, report) => sum + report.floorsCleared, 0)).toBeGreaterThan(SOAK_SEEDS);
        });
    }

    it('plays the informed players clean, from what they remember, and keeps the store ledger (ST-0, ST-1, R14)', () => {
        for (const [name, player] of Object.entries(INFORMED_SOAK_PLAYERS)) {
            const reports = Array.from({ length: 4 }, (_unused, index) => soakRun({ seed: 7_001 + index * 104_729, player, playerName: name, maxFloors: 10 }));
            const violations = reports.flatMap((report) => report.violations);
            expect(violations, JSON.stringify(violations.slice(0, 3), null, 2)).toEqual([]);
            // It turns remembered partners and guesses the rest, and it shops by its plan.
            // A careful run on rules 109 can go ten floors on what it remembers alone, so only some must guess.
            expect(reports.every((report) => report.memory != null && report.memory.rememberedTurns > 0)).toBe(true);
            expect(reports.some((report) => report.memory!.guessTurns > 0), `${name} never guessed`).toBe(true);
            expect(reports.some((report) => report.memory!.peeks > 0), `${name} never peeked`).toBe(true);
            expect(reports.some((report) => report.purchases > 0 && report.stops.length > 0)).toBe(true);
            // The ledger names every relic, and each stop its gold and shelf; the bank is read at every floor's start.
            for (const report of reports) {
                expect(Object.keys(report.relicLedger)).toEqual(expect.arrayContaining([...RELIC_IDS]));
                expect(report.floorStarts.length).toBeGreaterThanOrEqual(report.floorsCleared);
                for (const stop of report.stops) expect(stop.gold).toBeGreaterThanOrEqual(0);
            }
        }
        // The store off buys nothing; the same seed, player and arm play the same run.
        const careful = INFORMED_SOAK_PLAYERS['informed-careful'];
        const off = soakRun({ seed: 7_001, player: careful, playerName: 'informed-careful', maxFloors: 10, storeArm: 'none' });
        expect(off.purchases).toBe(0);
        expect(Object.values(off.relicLedger).every((record) => record!.bought === 0)).toBe(true);
        expect(JSON.stringify(soakRun({ seed: 7_001, player: careful, playerName: 'informed-careful', maxFloors: 10, storeArm: 'none' }))).toBe(JSON.stringify(off));
        // Legacy players carry no memory report.
        expect(soakRun({ seed: 7_001, player: SOAK_PLAYERS.average, playerName: 'average', maxFloors: 2 }).memory).toBeNull();
    });

    it('plays the planned player as planned: a stack of five held before the release', () => {
        const reports = Array.from({ length: SOAK_SEEDS }, (_unused, index) =>
            soakRun({ seed: 11_003 + index * 7_919, player: SOAK_PLAYERS.planned, playerName: 'planned' })
        );
        expect(reports.some((report) => report.largestRelease >= 5), 'the planned player never released a stack of five').toBe(true);
        expect(reports.some((report) => report.bossDoorsTaken > 0), 'no run ever met a boss door').toBe(true);
        // Blueprints drop no more from rules 116 (evolutions retired, `relic-evolution-rules.ts`); the raging door pays gold.
        expect(reports.every((report) => report.blueprints === 0), 'a boss dropped a blueprint at rules 116').toBe(true);
        expect(reports.some((report) => report.carvesSpent > 0), 'the planned player never spent a carve').toBe(true);
        expect(reports.some((report) => report.masksDropped > 0), 'no run ever dropped a mask').toBe(true);
    });

    it('plays the banker as it banks: pots paid in and pots lost (the ?combo2=1 prototype)', () => {
        const reports = Array.from({ length: SOAK_SEEDS }, (_unused, index) =>
            soakRun({ seed: 13_007 + index * 7_919, player: SOAK_PLAYERS.banker, playerName: 'banker' })
        );
        expect(reports.reduce((sum, report) => sum + report.cashIns, 0), 'the banker never banked').toBeGreaterThan(0);
        expect(reports.reduce((sum, report) => sum + report.potsLost, 0), 'no miss ever took a pot').toBeGreaterThan(0);
        // Only the banker's runs hold a pot.
        const careful = soakRun({ seed: 13_007, player: SOAK_PLAYERS.careful, playerName: 'careful' });
        expect(careful.cashIns + careful.potsLost).toBe(0);
    });

    it('exercises the systems it exists to watch', () => {
        const reports = Array.from({ length: SOAK_SEEDS }, (_unused, index) =>
            soakRun({ seed: 9_001 + index * 7_919, player: SOAK_PLAYERS.careful, playerName: 'careful' })
        );
        // Rules 53 reseeded the deal and strengthened holds. Keep a real Inferno/void witness
        // alongside the broad sample instead of relying on the first twelve seeds to hit it.
        reports.push(soakRun({ seed: 278_247, player: SOAK_PLAYERS.careful, playerName: 'careful' }));
        // The careful player outruns a Colossus's clock; one that plays like most people does not always.
        for (const seed of [34, 44]) reports.push(soakRun({ seed, player: SOAK_PLAYERS.average, playerName: 'average' }));
        expect(reports.some((report) => report.purchases > 0), 'no run ever shopped at a stop').toBe(true);
        expect(reports.some((report) => report.bombsUsed > 0), 'no run ever threw a bomb').toBe(true);
        expect(reports.some((report) => report.curiosClaimed > 0), 'no run ever opened a curio').toBe(true);
        expect(reports.some((report) => report.cruciblesUsed > 0), 'no run ever melted a crucible').toBe(true);
        expect(reports.some((report) => report.stormGlassesBroken > 0), 'no run ever broke a storm glass').toBe(true);
        expect(reports.some((report) => report.carriedMisersPurse), "no run ever found the Miser's Purse").toBe(true);
        expect(reports.some((report) => report.stillBellsRung > 0), 'no run ever rang a still bell').toBe(true);
        expect(reports.some((report) => report.dreadTierPeak >= 3), 'no run ever reached Hungry Dread').toBe(true);
        expect(reports.some((report) => report.holdsReleased > 0), 'no run ever released a hold').toBe(true);
        expect(reports.some((report) => report.wandererFloors > 0 && report.wandererSteps > 0), 'no Wanderer was ever dealt and stepped').toBe(true);
        expect(reports.some((report) => report.foldFloors > 0), 'no run ever reached the Fold').toBe(true);
        expect(reports.some((report) => report.layerFloors > 0 && report.layerCardsRisen > 0), 'no card ever rose from a second deck').toBe(true);
        /* The five run-economy mechanics have no row in the floor census (the reference player never
           shops), so this is where `scripts/mechanic-accountability.ts` points for proof they happen. */
        expect(reports.some((report) => report.goldEarned > 0), 'no run ever earned gold').toBe(true);
        expect(reports.some((report) => report.comboGoldPaid > 0), 'no combo ever paid gold').toBe(true);
        expect(reports.some((report) => report.missesGranted > 0), 'no run ever had a miss granted').toBe(true);
        expect(reports.some((report) => report.relicsBought > 0), 'no run bought a camp upgrade').toBe(true);
        expect(reports.every((report) => report.focusesForged === 0 && report.essenceFound === 0), 'removed elemental economy is still active').toBe(true);
        // The void: a careful player reaches Inferno, misses, and the black hole spits new pairs.
        expect(reports.some((report) => report.voidSpews > 0), 'the void never spat').toBe(true);
        // The Colossus: boss floors raise one, hits land on it, the careful fell it and the sloppy run out its clock.
        expect(reports.some((report) => report.colossiRaised > 0), 'no boss floor ever raised a Colossus').toBe(true);
        expect(reports.some((report) => report.colossusHits > 0), 'no hit ever landed on a Colossus').toBe(true);
        expect(reports.some((report) => report.colossiFelled > 0), 'no Colossus was ever felled').toBe(true);
        expect(reports.some((report) => report.colossusSplits > 0), 'no Colossus ever split').toBe(true);
        // The odd cards: from rules 108 no Turncoat is dealt; an Hourglass is dealt, caught by some and run out on others.
        expect(reports.filter((report) => report.turncoatFloors > 0).length, 'a Turncoat was dealt on rules that retired it').toBe(0);
        expect(reports.some((report) => report.flurryGrabs > 0), 'no pair was ever grabbed in a Flurry').toBe(true);
        expect(reports.some((report) => report.growingRelics > 0 && report.peakRelicMultiplier > 1), 'no relic that grows was ever bought and grew').toBe(true);
        // Rules 111 (`scarce-gold-rules.ts`): the last fusion, the Compound Coin, retired with the Coin's own interest.
        expect(reports.every((report) => report.fusions === 0), 'a fusion was bought on rules that retired every one').toBe(true);
        // Rules 111: the combo's clear bonus and the stop's interest are paid.
        expect(reports.some((report) => report.goldBySource.comboClear > 0), 'no clear ever paid the combo’s bonus').toBe(true);
        expect(reports.some((report) => report.goldBySource.interest > 0), 'no stop ever paid interest').toBe(true);
        expect(reports.some((report) => report.awakened > 0), 'no relic that grows ever awakened').toBe(true);
        expect(reports.some((report) => report.hourglassFloors > 0), 'no Hourglass was ever dealt').toBe(true);
        expect(reports.some((report) => report.hourglassesCaught > 0), 'no Hourglass prize was ever caught').toBe(true);
        expect(reports.some((report) => report.hourglassesSpent > 0), 'no Hourglass ever ran out').toBe(true);
        // The careful player runs hot: the combo's perks change the board on some of its matches.
        expect(reports.some((report) => report.heatPerkTurns > 0), 'no run ever played a match with a heat perk on').toBe(true);
        // The Zone: the careful player reaches Inferno and ignites it; some of its pairs match.
        expect(reports.some((report) => report.zones > 0), 'no run ever ignited the Zone').toBe(true);
        expect(reports.some((report) => report.zonePairs > 0), 'no Zone ever matched a pair').toBe(true);
        // The realms: weather comes, the sway turns them, the player answers it, and doors are walked through.
        expect(reports.some((report) => report.realmWeather > 0), 'no realm ever had weather').toBe(true);
        expect(reports.some((report) => report.realmReactions > 0), 'no realm ever turned').toBe(true);
        expect(reports.some((report) => report.realmDoused > 0), 'no fire was ever doused').toBe(true);
        expect(reports.some((report) => report.realmVinesCut > 0), 'no vine was ever cut').toBe(true);
        expect(reports.some((report) => report.realmFrozen > 0), 'no card was ever frozen').toBe(true);
        expect(reports.some((report) => report.realmBacklashes > 0), 'no raging realm ever struck back').toBe(true);
        expect(reports.some((report) => report.realmTips > 0), 'the sway never tipped a floor').toBe(true);
        expect(reports.some((report) => report.elementCasts > 0), 'no matched group ever cast its element').toBe(true);
        // Alchemy: some card drank its own element, and some put an element out.
        expect(reports.some((report) => report.elementEmpowered > 0), 'no card ever drank its own element').toBe(true);
        expect(reports.some((report) => report.elementNeutralized > 0), 'no card ever put an element out').toBe(true);
        // Resonance: two elements react on a primed streak, and the stacks pass every old cap.
        expect(reports.some((report) => report.elementReactions > 0), 'no two elements ever reacted').toBe(true);
        expect(reports.some((report) => report.elementBurstPairs > 0), 'no reaction ever burst a pair off the floor').toBe(true);
        expect(reports.some((report) => report.elementResonancePeak > 5), 'no element ever stacked past five').toBe(true);
        expect(reports.some((report) => report.elementChargePeak > 1), 'no card ever held more than one charge').toBe(true);
        expect(reports.some((report) => report.realmDepthPeak > 3), 'no realm ever went deeper than the old cap of three').toBe(true);
        expect(reports.some((report) => report.realmDoors > 0), 'no door was ever walked through').toBe(true);
        expect(reports.some((report) => report.realmPeaks > 0), 'no realm ever reached its peak').toBe(true);
        expect(reports.some((report) => report.realmConfluences > 0), 'no floor was ever a confluence').toBe(true);
        expect(reports.some((report) => report.realmAttunements > 0), 'no realm was ever attuned').toBe(true);
        expect(reports.some((report) => report.realmSmokeFloors > 0), 'no floor was ever studied through smoke').toBe(true);
        // The joker left its partner stranded and the floor unclearable until a soak player used it.
        const wild = Array.from({ length: 4 }, (_unused, index) =>
            soakRun({ seed: 7_001 + index * 7_919, player: SOAK_PLAYERS.wild, playerName: 'wild', maxFloors: 3 })
        );
        expect(wild.some((report) => report.wildMatches > 0), 'no wild run ever played its joker').toBe(true);
        expect(wild.flatMap((report) => report.violations)).toEqual([]);
        expect(Object.keys(SOAK_INVARIANTS).length).toBeGreaterThanOrEqual(15);
        /* Fifteen whole runs; beside a full parallel run the 30s default timed out. Its siblings
           that play whole runs already take five minutes. */
    }, 300_000);

    it('resolves a pair completed by an opener instead of stopping on two face-up cards', () => {
        const report = soakRun({ seed: 78_851, player: SOAK_PLAYERS.wild, playerName: 'wild', maxFloors: 40 });
        expect(report.ended).not.toBe('resolving');
        expect(report.violations).toEqual([]);
    });

    it('takes a Wild run through the floor schedule: its players meet the Colossus too', () => {
        // Before rules 65 a Wild run skipped the schedule and never saw a boss floor (0 raised in 2,012 soaked floors).
        const reports = Array.from({ length: 6 }, (_unused, index) =>
            soakRun({ seed: 31_337 + index * 7_919, player: SOAK_PLAYERS.wild, playerName: 'wild', maxFloors: 12 })
        );
        expect(reports.some((report) => report.colossiRaised > 0), 'no wild run ever met a Colossus').toBe(true);
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
    });

    it('catches a broken invariant rather than passing it', () => {
        // The harness is only worth anything if it can fail: feed it a run the rules say cannot exist.
        const check = SOAK_INVARIANTS['charges, gold and counters are whole numbers, never negative']!;
        const run = soakRun({ seed: 1, player: SOAK_PLAYERS.average, playerName: 'average', maxFloors: 1 });
        expect(run.violations).toEqual([]);
        const base = createNewRun(0, { runSeed: 1, gameMode: 'endless' });
        expect(check(null, base, 'study')).toBeNull();
        expect(check(null, { ...base, gold: -1 }, 'buy:peek')).not.toBeNull();
        expect(check(null, { ...base, bombCharges: 1.5 }, 'bomb')).not.toBeNull();
    });
});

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
            expect(relicRarity(id), `${id} is not rare, yet no soak player bought it in ${POOL_SOAK_SEED_CAP} seeds`).toBe('rare');
            const player = { ...SOAK_PLAYERS.careful, buyer: 'value' as const, relicValue: { [id]: 1 } };
            for (let index = 0; index < POOL_SOAK_TARGET_SEEDS && !wanted.includes(id); index += 1) {
                const report = soakRun({ seed: 61_001 + index * 7_919, player, playerName: `wants-${id}`, maxFloors: 30 });
                expect(report.violations).toEqual([]);
                if (soakPoolPurchases([report]).some((entry) => entry.id === id && entry.bought > 0)) wanted.push(id);
            }
        }
        expect(missing.filter((id) => !wanted.includes(id)), 'never bought, even by a buyer that wants nothing else').toEqual([]);
    }, 300_000);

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
    }, 300_000);

    it('buys ranked relics at the rarity they were found at (rules 116), counts them by rarity, and buys no rank', () => {
        const players = { careful: SOAK_PLAYERS.careful, average: SOAK_PLAYERS.average, ...INFORMED_SOAK_PLAYERS };
        const reports = Object.entries(players).flatMap(([name, player]) =>
            Array.from({ length: 4 }, (_unused, index) => soakRun({ seed: 29_011 + index * 7_919, player, playerName: name, maxFloors: 24 }))
        );
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
        const bought = [0, 1, 2].map((rank) => reports.reduce((sum, report) => sum + report.rankedOffersBought[rank]!, 0));
        expect(bought[0], 'no common ranked relic bought').toBeGreaterThan(0);
        expect(bought[1]! + bought[2]!, 'no uncommon or rare ranked relic bought').toBeGreaterThan(0);
        expect(reports.reduce((sum, report) => sum + (report.stopChoice?.heldRankBuys ?? 0), 0)).toBe(0);
        // Rules 115 sold ranks one by one, so its runs count no ranked offer.
        const old = soakRun({ seed: 29_011, player: INFORMED_SOAK_PLAYERS['informed-careful'], playerName: 'informed-careful', maxFloors: 12, rulesVersion: RARITY_RANKS_FROM - 1 });
        expect(old.rankedOffersBought).toEqual([0, 0, 0]);
    }, 300_000);

    it('plays the evolution chaser (ST-6): the raging door before the boss, a blueprint, and an evolution on some seed', () => {
        const chaser = evolvingSoakPlayer(INFORMED_SOAK_PLAYERS['informed-careful']);
        const reports = Array.from({ length: 6 }, (_unused, index) => soakRun({ seed: 31_337 + index * 7_919, player: chaser, playerName: 'informed-careful', maxFloors: 24, rulesVersion: RARITY_RANKS_FROM - 1 }));
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
        expect(reports.some((report) => report.blueprints > 0), 'the chaser never took a blueprint').toBe(true);
        expect(reports.some((report) => report.evolutions > 0), 'the chaser never evolved').toBe(true);
    }, 300_000);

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
    }, 300_000);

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
                for (const id of [...stop.bought, ...stop.passed]) expect(stop.shelf).toContain(id);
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
