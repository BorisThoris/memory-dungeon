/**
 * Is every seeded trial and every authored challenge winnable? Run: yarn sim:trials [--weeks 52] [--from 2026W52] [--seeds 100] [--check]
 *
 * The weekly trial (`daily-seed.ts`, `trial-modifiers.ts`) draws a fixed set of modifiers per ISO week, the daily one per
 * day, and each authored challenge (`authored-challenges.ts`) has its own setup. Each distinct setup is played by the
 * survival sim's players (`sim-survival.ts`: perfect memory, a flip missed at a fixed rate) over the Warden gate's seed
 * sample, and judged by the owner's bar (CLAUDE.md, "Game design decisions"; `judgeWardenReach`): at 15% misses half of
 * runs reach the Warden, and some run at 10% clears it.
 *
 * - Every week in the window and every daily modifier is held to that bar.
 * - Every challenge must be won by the 10% player (`--check` fails otherwise); its 15% reach share is reported, as a
 *   challenge is allowed to be harder than the plain descent.
 * - Each week's own seed is also played by both players and reported (a single seed is one board's luck, so it is
 *   reported, not judged).
 *
 * The sim does not shuffle or pin, so the two vows cost it nothing; what it measures is the kit, Wild and the Depth.
 * Sharded like the gate's sims: `node scripts/gate-shards.mjs <n> tsx scripts/sim-trials.ts ...`.
 */
import { GAME_RULES_VERSION } from '../src/shared/contracts';
import { weeklyShareKey, weeklySeedForWeekKey, weeklyWeekKeyToUtcMs, weeklyWeekKeyUtc } from '../src/shared/daily-seed';
import { DAILY_MODIFIER_POOL, trialModifierCode, trialModifiersLine, weeklyTrialModifiers, withTrialModifiers, type TrialModifier } from '../src/shared/trial-modifiers';
import { AUTHORED_CHALLENGES, challengeRunOptions } from '../src/shared/authored-challenges';
import type { CreateRunOptions } from '../src/shared/run-creation-rules';
import type { RunShareKey } from '../src/shared/run-share-key';
import { CHAOS_MUTATORS } from '../src/shared/floor-mutator-schedule';
import { SURVIVAL_FLOOR_CAP, SURVIVAL_GATE_SEEDS, judgeWardenReach, simulateSurvivalRun, summarizeSurvivalRuns, WARDEN_CLEAN_MISS_RATE, WARDEN_REACH_MISS_RATE, type SurvivalRun } from './sim-survival';
import { measureSharded, readShardMode } from './gate-shard';

const RATES = [WARDEN_CLEAN_MISS_RATE, WARDEN_REACH_MISS_RATE] as const;

/** A share key's setup as `createNewRun` options, the way `createRunFromShareKey` builds it (seed aside). */
const optionsOfKey = (key: RunShareKey): CreateRunOptions => ({
    ...(key.depth ? { depth: key.depth } : {}),
    startingKit: key.startingKit ?? null,
    relicBans: [],
    ...(key.variant === 'scholar' ? { activeContract: { maxMismatches: null, noShuffle: true } } : {}),
    ...(key.variant === 'pin_vow' ? { activeContract: { maxMismatches: null, maxPinsTotalRun: 10, noShuffle: false } } : {}),
    ...(key.variant === 'wild' ? { enableWildJoker: true, wildMenuRun: true, activeMutators: [...CHAOS_MUTATORS] } : {})
});

const plainKey = (modifiers: readonly TrialModifier[]): RunShareKey => withTrialModifiers({ variant: 'classic', rulesVersion: GAME_RULES_VERSION, seed: 1 }, modifiers);

interface Setup {
    readonly id: string;
    readonly label: string;
    readonly options: CreateRunOptions;
    /** A challenge: judged by the 10% player only. */
    readonly challenge: boolean;
}

const arg = (name: string): string | undefined => {
    const index = process.argv.indexOf(`--${name}`);
    return index >= 0 ? process.argv[index + 1] : undefined;
};

const weekCount = Number(arg('weeks') ?? 52);
const seedCount = Number(arg('seeds') ?? SURVIVAL_GATE_SEEDS.length);
const firstWeek = arg('from') ?? weeklyWeekKeyUtc(Date.now());
const firstMonday = weeklyWeekKeyToUtcMs(firstWeek);
if (firstMonday === null) throw new Error(`not an ISO week: ${firstWeek}`);
const weeks = Array.from({ length: weekCount }, (_unused, index) => weeklyWeekKeyUtc(firstMonday + index * 7 * 86_400_000));

