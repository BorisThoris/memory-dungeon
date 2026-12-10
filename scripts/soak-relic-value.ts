/**
 * The relic-value report (R7, R9, R14 of `docs/product/PLAYER_RESEARCH_2026-11-27.md`). Run:
 *
 *   yarn soak --relic-value [--seeds=200] [--floors=60] [--jobs=8] [--players=informed-average] [--json=out.json]
 *
 * The store ablation's planned buyer ranks relics by a fixed order, so "Deep Pockets bought every time it is
 * offered" says nothing about whether it is worth more than the others. This measures it.
 *
 * **Phase A, value (R7).** For every relic a stop on the current rules can shelve (`storeRelicPool`), each informed
 * player plays the same seeds with the store off (arm `none`), once given that relic free at the run's **first
 * stop** (after floor 3; `giftRelic`) and once with nothing. A run that dies before the stop is the same run in
 * both arms (a paired difference of 0), so every gain is diluted by the share of runs that never reach floor 3,
 * equally for every relic. Per relic: the mean paired gain in floors cleared with a seeded bootstrap 95% interval,
 * the median, better/same/worse, and the flags of `flagRelicValues` (dominant: over twice the median relic's gain
 * and its interval above the next-best mean; useless: the interval reaches 0 or the gain is under half a floor).
 * From rules 110 a relic is judged in what it acts on (`soakRelicMeasure`): a gold relic by the paired gold the run
 * earned, a score relic by its paired final score, each flagged only against relics counted the same way; the
 * floor, gold and score gains of every relic are printed side by side.
 *
 * `--relics=a,b` measures only those relics (with the base arm), `--choice=off` skips phase B, and `--seed-base=N`
 * plays another seed set (tune on one, report on the default), for iterating on a rework.
 *
 * `--include-held` (measurement only) adds the pool relics ST-4 built but holds back (`heldBackRelics`: not in
 * `RELIC_POOL_READY`, so no shelf offers them and, given, they never act) to phase A and R9, readied for phase A's
 * runs alone (`withRelicsReady`), to ask whether one now earns a place. No shelf changes: phase B plays the shipped
 * ready set, so a held relic reads 0 offers there.
 *
 * **Payback (R9).** From the gifted runs (every one holds the relic from floor 3): floors from the stop to the
 * floor it first paid, by `soakPaybackKind` (a logged trigger; for passives, the slot, study, gold or score rule
 * in `run-soak.ts`), median and the share of holders it ever paid. The rule: median at most 2.
 *
 * **Phase B, choice (R14).** The same seeds with the store on, under three buyers: the fixed `planned` one, a
 * `random-relic` buyer (one relic a stop at even odds) and a `value` buyer (one relic a stop, the highest measured
 * gain of phase A for that player). Per relic and act: pick rate when on the shelf, and when affordable, and the
 * relics it was most often taken over.
 *
 * `--gift-arm=normal` (measurement only) plays phase A with the store on (the planned buyer shops at every stop, the
 * gift in hand from the first), so a gold relic's gain reads in the floors its gold buys at the store (the value table of
 * `yarn soak --ablate-store --buyer=value`, 2026-12-10). The shelf is then the shipped one: a held-back relic is readied
 * only in the runs it is gifted in, and only while that run plays. Without it phase A is store-off, as always.
 *
 * `--jobs=N` splits each phase over N child processes (`--shard=k/N`). Not a gate: a report, reached by `yarn soak`.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { RelicId } from '../src/shared/contracts';
import { DESCENT_ACTS } from '../src/shared/floor-mutator-schedule';
import {
    flagRelicValues,
    INFORMED_SOAK_PLAYERS,
    soakPaybackKind,
    soakRelicMeasure,
    soakRun,
    storeRelicPool,
    type SoakRelicMeasure,
    type SoakPlayer,
    type SoakRelicValue,
    type SoakStopRecord,
    type SoakStoreArm
} from '../src/shared/run-soak';
import { bootstrapMean, fixed, mean, median, pct, table } from './soak-store-ablation';
import { relicDesign } from '../src/shared/relic-design-rules';
import { RELIC_POOL_IDS, RELIC_POOL_READY } from '../src/shared/relic-pool-rules';

/** The pool relics built but held back (ST-4): not ready, so never shelved, and a gift of one never acts. */
export const heldBackRelics = (): RelicId[] => RELIC_POOL_IDS.filter((id) => !RELIC_POOL_READY.has(id));

