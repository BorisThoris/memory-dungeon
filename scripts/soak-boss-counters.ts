/**
 * Boss counters (`docs/product/COMPETITOR_REFRESH_2026-12-10.md`, "Boss counters"). Run:
 *
 *   yarn soak --boss-counters [--seeds=400] [--seed-bases=31337,1000003] [--floors=40] [--jobs=6]
 *                             [--players=average,informed-average,informed-careful] [--min-arm=30] [--json=out.json]
 *
 * A Replicat review says a boss can hard-counter a build by chance. This asks whether any of our act bosses (the
 * Keeper of Halls, the Cartographer, the Warden; every level `isActBossLevel` names) ends runs disproportionately for
 * players holding a particular relic.
 *
 * The soak players play whole runs with the store on (each its own buyer), seed i of a base at `base + i * 7919`. For
 * every floor a run opens, the relics it holds then are read through `soakRun`'s `observe` hook, after the stop before
 * it has sold, so a relic sold, set aside, evolved or given by a boss door counts as it stood on arrival. Each arrival
 * ends one of three ways: the run died there, cleared it, or was censored there (the action budget or a Spiral stall);
 * a censored arrival is left out of both arms and counted.
 *
 * Per boss and base: arrivals, deaths and the death rate. Per relic held on arrival by `--min-arm` runs or more (and
 * not held by as many): the death rate with it and without it, and their difference stratified by player
 * (Mantel-Haenszel weights, so a relic one player buys more is not read as the other player's skill), with a 95%
 * interval from Agresti-Caffo variances (a death and a survival added to each arm, which keeps a small arm with no
 * deaths from a zero-width interval). The control is the same contrast on the three ordinary floors before the boss:
 * a relic whose holders die more everywhere is a weak relic or a weak build, not a boss counter. Flags:
 *
 * - `boss`: the interval of the boss difference lies above zero on every seed base;
 * - `counter`: also the difference of differences (boss minus control, its variance the sum of the two) lies above
 *   zero on every base. Only that is a hard counter.
 *
 * `--shard=i/n` plays every n-th run and prints it (`gate-shard.ts`); `--merge` reads them back; `--jobs=N` does both
 * in one call with N child processes. Not a gate: a report, reached by `yarn soak --boss-counters`.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

import type { RelicId } from '../src/shared/contracts';
import { GAME_RULES_VERSION } from '../src/shared/contracts';
import { isActBossLevel, pickFloorScheduleEntry } from '../src/shared/floor-mutator-schedule';
import { heldRelicIds } from '../src/shared/run-relic-rules';
import { INFORMED_SOAK_PLAYERS, SOAK_PLAYERS, soakRun, type SoakPlayer } from '../src/shared/run-soak';
import { assembleShardItems, measureSharded, parseShardPartials, readShardMode, type ShardItem } from './gate-shard';
import { fixed, pct, table } from './soak-store-ablation';

export const BOSS_COUNTER_SEED_BASES: readonly number[] = [31_337, 1_000_003];
const SEED_STEP = 7_919;
/** Ordinary floors before a boss read as its control. */
export const CONTROL_FLOORS = 3;
/** z for a two-sided 95% interval. */
const Z95 = 1.959_964;

const ALL_PLAYERS: Readonly<Record<string, SoakPlayer>> = {
    average: SOAK_PLAYERS.average,
    'informed-average': INFORMED_SOAK_PLAYERS['informed-average'],
    'informed-careful': INFORMED_SOAK_PLAYERS['informed-careful']
};

/** One run, as the report needs it. */
export interface BossCounterRun {
    base: number;
    player: string;
    seedIndex: number;
    /** Every floor the run opened, and the relics it held as it did. */
    arrivals: Array<{ level: number; relics: RelicId[] }>;
    /** The deepest floor it cleared (0 for none), and the floor it died on (null when it did not die). */
    lastCleared: number;
    deathLevel: number | null;
    violations: number;
}

