/**
 * The long run soak. Run: yarn soak [--seeds=200] [--floors=40] [--check]
 *
 * Whole runs played by the three soak players (`src/shared/run-soak.ts`), every action checked
 * against the run's invariants. The unit suite plays twelve seeds a player; this is the one to run
 * before a release or after touching anything between floors - the miss bank, gold, the store
 * stop, bombs, relics. A violation prints its seed, floor, step, action and invariant, which is
 * enough to replay it exactly.
 */
import { MAX_DEPTH } from '../src/shared/depth-rules';
import { INFORMED_SOAK_PLAYERS, SOAK_PLAYERS, soakPoolPurchases, soakRun } from '../src/shared/run-soak';
import { runRelicValue } from './soak-relic-value';
import { runBossCounters } from './soak-boss-counters';
import { runStoreAblation } from './soak-store-ablation';
import { runStartingKits } from './soak-starting-kits';
import { formatSoakEconomy, formatStopChoices } from './soak-economy-report';
import { soakChallenges, soakWeeklyTrials } from '../src/shared/seeded-trials-soak';
import { weeklyWeekKeyUtc } from '../src/shared/daily-seed';

const argv = process.argv.slice(2);
// `yarn soak --ablate-store`: the same seeds with the store on and off, paired (`scripts/soak-store-ablation.ts`).
const ablate = argv.includes('--ablate-store');
if (ablate) void runStoreAblation(argv);
// `yarn soak --relic-value`: each relic given free against none, then three buyers (`scripts/soak-relic-value.ts`).
const relicValue = argv.includes('--relic-value');
if (relicValue && !ablate) void runRelicValue(argv);
// `yarn soak --boss-counters`: per act boss, the death rate with and without each relic held on arrival (`scripts/soak-boss-counters.ts`).
const bossCounters = argv.includes('--boss-counters');
if (bossCounters && !ablate && !relicValue) void runBossCounters(argv);
// `yarn soak --starting-kits`: each starting kit against No kit on paired seeds (`scripts/soak-starting-kits.ts`).
const startingKits = argv.includes('--starting-kits');
if (startingKits && !ablate && !relicValue && !bossCounters) void runStartingKits(argv);
const numberArg = (name: string, fallback: number): number => {
    const raw = argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
    const value = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);
    return Number.isFinite(value) && value > 0 ? value : fallback;
};
const seeds = numberArg('seeds', 200);
const floors = numberArg('floors', 40);
// The Depths (`depth-rules.ts`): `--depths` plays seed i at Depth i mod (MAX_DEPTH + 1), every rung many times over.
const rotateDepths = argv.includes('--depths');