/**
 * Measurement only (`--include-held`): readies `ids` in this process while `play` runs, then puts the ready set back.
 * Every gate (the dispatch's live hooks, `relicPoolOffered`, the gift's `poolRelicShelved`) reads the one
 * `RELIC_POOL_READY` set, so this is the whole switch; the shipped game never calls it.
 */
export const withRelicsReady = async <T>(ids: readonly RelicId[], play: () => T | Promise<T>): Promise<T> => {
    const ready = RELIC_POOL_READY as Set<RelicId>;
    const added = ids.filter((id) => !ready.has(id));
    for (const id of added) ready.add(id);
    try {
        return await play();
    } finally {
        for (const id of added) ready.delete(id);
    }
};

/**
 * Measurement only (`yarn soak --ablate-store --unready=<ids>`): the counterpart of `withRelicsReady`. Takes the named
 * shipped pool relics off the ready set while `play` runs, so the shelf stands as it did before they were readied (a
 * smaller pool on the current rules), then puts them back. The shipped game never calls it.
 */
export const withRelicsUnready = async <T>(ids: readonly RelicId[], play: () => T | Promise<T>): Promise<T> => {
    const ready = RELIC_POOL_READY as Set<RelicId>;
    const removed = ids.filter((id) => ready.has(id));
    for (const id of removed) ready.delete(id);
    try {
        return await play();
    } finally {
        for (const id of removed) ready.add(id);
    }
};

const DEFAULT_SEED_BASE = 31_337;
/** The gambles in the pool (R10): relics whose cost depends on how the run is played (`RELIC_DESIGN.downside`). */
const GAMBLES: readonly RelicId[] = storeRelicPool().filter((id) => relicDesign(id)?.downside === 'gamble');
const SEED_STEP = 7_919;
const BUYERS = ['planned', 'random-relic', 'value'] as const;
type Buyer = (typeof BUYERS)[number];
const ACTS = [...DESCENT_ACTS.map((act) => act.id), 'endless'] as const;

interface Task {
    phase: 'A' | 'B';
    player: string;
    /** Phase A: `base` or the relic given; phase B: the buyer. */
    arm: string;
    seedIndex: number;
}

interface ValueRun extends Task {
    floorsCleared: number;
    /** Gold the run earned, and its score at the end (R7 for gold and score relics). */
    goldEarned: number;
    finalScore: number;
    violations: number;
    /** Stopped by the floor cap or the action budget (a Spiral stall) rather than by the dungeon: censored. */
    capped: boolean;
    /** Phase B: every relic the run bought, when, and the floor it first paid (R9 per relic bought). */
    bought: Array<{ id: RelicId; boughtFloor: number; paybackFloor: number | null }>;
    /** Phase A, a gifted run: the stop's floor and the floor it first paid, when it did. */
    giftFloor: number | null;
    paybackFloor: number | null;
    /** R10: lives each gamble held this run won and cost (`SoakRelicRecord.won`, `lost`). */
    gambles: Partial<Record<RelicId, { won: number; spent: number; lost: number }>>;
    stops: Array<Pick<SoakStopRecord, 'floor' | 'act' | 'shelf' | 'bought' | 'passed'>>;
}

type Values = Record<string, Partial<Record<RelicId, number>>>;