export type ArrivalOutcome = 'died' | 'cleared' | 'censored';

/** How a run's stay on `level` ended, or null when it never opened that floor. */
export const arrivalOutcome = (run: Pick<BossCounterRun, 'arrivals' | 'lastCleared' | 'deathLevel'>, level: number): ArrivalOutcome | null => {
    if (!run.arrivals.some((arrival) => arrival.level === level)) return null;
    if (run.deathLevel === level) return 'died';
    if (run.lastCleared >= level) return 'cleared';
    return 'censored';
};

/** Deaths and arrivals (censored ones left out) in one arm of one stratum. */
export interface Arm {
    deaths: number;
    n: number;
}
/** One stratum (a player): the arm holding the relic and the arm without it. */
export interface Stratum {
    with: Arm;
    without: Arm;
}

export interface RiskDifference {
    /** Mantel-Haenszel risk difference, holders minus the rest. */
    diff: number;
    variance: number;
    low: number;
    high: number;
}

/**
 * The death-rate difference (holders minus the rest) over strata, Mantel-Haenszel weighted (w = n1 n0 / (n1 + n0)),
 * with Agresti-Caffo variances per stratum (p~ = (d + 1) / (n + 2)). A stratum missing an arm carries no weight.
 * NaN when no stratum has both arms.
 */
export const stratifiedRiskDifference = (strata: readonly Stratum[]): RiskDifference => {
    let weight = 0;
    let weighted = 0;
    let varianceSum = 0;
    for (const { with: w, without: o } of strata) {
        if (w.n <= 0 || o.n <= 0) continue;
        const k = (w.n * o.n) / (w.n + o.n);
        weight += k;
        weighted += k * (w.deaths / w.n - o.deaths / o.n);
        const pw = (w.deaths + 1) / (w.n + 2);
        const po = (o.deaths + 1) / (o.n + 2);
        varianceSum += k * k * ((pw * (1 - pw)) / (w.n + 2) + (po * (1 - po)) / (o.n + 2));
    }
    if (weight === 0) return { diff: Number.NaN, variance: Number.NaN, low: Number.NaN, high: Number.NaN };
    const diff = weighted / weight;
    const variance = varianceSum / (weight * weight);
    const half = Z95 * Math.sqrt(variance);
    return { diff, variance, low: diff - half, high: diff + half };
};

/** Boss minus control, the variance the sum of the two (conservative when the two move together). */
export const differenceOfDifferences = (boss: RiskDifference, control: RiskDifference): RiskDifference => {
    const diff = boss.diff - control.diff;
    const variance = boss.variance + control.variance;
    const half = Z95 * Math.sqrt(variance);
    return { diff, variance, low: diff - half, high: diff + half };
};

/** The strata (one per player) for a relic on a set of floors: every uncensored arrival on one of `levels`. */
export const relicStrata = (runs: readonly BossCounterRun[], players: readonly string[], relic: RelicId, levels: readonly number[]): Stratum[] =>
    players.map((player) => {
        const stratum: Stratum = { with: { deaths: 0, n: 0 }, without: { deaths: 0, n: 0 } };
        for (const run of runs) {
            if (run.player !== player) continue;
            for (const level of levels) {
                const outcome = arrivalOutcome(run, level);
                if (outcome === null || outcome === 'censored') continue;
                const holds = run.arrivals.find((arrival) => arrival.level === level)!.relics.includes(relic);
                const arm = holds ? stratum.with : stratum.without;
                arm.n += 1;
                if (outcome === 'died') arm.deaths += 1;
            }
        }
        return stratum;
    });

/** The ordinary floors right before a boss (never itself a boss floor, never under 1). */
export const controlLevels = (boss: number, rulesVersion: number = GAME_RULES_VERSION): number[] =>
    Array.from({ length: CONTROL_FLOORS }, (_unused, index) => boss - 1 - index).filter((level) => level >= 1 && !isActBossLevel(level, rulesVersion));

