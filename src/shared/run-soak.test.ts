import { describe, expect, it } from 'vitest';

import { createNewRun } from './game';
import { INFORMED_SOAK_PLAYERS, SOAK_INVARIANTS, SOAK_PLAYERS, soakRun } from './run-soak';
import { RELIC_IDS } from './run-relic-rules';
import { relicBanCap } from './relic-ban-rules';
import { GAME_RULES_VERSION } from './contracts';
import { censusTimeout } from '../test/censusTimeout';
import { playTestHallStep, testHallRoom } from './test-hall-rooms';
import { soakChallenges, soakWeeklyTrials } from './seeded-trials-soak';

const SOAK_SEEDS = Number(process.env.RUN_SOAK_SEEDS ?? 12);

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

    it('plays every challenge and eight weeks of trials clean, each run under its own setup (seeded trials)', () => {
        const trials = [...soakWeeklyTrials('2026W51', 8), ...soakChallenges()];
        const reports = trials.map((trial, index) => soakRun({ seed: 7_001 + index * 104_729, player: SOAK_PLAYERS.average, playerName: 'trial', maxFloors: 12, trial }));
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
        // Not vacuous: every run named its trial and played floors under it.
        expect(reports.map((report) => report.trial)).toEqual(trials.map((trial) => trial.label));
        expect(reports.every((report) => report.floorsCleared > 0)).toBe(true);
    }, censusTimeout(300_000));

    it('plays the banning player with a full legal list on every run, through stops, and never meets a banned relic', () => {
        const reports = Array.from({ length: 8 }, (_unused, index) => soakRun({ seed: 7_001 + index * 104_729, player: SOAK_PLAYERS.banning, playerName: 'banning' }));
        // Not vacuous: every run kept a full list and reached stops, where the invariant read every shelf.
        for (const report of reports) expect(report.relicBans).toHaveLength(relicBanCap(GAME_RULES_VERSION));
        expect(reports.reduce((sum, report) => sum + report.stops.length, 0)).toBeGreaterThan(8);
        expect(reports.flatMap((report) => report.violations)).toEqual([]);
        // And the list stayed out of every purchase.
        for (const report of reports) for (const id of report.relicBans) expect(report.relicLedger[id]?.bought ?? 0).toBe(0);
    });

    it('plays the informed players clean, from what they remember, and keeps the store ledger (ST-0, ST-1, R14)', () => {
        for (const [name, player] of Object.entries(INFORMED_SOAK_PLAYERS)) {
            // Six seeds (four until rules 122): at 122 the careful player's first four ten-floor runs went on memory alone.
            const reports = Array.from({ length: 6 }, (_unused, index) => soakRun({ seed: 7_001 + index * 104_729, player, playerName: name, maxFloors: 10 }));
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
    }, censusTimeout(300_000));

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

    it('holds a miss for the careful player and always finds the way on (Wait for me on a miss)', () => {
        const check = SOAK_INVARIANTS['a miss held for the player always goes on when asked']!;
        const hallRoom = testHallRoom('wait-on-miss');
        const held = playTestHallStep(playTestHallStep(hallRoom.build(), { do: 'flip', tileId: 'a-1' })!, { do: 'flip', tileId: 'b-1' })!;
        expect(held.status).toBe('resolving');
        expect(check(null, held, 'flip')).toBeNull();
        // A held turn the rules cannot resolve (a card that is not on the board) is caught, not passed.
        expect(check(null, { ...held, board: { ...held.board!, flippedTileIds: ['a-1', 'nowhere'] } }, 'flip')).not.toBeNull();
        // The careful player plays with the option on, so whole runs meet held misses; none breaks it.
        const careful = soakRun({ seed: 4_242, player: SOAK_PLAYERS.careful, playerName: 'careful', maxFloors: 3 });
        expect(careful.violations).toEqual([]);
    });

    it('catches a Sleeper the magpie took back that still sleeps (rules 124)', () => {
        const check = SOAK_INVARIANTS['a Sleeper the magpie takes back sleeps no more (rules 124)']!;
        // The hall room's opening, played: two misses, the Sleeper S matched with no chain, the third miss brings the bird.
        const hallRoom = testHallRoom('magpie-stolen-sleeper');
        let run = hallRoom.build();
        let before = run;
        for (const line of hallRoom.script.slice(0, 4)) {
            before = run;
            run = playTestHallStep(run, line.step)!;
        }
        expect(run.magpieTheftsThisFloor).toBe(1);
        expect(check(before, run, 'turn')).toBeNull();
        // The rules-123 outcome: the stolen pair kept its place on the sleeping list.
        expect(check(before, { ...run, sleepingPairs: before.sleepingPairs }, 'turn')).not.toBeNull();
        // A sleeping pair whose cells the void reused on the same miss has no cards left: the bird did not take it back
        // (found at rules 126, floor 57 of a careful 400-seed store run).
        const slept = before.sleepingPairs![0]!.pairKey;
        const reused = { ...run.board!, tiles: run.board!.tiles.filter((tile) => tile.pairKey !== slept) };
        const otherTheft = { ...run, board: reused, sleepingPairs: before.sleepingPairs };
        expect(check(before, otherTheft, 'turn')).toBeNull();
    });
});