let violations = 0;
// The informed players (ST-0) join the soak: they remember, so peeks and lit cards reach their play.
for (const [name, player] of ablate || relicValue || bossCounters || startingKits || argv.includes('--trials-only') ? [] : Object.entries({ ...SOAK_PLAYERS, ...INFORMED_SOAK_PLAYERS })) {
    const reports = Array.from({ length: seeds }, (_unused, index) =>
        soakRun({ seed: 31_337 + index * 7_919, player, playerName: name, maxFloors: floors, depth: rotateDepths ? index % (MAX_DEPTH + 1) : 0 })
    );
    const found = reports.flatMap((report) => report.violations);
    violations += found.length;
    const ended: Record<string, number> = {};
    for (const report of reports) ended[report.ended] = (ended[report.ended] ?? 0) + 1;
    const total = (read: (report: (typeof reports)[number]) => number): number =>
        reports.reduce((sum, report) => sum + read(report), 0);
    process.stdout.write(
        `${name}: ${seeds} runs, ${total((r) => r.floorsCleared)} floors, ${total((r) => r.turns)} turns, ` +
            `${total((r) => r.purchases)} purchases, ${total((r) => r.bombsUsed)} bombs, ${total((r) => r.sweepsUsed)} sweeps, ${total((r) => r.inscriptionsUsed)} inscriptions, ${total((r) => r.rankedOffersBought[0])}/${total((r) => r.rankedOffersBought[1])}/${total((r) => r.rankedOffersBought[2])} ranked relics bought (common/uncommon/rare), ${total((r) => r.curiosClaimed)} curios, ${total((r) => r.cruciblesUsed)} crucibles, ${total((r) => r.stormGlassesBroken)} storm glasses, ${reports.filter((r) => r.carriedMisersPurse).length} purses, ${total((r) => r.stillBellsRung)} bells, ${total((r) => r.goldEarned)} gold earned (${total((r) => r.comboGoldPaid)} from the combo), ${total((r) => r.missesGranted)} misses granted, ${total((r) => r.relicsBought)} relics, ${total((r) => r.wildMatches)} jokers, ` +
            `colossus: ${total((r) => r.colossiRaised)} raised, ${total((r) => r.colossusHits)} hits, ${total((r) => r.colossiFelled)} felled, ${total((r) => r.colossusSplits)} split, ` +
            `odd cards: largest release ${Math.max(0, ...reports.map((r) => r.largestRelease))}, ${total((r) => r.bossDoorsTaken)} boss doors, ${total((r) => r.wardenTests)} test Wardens, ${total((r) => r.wardensFelled)} felled, ${total((r) => r.wardenDealsAgain)} dealt again, ${total((r) => r.flurryGrabs)} flurry grabs, ${total((r) => r.growingRelics)} growing relics (peak ×${Math.max(1, ...reports.map((r) => r.peakRelicMultiplier)).toFixed(2)}), ${total((r) => r.carves)} carves (${total((r) => r.carvesSpent)} spent), ${total((r) => r.masksDealt)} masks (${total((r) => r.masksDropped)} dropped), ${total((r) => r.sleepersWoken)} Sleepers woken (${total((r) => r.sleepersKeptDown)} kept down), ${total((r) => r.spiralFloors)} Spirals survived (${total((r) => r.spiralRings)} rings sealed), ${total((r) => r.learnedRules)} rules told, ${total((r) => r.dreadBuys)} bought by the Dread, ${total((r) => r.keeperFloors)} Keeper floors (${total((r) => r.keeperSwaps)} swaps), ${total((r) => r.cartographerFloors)} Cartographer floors (${total((r) => r.cartographerTurns)} turns), ${total((r) => r.reprises)} reprises, ${total((r) => r.blueprints)} blueprints, ${total((r) => r.evolutions)} evolutions, ${total((r) => r.fusions)} fusions, ${total((r) => r.awakened)} awakened, ${total((r) => r.layerFloors)} layer floors, ${total((r) => r.layerCardsRisen)} risen, ${total((r) => r.foldFloors)} fold floors, ${total((r) => r.wandererFloors)} wanderer floors, ${total((r) => r.wandererSteps)} steps, ${total((r) => r.turncoatFloors)} turncoat floors, ${total((r) => r.turncoatTurns)} turns of one, ${total((r) => r.hourglassFloors)} hourglass floors, ${total((r) => r.hourglassesCaught)} caught, ${total((r) => r.hourglassesSpent)} run out, ` +
            `realms: ${total((r) => r.realmDoors)} doors, ${total((r) => r.realmWeather)} weather, ${total((r) => r.realmReactions)} reactions, ${total((r) => r.realmDoused)} doused, ${total((r) => r.realmBurnouts)} burnouts, ${total((r) => r.realmVinesCut)} vines cut, ${total((r) => r.realmFrozen)} frozen, ${total((r) => r.realmPeaks)} peaks, ${total((r) => r.realmConfluences)} confluences, ${total((r) => r.realmAttunements)} attunements, ${total((r) => r.realmSmokeFloors)} smoke floors, ${total((r) => r.realmChillFloors)} chill floors, ${total((r) => r.elementCasts)} casts, ${total((r) => r.elementEmpowered)} charges, ${total((r) => r.elementReactions)} element reactions bursting ${total((r) => r.elementBurstPairs)} pairs, peak resonance ${Math.max(...reports.map((r) => r.elementResonancePeak))}, peak charge ${Math.max(...reports.map((r) => r.elementChargePeak))}, peak depth ${Math.max(...reports.map((r) => r.realmDepthPeak))}, ended ${JSON.stringify(ended)}, ` +
            `${found.length} violations\n`
    );
    if (rotateDepths) {
        const byDepth = Array.from({ length: MAX_DEPTH + 1 }, (_unused, depth) => {
            const at = reports.filter((_report, index) => index % (MAX_DEPTH + 1) === depth);
            // Where the players die at each Depth, read against the one-in-twelve Warden target.
            // The soak never takes the win, so a run that cleared 59 floors stood before the Warden.
            const reached = at.filter((report) => report.floorsCleared >= 59).length;
            return `d${depth}: ${at.reduce((sum, report) => sum + report.floorsCleared, 0)} floors, ${reached}/${at.length} reached the Warden, ${at.reduce((sum, report) => sum + report.violations.length, 0)} violations`;
        });
        process.stdout.write(`  by depth: ${byDepth.join('; ')}
`);
    }
    // ST-1: gold at each stop against the shelf, the fourth relic, where the gold came from.
    process.stdout.write(`${formatSoakEconomy(name, reports).join('\n')}\n`);
    // Rules 113 (`stop-choice-rules.ts`): how often a stop was a choice, not only a purchase.
    const tallies = reports.flatMap((report) => (report.stopChoice ? [report.stopChoice] : []));
    if (tallies.length > 0) process.stdout.write(`${formatStopChoices(name, tallies, reports.flatMap((report) => report.stops))}\n`);
    // ST-4 (rules 114): the stops each ready pool relic was bought at; the soak test requires every one bought by some player.
    const pool = soakPoolPurchases(reports);
    if (pool.length > 0) process.stdout.write(`  pool relics bought (stops): ${pool.map((entry) => `${entry.id} ${entry.bought}`).join(', ')}\n`);
    for (const violation of found.slice(0, 10)) {
        process.stdout.write(`  ${JSON.stringify(violation)}\n`);
    }
}