export interface RelicContrast {
    relic: RelicId;
    holders: number;
    others: number;
    holderRate: number;
    otherRate: number;
    boss: RiskDifference;
    control: RiskDifference;
    excess: RiskDifference;
}

const total = (strata: readonly Stratum[], arm: 'with' | 'without', field: keyof Arm): number => strata.reduce((sum, stratum) => sum + stratum[arm][field], 0);

/** Every relic held on arrival at `boss` by at least `minArm` runs, and not held by as many, in one seed base. */
export const relicContrasts = (runs: readonly BossCounterRun[], players: readonly string[], boss: number, minArm: number, rulesVersion: number = GAME_RULES_VERSION): RelicContrast[] => {
    const relics = [...new Set(runs.flatMap((run) => run.arrivals.filter((arrival) => arrival.level === boss).flatMap((arrival) => arrival.relics)))].sort();
    const control = controlLevels(boss, rulesVersion);
    return relics.flatMap((relic) => {
        const strata = relicStrata(runs, players, relic, [boss]);
        const holders = total(strata, 'with', 'n');
        const others = total(strata, 'without', 'n');
        if (holders < minArm || others < minArm) return [];
        const bossDiff = stratifiedRiskDifference(strata);
        const controlDiff = stratifiedRiskDifference(relicStrata(runs, players, relic, control));
        return [
            {
                relic,
                holders,
                others,
                holderRate: total(strata, 'with', 'deaths') / holders,
                otherRate: total(strata, 'without', 'deaths') / others,
                boss: bossDiff,
                control: controlDiff,
                excess: differenceOfDifferences(bossDiff, controlDiff)
            }
        ];
    });
};

export type CounterFlag = 'counter' | 'boss' | null;

/**
 * A relic's flag at one boss over every seed base: `boss` when its holders die more there on every base (the boss
 * interval above zero), `counter` when also more than on the floors before it on every base. A base where the relic
 * did not reach the arm minimum keeps it unflagged.
 */
export const flagCounter = (byBase: ReadonlyArray<RelicContrast | undefined>): CounterFlag => {
    if (byBase.length === 0 || byBase.some((contrast) => contrast === undefined)) return null;
    const contrasts = byBase as readonly RelicContrast[];
    if (!contrasts.every((contrast) => contrast.boss.low > 0)) return null;
    return contrasts.every((contrast) => contrast.excess.low > 0) ? 'counter' : 'boss';
};

/** The boss floors a run of `floors` floors can open: every level `isActBossLevel` names. */
export const bossLevels = (floors: number, rulesVersion: number = GAME_RULES_VERSION): number[] =>
    Array.from({ length: floors }, (_unused, index) => index + 1).filter((level) => isActBossLevel(level, rulesVersion));

const bossName = (level: number): string => (pickFloorScheduleEntry(1, GAME_RULES_VERSION, level, 'endless').floorArchetypeId ?? 'boss').replace(/_hall$/u, '');