// Every distinct setup once: the weeks share sets, and the daily's pool is nine.
const setups = new Map<string, Setup>();
// The sim neither shuffles nor pins, so a vow plays exactly as its plain twin: one setup per kit, Wild and Depth.
const addTrial = (modifiers: readonly TrialModifier[]): string => {
    const played = modifiers.filter((modifier) => modifier.kind !== 'vow');
    const id = `trial:${trialModifierCode(played) || 'plain'}`;
    if (!setups.has(id)) setups.set(id, { id, label: trialModifiersLine(played) || 'plain (a vow alone)', options: optionsOfKey(plainKey(played)), challenge: false });
    return id;
};
const weekSetup = new Map(weeks.map((week) => [week, addTrial(weeklyTrialModifiers(week))]));
for (const modifier of DAILY_MODIFIER_POOL) addTrial([modifier]);
for (const challenge of AUTHORED_CHALLENGES) {
    setups.set(`challenge:${challenge.id}`, { id: `challenge:${challenge.id}`, label: challenge.name, options: challengeRunOptions(challenge), challenge: true });
}
const setupList = [...setups.values()];
const seeds = SURVIVAL_GATE_SEEDS.slice(0, seedCount);

// Items: every setup x rate x sample seed, then every week's own seed x rate.
const sampleItems = setupList.length * RATES.length * seeds.length;
const weekItems = weeks.length * RATES.length;

const main = async (): Promise<void> => {
    const runs = await measureSharded(readShardMode(process.argv), sampleItems + weekItems, (index): SurvivalRun => {
        if (index < sampleItems) {
            const setup = setupList[Math.floor(index / (RATES.length * seeds.length))]!;
            const rate = RATES[Math.floor(index / seeds.length) % RATES.length]!;
            return simulateSurvivalRun(seeds[index % seeds.length]!, rate, SURVIVAL_FLOOR_CAP, false, 0, setup.options);
        }
        const at = index - sampleItems;
        const week = weeks[Math.floor(at / RATES.length)]!;
        const rate = RATES[at % RATES.length]!;
        return simulateSurvivalRun(weeklySeedForWeekKey(week), rate, SURVIVAL_FLOOR_CAP, false, 0, optionsOfKey(weeklyShareKey(week, GAME_RULES_VERSION)));
    });
    if (runs === null) return;
    const issues: string[] = [];
    const share = (count: number): string => `${Math.round((count / seeds.length) * 100)}%`;
    console.log(`seeded trials and challenges: ${setupList.length} setups x ${seeds.length} seeds, weeks ${weeks[0]}..${weeks.at(-1)}`);
    console.log('setup                                              10% cleared   15% reached   verdict');
    const verdicts = new Map<string, boolean>();
    setupList.forEach((setup, setupIndex) => {
        const base = setupIndex * RATES.length * seeds.length;
        const rows = RATES.map((rate, rateIndex) => summarizeSurvivalRuns(rate, runs.slice(base + rateIndex * seeds.length, base + (rateIndex + 1) * seeds.length)));
        const clean = rows[0]!;
        const average = rows[1]!;
        const found = setup.challenge ? (clean.wardenCleared === 0 ? ['no run at 10% misses clears the Warden'] : []) : judgeWardenReach(rows, seeds.length);
        verdicts.set(setup.id, found.length === 0);
        for (const issue of found) issues.push(`${setup.label}: ${issue}`);
        console.log(
            `${`${setup.challenge ? '[challenge] ' : ''}${setup.label}`.slice(0, 50).padEnd(50)} ${share(clean.wardenCleared).padStart(11)}   ${share(average.wardenCleared + average.wardenFell).padStart(11)}   ${found.length === 0 ? 'ok' : 'FAILS'}`
        );
    });
    console.log('\nweek      seed         modifiers                                         set   own seed 10% / 15%');
    weeks.forEach((week, weekIndex) => {
        const own = runs.slice(sampleItems + weekIndex * RATES.length, sampleItems + (weekIndex + 1) * RATES.length);
        const id = weekSetup.get(week)!;
        console.log(
            `${week}  ${String(weeklySeedForWeekKey(week)).padStart(10)}   ${trialModifiersLine(weeklyTrialModifiers(week)).slice(0, 48).padEnd(48)}  ${verdicts.get(id) ? 'ok   ' : 'FAILS'} floor ${own[0]!.floorReached}${own[0]!.warden === 'cleared' ? ' (felled)' : ''} / ${own[1]!.floorReached}${own[1]!.warden === 'cleared' ? ' (felled)' : ''}`
        );
    });
    if (process.argv.includes('--check')) {
        for (const issue of issues) console.error(issue);
        if (issues.length > 0) process.exit(1);
        console.log('every trial setup meets the bar, and every challenge is won');
    }
};

void main();