// The seeded trials and the challenges (`seeded-trials-soak.ts`): 52 weeks from this one and every challenge, played by
// the average and the careful players under every invariant. `--trials-only` skips the players above.
if (!ablate && !relicValue && !bossCounters && !startingKits) {
    const trials = [...soakWeeklyTrials(weeklyWeekKeyUtc(Date.now()), 52), ...soakChallenges()];
    for (const name of ['average', 'careful'] as const) {
        const reports = trials.map((trial, index) =>
            soakRun({ seed: 31_337 + index * 7_919, player: SOAK_PLAYERS[name], playerName: `trial-${name}`, maxFloors: floors, trial })
        );
        const found = reports.flatMap((report) => report.violations);
        violations += found.length;
        // The soak never takes the win: a run that cleared 39 floors stood before the Warden (floor 40, rules 93).
        const reached = reports.filter((report) => report.floorsCleared >= 39).length;
        process.stdout.write(
            `trials (${name}): ${reports.length} runs (52 weeks, ${trials.length - 52} challenges), ${reports.reduce((sum, report) => sum + report.floorsCleared, 0)} floors, ` +
                `${reports.filter((report) => report.trial !== undefined).length} under a trial, ${reached} reached the Warden, ${found.length} violations\n`
        );
        for (const violation of found.slice(0, 10)) process.stdout.write(`  ${JSON.stringify(violation)}\n`);
    }
}

if (argv.includes('--check')) {
    if (violations > 0) {
        process.stderr.write(`Run soak failed: ${violations} violations\n`);
        process.exit(1);
    }
    process.stdout.write('Run soak passed\n');
}