const parseArgs = (argv: readonly string[]) => {
    const value = (name: string): string | undefined => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
    const count = (name: string, fallback: number): number => {
        const parsed = Number.parseInt(value(name) ?? '', 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };
    const only = value('players')?.split(',');
    const players = Object.keys(ALL_PLAYERS).filter((name) => !only || only.includes(name));
    const bases = value('seed-bases')
        ?.split(',')
        .map((part) => Number.parseInt(part, 10))
        .filter((base) => Number.isFinite(base)) ?? [...BOSS_COUNTER_SEED_BASES];
    return { seeds: count('seeds', 400), floors: count('floors', 40), jobs: count('jobs', 1), minArm: count('min-arm', 30), players, bases, json: value('json') };
};
type Options = ReturnType<typeof parseArgs>;

const itemOf = (options: Options, index: number) => {
    const perBase = options.players.length * options.seeds;
    const base = options.bases[Math.floor(index / perBase)]!;
    const player = options.players[Math.floor((index % perBase) / options.seeds)]!;
    return { base, player, seedIndex: index % options.seeds };
};

const playRun = (options: Options, index: number): BossCounterRun => {
    const { base, player, seedIndex } = itemOf(options, index);
    const arrivals: BossCounterRun['arrivals'] = [];
    let lastCleared = 0;
    const report = soakRun({
        seed: base + seedIndex * SEED_STEP,
        player: ALL_PLAYERS[player]!,
        playerName: player,
        maxFloors: options.floors,
        maxActions: options.floors * 400,
        observe: (before, next) => {
            if (next.board && next.board.level !== before.board?.level) arrivals.push({ level: next.board.level, relics: heldRelicIds(next).sort() });
            if (next.status === 'levelComplete' && before.status !== 'levelComplete' && next.board) lastCleared = Math.max(lastCleared, next.board.level);
        }
    });
    // The first floor opens before any action, so the hook never sees it: the run holds no relic then.
    if (!arrivals.some((arrival) => arrival.level === 1)) arrivals.unshift({ level: 1, relics: [] });
    return { base, player, seedIndex, arrivals, lastCleared, deathLevel: report.deathFloor?.floor ?? null, violations: report.violations.length };
};

/** `--jobs=N`: this script as N shards, their partial lines read back in order. */
const runJobs = async (options: Options, argv: readonly string[], totalItems: number): Promise<BossCounterRun[]> => {
    const passOn = argv.filter((arg) => !/^--(jobs|json|shard)=/u.test(arg) && arg !== '--merge');
    const outputs = await Promise.all(
        Array.from({ length: options.jobs }, (_unused, index) =>
            new Promise<string>((resolvePromise, reject) => {
                const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!, ...passOn, `--shard=${index + 1}/${options.jobs}`], { stdio: ['ignore', 'pipe', 'inherit'] });
                const chunks: Buffer[] = [];
                child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
                child.on('exit', (code) => (code === 0 ? resolvePromise(Buffer.concat(chunks).toString('utf8')) : reject(new Error(`shard ${index + 1} exited ${code}`))));
            })
        )
    );
    return assembleShardItems(totalItems, outputs.flatMap((text) => parseShardPartials<BossCounterRun>(text) as ShardItem<BossCounterRun>[]));
};

const rd = (value: RiskDifference): string => `${fixed(100 * value.diff, 1)} [${fixed(100 * value.low, 1)}, ${fixed(100 * value.high, 1)}]`;