const parseArgs = (argv: readonly string[]) => {
    const value = (name: string): string | undefined => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
    const count = (name: string, fallback: number): number => {
        const parsed = Number.parseInt(value(name) ?? '', 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };
    const players: Record<string, SoakPlayer> = { ...INFORMED_SOAK_PLAYERS };
    const only = value('players')?.split(',');
    if (only) for (const name of Object.keys(players)) if (!only.includes(name)) delete players[name];
    const shard = value('shard')?.split('/').map((part) => Number.parseInt(part, 10));
    // The held-back relics, when asked for, after the shelvable ones (computed before anything is readied).
    const held = argv.includes('--include-held') ? heldBackRelics() : [];
    const candidates = [...storeRelicPool(), ...held];
    return {
        seeds: count('seeds', 200),
        floors: count('floors', 60),
        jobs: count('jobs', 1),
        players,
        pool: value('relics') ? candidates.filter((id) => value('relics')!.split(',').includes(id)) : candidates,
        held,
        choice: value('choice') !== 'off',
        giftArm: (value('gift-arm') === 'normal' ? 'normal' : 'none') as SoakStoreArm,
        seedBase: count('seed-base', DEFAULT_SEED_BASE),
        phase: (value('phase') ?? 'A') as 'A' | 'B',
        values: value('values'),
        shard: shard && shard.length === 2 ? { index: shard[0]!, of: shard[1]! } : null,
        out: value('out'),
        json: value('json')
    };
};
type Options = ReturnType<typeof parseArgs>;

const tasksOf = (options: Options, phase: 'A' | 'B'): Task[] => {
    const arms = phase === 'A' ? ['base', ...options.pool] : [...BUYERS];
    return Object.keys(options.players).flatMap((player) => arms.flatMap((arm) => Array.from({ length: options.seeds }, (_unused, seedIndex) => ({ phase, player, arm, seedIndex }))));
};

const playTask = (options: Options, task: Task, values: Values): ValueRun => {
    const base = options.players[task.player]!;
    const gift = task.phase === 'A' && task.arm !== 'base' ? (task.arm as RelicId) : undefined;
    const player: SoakPlayer = task.phase === 'A' ? base : { ...base, buyer: task.arm as Buyer, relicValue: values[task.player] ?? {} };
    const storeArm: SoakStoreArm = task.phase === 'A' ? options.giftArm : 'normal';
    // Store on (`--gift-arm=normal`): only the gifted held relic is readied, and only for its own run, so every arm shops the shipped shelf.
    const readyHere = storeArm !== 'none' && gift && options.held.includes(gift) && !RELIC_POOL_READY.has(gift) ? gift : null;
    if (readyHere) (RELIC_POOL_READY as Set<RelicId>).add(readyHere);
    let report: ReturnType<typeof soakRun>;
    try {
        report = soakRun({
            seed: options.seedBase + task.seedIndex * SEED_STEP,
            player,
            // The same name in every arm: it seeds the dice, so the arms are paired seed by seed.
            playerName: task.player,
            maxFloors: options.floors,
            maxActions: options.floors * 400,
            storeArm,
            giftRelic: gift
        });
    } finally {
        if (readyHere) (RELIC_POOL_READY as Set<RelicId>).delete(readyHere);
    }
    const record = gift ? report.relicLedger[gift] : undefined;
    return {
        ...task,
        floorsCleared: report.floorsCleared,
        goldEarned: report.goldEarned,
        finalScore: report.finalScore,
        violations: report.violations.length,
        capped: report.deathFloor == null,
        bought:
            task.phase === 'B'
                ? (Object.entries(report.relicLedger) as Array<[RelicId, NonNullable<(typeof report.relicLedger)[RelicId]>]>)
                      .filter(([, entry]) => entry.boughtFloor != null)
                      .map(([id, entry]) => ({ id, boughtFloor: entry.boughtFloor!, paybackFloor: entry.paybackFloor }))
                : [],
        gambles: Object.fromEntries(
            GAMBLES.filter((id) => report.relicLedger[id]?.boughtFloor != null).map((id) => [id, { won: report.relicLedger[id]!.won, spent: report.relicLedger[id]!.spent, lost: report.relicLedger[id]!.lost }])
        ),
        giftFloor: record?.gifted ? record.boughtFloor : null,
        paybackFloor: record?.gifted ? record.paybackFloor : null,
        stops: task.phase === 'B' ? report.stops.map(({ floor, act, shelf, bought, passed }) => ({ floor, act, shelf, bought, passed })) : []
    };
};

const runPhase = async (options: Options, argv: readonly string[], phase: 'A' | 'B', values: Values): Promise<ValueRun[]> => {
    const tasks = tasksOf(options, phase);
    if (options.jobs <= 1) return tasks.map((task) => playTask(options, task, values));
    const dir = mkdtempSync(join(tmpdir(), 'soak-relic-value-'));
    const valuesFile = join(dir, 'values.json');
    writeFileSync(valuesFile, JSON.stringify(values));
    const passOn = argv.filter((arg) => !/^--(jobs|json|phase|values|shard|out)=/u.test(arg));
    try {
        const files = await Promise.all(
            Array.from({ length: options.jobs }, (_unused, index) => {
                const out = join(dir, `shard-${index}.json`);
                return new Promise<string>((resolvePromise, reject) => {
                    const child = spawn(
                        process.execPath,
                        [...process.execArgv, process.argv[1]!, ...passOn, `--phase=${phase}`, `--values=${valuesFile}`, `--shard=${index}/${options.jobs}`, `--out=${out}`],
                        { stdio: ['ignore', 'ignore', 'inherit'] }
                    );
                    child.on('exit', (code) => (code === 0 ? resolvePromise(out) : reject(new Error(`shard ${index} exited ${code}`))));
                });
            })
        );
        return files.flatMap((file) => JSON.parse(readFileSync(file, 'utf8')) as ValueRun[]);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
};

// ---- phase A: value ----

/** A relic's value in its own measure, with the mean paired gain in each measure beside it. */
type RelicValue = SoakRelicValue & { gains: Record<SoakRelicMeasure, number> };

const MEASURED: Record<SoakRelicMeasure, (run: ValueRun) => number> = {
    floors: (run) => run.floorsCleared,
    gold: (run) => run.goldEarned,
    score: (run) => run.finalScore
};

const relicValues = (options: Options, runs: readonly ValueRun[], player: string | null): RelicValue[] => {
    const of = (arm: string) => runs.filter((run) => run.phase === 'A' && run.arm === arm && (player === null || run.player === player)).sort((a, b) => a.player.localeCompare(b.player) || a.seedIndex - b.seedIndex);
    const base = of('base');
    return options.pool.map((id) => {
        const given = of(id);
        const diffsIn = (measure: SoakRelicMeasure): number[] => given.map((run, index) => MEASURED[measure](run) - MEASURED[measure](base[index]!));
        const measure = soakRelicMeasure(id);
        const diffs = diffsIn(measure);
        const [low, high] = bootstrapMean(diffs);
        return {
            id,
            measure,
            mean: mean(diffs),
            low,
            high,
            median: median(diffs),
            better: diffs.filter((d) => d > 0).length,
            same: diffs.filter((d) => d === 0).length,
            worse: diffs.filter((d) => d < 0).length,
            gains: { floors: mean(diffsIn('floors')), gold: mean(diffsIn('gold')), score: mean(diffsIn('score')) }
        };
    });
};

/** Below the smallest floors gain worth buying for, so a gold or score relic is taken only when no floors relic is. */
export const NON_FLOOR_VALUE_CEILING = 0.001;

/**
 * The value buyer's table (ST-4): a floors relic is worth its floors gain; a gold or score relic gains exactly 0 floors
 * with the store off, so by that alone the buyer never took one (Hot Streak, Blood Price and the Clean Sweep at 0 of
 * 94, 124 and 493 offers) and every such relic read LOW by construction. One whose own gain is above 0 at the low end
 * of its interval is worth a small positive value instead, below every floors relic worth buying, ordered by its gain
 * against the best of its measure.
 */
export const buyerValues = (values: readonly (SoakRelicValue & { gains: Record<SoakRelicMeasure, number> })[]): Partial<Record<RelicId, number>> => {
    const best = (measure: SoakRelicMeasure): number => Math.max(0, ...values.filter((value) => value.measure === measure).map((value) => value.mean));
    return Object.fromEntries(
        values.map((value) => {
            if ((value.measure ?? 'floors') === 'floors') return [value.id, value.gains.floors];
            const top = best(value.measure!);
            return [value.id, value.low > 0 && top > 0 ? (NON_FLOOR_VALUE_CEILING * value.mean) / top : 0];
        })
    );
};

const MEASURE_ORDER: readonly SoakRelicMeasure[] = ['floors', 'gold', 'score'];
const valueTable = (values: ReadonlyArray<RelicValue & { flag: 'dominant' | 'useless' | null }>): string =>
    table(
        ['relic', 'judged by', 'mean gain', '95% bootstrap', 'median', 'better/same/worse', 'floors', 'gold', 'score', 'flag'],
        [...values]
            .sort((a, b) => MEASURE_ORDER.indexOf(a.measure!) - MEASURE_ORDER.indexOf(b.measure!) || b.mean - a.mean)
            .map((value) => [
                value.id,
                value.measure!,
                fixed(value.mean, 2),
                `[${fixed(value.low, 2)}, ${fixed(value.high, 2)}]`,
                fixed(value.median),
                `${value.better}/${value.same}/${value.worse}`,
                fixed(value.gains.floors, 2),
                fixed(value.gains.gold, 1),
                fixed(value.gains.score, 0),
                value.flag ?? '-'
            ])
    );
const flagValues = (values: readonly RelicValue[]) => flagRelicValues(values).map((flagged, index) => ({ ...flagged, gains: values[index]!.gains }));

// ---- payback ----

const paybackRows = (options: Options, runs: readonly ValueRun[], player: string | null = null) =>
    options.pool.map((id) => {
        const holders = runs.filter((run) => run.phase === 'A' && run.arm === id && run.giftFloor != null && (player === null || run.player === player));
        const lags = holders.filter((run) => run.paybackFloor != null).map((run) => run.paybackFloor! - run.giftFloor!);
        const med = median(lags);
        return { id, kind: soakPaybackKind(id), holders: holders.length, paid: lags.length, median: med, pass: lags.length > 0 && med <= 2 };
    });

/** R9 per relic bought, under one buyer: floors from the stop it was bought at to the floor it first paid. */
const boughtPaybackRows = (options: Options, runs: readonly ValueRun[], buyer: Buyer) =>
    options.pool.map((id) => {
        const bought = runs.filter((run) => run.phase === 'B' && run.arm === buyer).flatMap((run) => run.bought.filter((entry) => entry.id === id));
        const lags = bought.filter((entry) => entry.paybackFloor != null).map((entry) => entry.paybackFloor! - entry.boughtFloor);
        return { id, bought: bought.length, paid: lags.length, median: median(lags) };
    });

// ---- phase B: choice ----

const pickRows = (options: Options, runs: readonly ValueRun[], buyer: Buyer) => {
    const stops = runs.filter((run) => run.phase === 'B' && run.arm === buyer).flatMap((run) => run.stops);
    return options.pool.map((id) => {
        const byAct = Object.fromEntries(
            ACTS.map((act) => {
                const at = stops.filter((stop) => stop.act === act && stop.shelf.includes(id));
                return [act, { offered: at.length, bought: at.filter((stop) => stop.bought.includes(id)).length }];
            })
        ) as Record<(typeof ACTS)[number], { offered: number; bought: number }>;
        const offered = stops.filter((stop) => stop.shelf.includes(id));
        const affordable = stops.filter((stop) => stop.passed.includes(id) || stop.bought.includes(id));
        const bought = offered.filter((stop) => stop.bought.includes(id));
        const over: Record<string, number> = {};
        for (const stop of bought) for (const other of stop.passed) over[other] = (over[other] ?? 0) + 1;
        const topOver = Object.entries(over).sort((a, b) => b[1] - a[1]).slice(0, 3);
        return { id, byAct, offered: offered.length, affordable: affordable.length, bought: bought.length, topOver };
    });
};

/**
 * ST-4's bar (`docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`): each relic's share of all relic purchases, per player,
 * under one buyer (store on). A purchase is a relic first bought (`ValueRun.bought`); a camp relic's later ranks are not
 * counted. The bar: no relic under half an even share (`pickShareLow`) or over 25% of picks for the careful and the
 * average player.
 */
export const pickShares = (pool: readonly RelicId[], runs: readonly Pick<ValueRun, 'phase' | 'arm' | 'player' | 'bought'>[], buyer: string, player: string) => {
    const bought = runs.filter((run) => run.phase === 'B' && run.arm === buyer && run.player === player).flatMap((run) => run.bought.map((entry) => entry.id));
    return { total: bought.length, shares: pool.map((id) => ({ id, picks: bought.filter((other) => other === id).length, share: bought.length > 0 ? bought.filter((other) => other === id).length / bought.length : 0 })) };
};

/**
 * The LOW flag: under half an even share, 1/(2N) of picks, N the relics the rules can shelve (`storeRelicPool`, not the
 * `--relics=` subset). With ~33 relics an even share is about 3%, so a fixed 3% floor would flag half the pool by
 * construction; the bar grows tighter as the pool shrinks and looser as it grows.
 */
export const pickShareLow = (shelvable: number): number => (shelvable > 0 ? 1 / (2 * shelvable) : 0);
export const PICK_SHARE_HIGH = 0.25;

/**
 * ST-4's pick-share exemption: a shipped relic whose LOW under the soak's category buyer is judged under the value buyer
 * (`yarn soak --ablate-store --buyer=value`, `ABLATION_BUYER_VALUES`) instead, because it passes the bars that measure
 * worth: R7 (gifted gain), R9 (payback) and the store's gain with it on the shelf. Each entry names its evidence. The
 * share is still printed; under the category buyer its bar reads `LOW, exempt` rather than `LOW`. Under the value buyer
 * its LOW stays LOW, and its HIGH is never exempt.
 *
 * Why the bar can fail a good relic (the 2026-12-10 buyer diagnostic, `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`,
 * "Pick share and the buyer"): a share is where the buyer ranks a relic times how often the shelf offers it affordably.
 * The category buyer ranks by what a relic acts on (lives, then knowledge, ...), so a knowledge relic worth more than
 * any lives relic still comes last among the lives relics it competes with.
 *
 * A relic joins only with the owner's word and all three of: R7 and R9 pass, the store's gain with it stays inside (or
 * above) the shelf's interval without it under both buyers, and its share under the value buyer is within the bars for
 * both informed players. `run-soak-relics.test.ts` pins the list.
 */
export const PICK_SHARE_JUDGED_BY_VALUE: Readonly<Partial<Record<RelicId, string>>> = {
    pendulum:
        'R7 +5.28 [4.68, 5.87] floors gifted (pooled, rules 121), R9 payback 1 floor; the 2026-12-10 buyer diagnostic: 1.04% / 0.88% of first purchases under the category buyer (bar 1.79%), 6.24% / 6.93% under the value buyer, the store gain holding or rising with it; re-measured at rules 123 (the redesign doc, "Rules 123").'
};

/**
 * A relic's ST-4 bar for its share of `total` first purchases: `-` with none, LOW, HIGH or ok. Under the category buyer
 * (`categoryBuyer`: the shipped planned buyer) a relic in `PICK_SHARE_JUDGED_BY_VALUE` reads `LOW, exempt` instead of LOW;
 * under any other buyer, the value buyer it is judged by included, its LOW stays LOW.
 */
export const pickShareBar = (id: RelicId, share: number, total: number, low: number, categoryBuyer: boolean): string => {
    if (total === 0) return '-';
    if (share > PICK_SHARE_HIGH) return 'HIGH';
    if (share >= low) return 'ok';
    return categoryBuyer && PICK_SHARE_JUDGED_BY_VALUE[id] ? 'LOW, exempt' : 'LOW';
};

const pickShareLines = (options: Options, runs: readonly ValueRun[], players: readonly string[]): string[] => {
    const shelvable = storeRelicPool().length;
    const shareLow = pickShareLow(shelvable);
    const lines = [
        `\n## ST-4: each relic's share of all relic purchases, per player (store on; first purchases, ranks not counted; bar: LOW under half an even share, 1/(2N) with N = ${shelvable} relics the rules can shelve = ${fixed(shareLow * 100, 2)}%; HIGH over ${PICK_SHARE_HIGH * 100}%)`
    ];
    for (const buyer of BUYERS) {
        const byPlayer = players.map((player) => pickShares(options.pool, runs, buyer, player));
        lines.push(
            `\n${buyer} buyer (${players.map((player, index) => `${player} ${byPlayer[index]!.total} picks`).join(', ')}):`,
            table(
                ['relic', ...players.flatMap((player) => [`${player} share`, 'bar'])],
                options.pool.map((id, row) => [
                    id,
                    ...byPlayer.flatMap((shares) => {
                        const share = shares.shares[row]!.share;
                        return [pct(shares.shares[row]!.picks, shares.total), pickShareBar(id, share, shares.total, shareLow, buyer === 'planned')];
                    })
                ])
            )
        );
    }
    return lines;
};

const pickTable = (rows: ReturnType<typeof pickRows>): string =>
    table(
        ['relic', ...ACTS.map((act) => act.replace('living_dungeon', 'living')), 'all (n)', 'if affordable', 'taken over (top 3)'],
        rows.map((row) => [
            row.id,
            ...ACTS.map((act) => pct(row.byAct[act].bought, row.byAct[act].offered)),
            `${pct(row.bought, row.offered)} (${row.offered})`,
            pct(row.bought, row.affordable),
            row.topOver.map(([other, n]) => `${other} ${n}`).join(', ') || '-'
        ])
    );

export const runRelicValue = async (argv: readonly string[]): Promise<void> => {
    const options = parseArgs(argv);
    if (options.shard) {
        const values = options.values ? (JSON.parse(readFileSync(options.values, 'utf8')) as Values) : {};
        const mine = tasksOf(options, options.phase).filter((_task, index) => index % options.shard!.of === options.shard!.index);
        const played = await withRelicsReady(options.phase === 'A' && options.giftArm === 'none' ? options.held : [], () => mine.map((task) => playTask(options, task, values)));
        writeFileSync(options.out!, JSON.stringify(played));
        return;
    }
    const started = Date.now();
    const phaseA = await withRelicsReady(options.giftArm === 'none' ? options.held : [], () => runPhase(options, argv, 'A', {}));
    const players = Object.keys(options.players);
    const flagged = Object.fromEntries(players.map((player) => [player, flagValues(relicValues(options, phaseA, player))]));
    const pooled = flagValues(relicValues(options, phaseA, null));
    // The value buyer ranks by floors: a gold or score relic's own gain is counted in other units (`buyerValues`).
    const values: Values = Object.fromEntries(players.map((player) => [player, buyerValues(flagged[player]!)]));
    const phaseB = options.choice ? await runPhase(options, argv, 'B', values) : [];
    const runs = [...phaseA, ...phaseB];
    const payback = paybackRows(options, runs);
    const picks = Object.fromEntries(BUYERS.map((buyer) => [buyer, pickRows(options, runs, buyer)]));

    const lines = [
        `# Relic value: ${options.seeds} seeds x ${players.length} players, pool of ${options.pool.length} relics${options.held.length > 0 ? ` (with ${options.pool.filter((id) => options.held.includes(id)).length} held back, readied for phase A only)` : ''}, cap ${options.floors} floors (${((Date.now() - started) / 1000).toFixed(0)} s)`,
        '\n## R7: paired gain of a relic given free at the first stop (store otherwise off), judged in floors, or in gold or score for a relic that acts on those'
    ];
    for (const player of players) {
        const baseRuns = phaseA.filter((run) => run.player === player && run.arm === 'base');
        const capped = phaseA.filter((run) => run.player === player && run.capped).length;
        lines.push(
            `\n${player}: store off ${fixed(mean(baseRuns.map((run) => run.floorsCleared)), 2)} floors mean; ${pct(baseRuns.filter((run) => run.floorsCleared >= 3).length, baseRuns.length)} reach the first stop; ` +
                `censored (the cap or a stall, not a death) ${capped} of ${baseRuns.length * (options.pool.length + 1)} runs (${pct(baseRuns.filter((run) => run.capped).length, baseRuns.length)} of store-off runs)`,
            valueTable(flagged[player]!)
        );
    }
    lines.push(`\nBoth players pooled (${options.seeds * players.length} pairs):`, valueTable(pooled));
    lines.push(
        '\n## R9: floors from the first stop to the relic first paying (gifted runs; rule: median <= 2). `study` and `score` are its first effect,' +
            ' `gold` the first gold it pays (Interest Coin only pays at a stop, three floors on), `slot` the first miss a bank without it could not have paid.'
    );
    lines.push(
        table(
            ['relic', 'payback by', 'holders', 'ever paid', 'median floors', 'R9'],
            payback.map((row) => [row.id, row.kind, String(row.holders), pct(row.paid, row.holders), row.paid > 0 ? fixed(row.median) : 'never', row.pass ? 'pass' : 'FAIL'])
        )
    );
    // R9 for each player apart (rules 112): a pooled median can pass while the careful player, who rarely misses early, waits longer.
    const paybackByPlayer = Object.fromEntries(players.map((player) => [player, paybackRows(options, runs, player)]));
    lines.push('\nR9 per player (gifted runs): ever paid, median floors, pass.');
    lines.push(
        table(
            ['relic', ...players.flatMap((player) => [`${player} paid`, 'median', 'R9'])],
            options.pool.map((id, index) => [
                id,
                ...players.flatMap((player) => {
                    const row = paybackByPlayer[player]![index]!;
                    return [pct(row.paid, row.holders), row.paid > 0 ? fixed(row.median) : 'never', row.pass ? 'pass' : 'FAIL'];
                })
            ])
        )
    );
    lines.push(...gambleLines(options, runs, players));
    if (options.choice) lines.push(...choiceLines(options, runs, phaseA, phaseB, picks), ...pickShareLines(options, runs, players));
    process.stdout.write(`${lines.join('\n')}\n`);

    if (options.json) {
        writeFileSync(
            options.json,
            JSON.stringify({ options: { seeds: options.seeds, floors: options.floors, players, pool: options.pool }, values: { byPlayer: flagged, pooled }, payback, paybackByPlayer, picks, pickShares: Object.fromEntries(BUYERS.map((buyer) => [buyer, Object.fromEntries(players.map((player) => [player, pickShares(options.pool, runs, buyer, player)]))])), runs })
        );
    }
    const violations = runs.reduce((sum, run) => sum + run.violations, 0);
    if (violations > 0) {
        process.stderr.write(`Relic value: ${violations} invariant violations (replay with yarn soak)\n`);
        process.exitCode = 1;
    }
};

/**
 * R10: each gamble's lives won and lost, per player in the gifted runs and per buyer with the store on, and how often
 * a buyer took it when a stop offered it (its acceptance) and when it could also afford it.
 */
const gambleLines = (options: Options, runs: readonly ValueRun[], players: readonly string[]): string[] => {
    const gambles = GAMBLES.filter((id) => options.pool.includes(id));
    if (gambles.length === 0) return [];
    const ratio = (won: number, lost: number): string => (lost > 0 ? `${fixed(won / lost, 2)}:1` : won > 0 ? 'no loss' : '-');
    const lines = ['\n## R10: gambles - won per unit lost (rule: at least 3:1), and acceptance when offered on a streak'];
    for (const id of gambles) {
        // What the gamble stakes: lives for the Gambler's Purse, gold for a gamble that acts on gold (Hot Streak, rules 114).
        const unit = relicDesign(id)?.actsOn === 'gold' ? 'gold' : 'lives';
        const rows: string[][] = [];
        for (const player of players) {
            const held = runs.filter((run) => run.phase === 'A' && run.arm === id && run.player === player && run.gambles[id]);
            const won = held.reduce((sum, run) => sum + run.gambles[id]!.won, 0);
            const lost = held.reduce((sum, run) => sum + run.gambles[id]!.lost, 0);
            const spent = held.reduce((sum, run) => sum + run.gambles[id]!.spent, 0);
            rows.push([`gift, ${player}`, String(held.length), String(won), String(spent), String(lost), ratio(won, lost), (unit === 'gold' ? '-' : ratio(spent, lost)), '-', '-']);
        }
        for (const buyer of BUYERS) {
            for (const player of players) {
                const at = runs.filter((run) => run.phase === 'B' && run.arm === buyer && run.player === player);
                if (at.length === 0) continue;
                const held = at.filter((run) => run.gambles[id]);
                const won = held.reduce((sum, run) => sum + run.gambles[id]!.won, 0);
                const lost = held.reduce((sum, run) => sum + run.gambles[id]!.lost, 0);
            const spent = held.reduce((sum, run) => sum + run.gambles[id]!.spent, 0);
                const stops = at.flatMap((run) => run.stops);
                const offered = stops.filter((stop) => stop.shelf.includes(id));
                const affordable = stops.filter((stop) => stop.passed.includes(id) || stop.bought.includes(id));
                const bought = offered.filter((stop) => stop.bought.includes(id));
                rows.push([`${buyer}, ${player}`, String(held.length), String(won), String(spent), String(lost), ratio(won, lost), (unit === 'gold' ? '-' : ratio(spent, lost)), `${pct(bought.length, offered.length)} (${offered.length})`, pct(bought.length, affordable.length)]);
            }
        }
        lines.push(`\n${id} (${unit}):`, table(['who', 'holders', `${unit} won`, 'of them spent', `${unit} lost`, 'won:lost', 'spent:lost', 'taken when offered (n)', 'if affordable'], rows));
    }
    return lines;
};

/** Phase B's lines: R9 per relic bought, the R14 pick tables and the depth under each buyer. */
const choiceLines = (options: Options, runs: readonly ValueRun[], phaseA: readonly ValueRun[], phaseB: readonly ValueRun[], picks: Record<string, ReturnType<typeof pickRows>>): string[] => {
    const lines: string[] = [];
    lines.push('\nR9 per relic bought (store on): runs that bought it, share it ever paid, median floors from purchase to paying.');
    const boughtPayback = Object.fromEntries(BUYERS.map((buyer) => [buyer, boughtPaybackRows(options, runs, buyer)]));
    lines.push(
        table(
            ['relic', ...BUYERS.flatMap((buyer) => [`${buyer} n`, 'paid', 'median'])],
            options.pool.map((id, index) => [
                id,
                ...BUYERS.flatMap((buyer) => {
                    const row = boughtPayback[buyer]![index]!;
                    return [String(row.bought), pct(row.paid, row.bought), row.paid > 0 ? fixed(row.median) : '-'];
                })
            ])
        )
    );
    lines.push('\n## R14: pick rate when on the shelf, by act, both players (store on)');
    for (const buyer of BUYERS) lines.push(`\n${buyer} buyer:`, pickTable(picks[buyer]!));
    const depth = BUYERS.map((buyer) => {
        const at = phaseB.filter((run) => run.arm === buyer).map((run) => run.floorsCleared);
        return `${buyer} ${fixed(mean(at), 2)}`;
    });
    const base = phaseA.filter((run) => run.arm === 'base').map((run) => run.floorsCleared);
    lines.push(`\nMean floors cleared: store off ${fixed(mean(base), 2)}; ${depth.join('; ')}.`);
    return lines;
};

if (/soak-relic-value\.ts$/u.test(process.argv[1] ?? '')) void runRelicValue(process.argv.slice(2));