export const runBossCounters = async (argv: readonly string[]): Promise<void> => {
    const options = parseArgs(argv);
    const totalItems = options.bases.length * options.players.length * options.seeds;
    const started = Date.now();
    const runs =
        options.jobs > 1 && !argv.some((arg) => arg.startsWith('--shard=') || arg === '--merge')
            ? await runJobs(options, argv, totalItems)
            : await measureSharded<BossCounterRun>(readShardMode(argv), totalItems, (index) => playRun(options, index));
    if (runs === null) return;

    const bosses = bossLevels(options.floors);
    const lines = [
        `# Boss counters: ${options.seeds} seeds x ${options.players.length} players (${options.players.join(', ')}) x seed bases ${options.bases.join(', ')}, cap ${options.floors} floors, store on, rules ${GAME_RULES_VERSION} (${((Date.now() - started) / 1000).toFixed(0)} s)`,
        `Relic arm minimum ${options.minArm}; differences in percentage points, holders minus the rest, stratified by player; control = the ${CONTROL_FLOORS} ordinary floors before the boss.`
    ];
    const contrasts = new Map<string, RelicContrast>();
    lines.push('\n## Per boss: arrivals, deaths, censored, death rate (per player and all)');
    const rows: string[][] = [];
    for (const boss of bosses) {
        for (const base of options.bases) {
            for (const player of [...options.players, 'all']) {
                const at = runs.filter((run) => run.base === base && (player === 'all' || run.player === player));
                const outcomes = at.map((run) => arrivalOutcome(run, boss)).filter((outcome) => outcome !== null);
                const deaths = outcomes.filter((outcome) => outcome === 'died').length;
                const censored = outcomes.filter((outcome) => outcome === 'censored').length;
                const control = controlLevels(boss);
                const controlOutcomes = at.flatMap((run) => control.map((level) => arrivalOutcome(run, level))).filter((outcome) => outcome !== null && outcome !== 'censored');
                rows.push([
                    `${boss} ${bossName(boss)}`,
                    String(base),
                    player,
                    `${outcomes.length} of ${at.length}`,
                    String(deaths),
                    String(censored),
                    pct(deaths, outcomes.length - censored),
                    pct(controlOutcomes.filter((outcome) => outcome === 'died').length, controlOutcomes.length)
                ]);
            }
        }
    }
    lines.push(table(['boss', 'base', 'player', 'reached', 'died there', 'censored', 'death rate', 'control floors death rate'], rows));

    for (const boss of bosses) {
        const perBase = options.bases.map((base) => {
            const list = relicContrasts(runs.filter((run) => run.base === base), options.players, boss, options.minArm);
            for (const contrast of list) contrasts.set(`${boss}:${base}:${contrast.relic}`, contrast);
            return new Map(list.map((contrast) => [contrast.relic, contrast]));
        });
        const relics = [...new Set(perBase.flatMap((map) => [...map.keys()]))].sort();
        lines.push(`\n## ${boss} ${bossName(boss)}: death rate with and without each relic held on arrival (${relics.length} relics over the arm minimum on some base)`);
        if (relics.length === 0) {
            lines.push('(no relic held by enough arrivals)');
            continue;
        }
        lines.push(
            table(
                ['relic', ...options.bases.flatMap((base) => [`${base} n with/without`, 'rate with/without', 'boss diff [95%]', 'control diff', 'excess [95%]']), 'flag'],
                relics.map((relic) => [
                    relic,
                    ...perBase.flatMap((map) => {
                        const contrast = map.get(relic);
                        if (!contrast) return ['-', '-', '-', '-', '-'];
                        return [`${contrast.holders}/${contrast.others}`, `${fixed(100 * contrast.holderRate, 0)}%/${fixed(100 * contrast.otherRate, 0)}%`, rd(contrast.boss), fixed(100 * contrast.control.diff, 1), rd(contrast.excess)];
                    }),
                    flagCounter(perBase.map((map) => map.get(relic))) ?? '-'
                ])
            )
        );
    }
    const flagged = bosses.flatMap((boss) => {
        const relics = [...new Set([...contrasts.keys()].filter((key) => key.startsWith(`${boss}:`)).map((key) => key.split(':')[2] as RelicId))];
        return relics.flatMap((relic) => {
            const flag = flagCounter(options.bases.map((base) => contrasts.get(`${boss}:${base}:${relic}`)));
            return flag ? [`${boss} ${bossName(boss)}: ${relic} (${flag})`] : [];
        });
    });
    lines.push(`\nFlagged (interval above zero on every base): ${flagged.length > 0 ? flagged.join('; ') : 'none'}`);
    process.stdout.write(`${lines.join('\n')}\n`);
    if (options.json) writeFileSync(options.json, JSON.stringify({ options, bosses, runs }));
    const violations = runs.reduce((sum, run) => sum + run.violations, 0);
    if (violations > 0) {
        process.stderr.write(`Boss counters: ${violations} invariant violations (replay with yarn soak)\n`);
        process.exitCode = 1;
    }
};

if (/soak-boss-counters\.ts$/u.test(process.argv[1] ?? '')) void runBossCounters(process.argv.slice(2));
