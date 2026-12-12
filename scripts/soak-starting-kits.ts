/**
 * Starting kits' power check (`src/shared/starting-kit-rules.ts`, `docs/product/STARTING_KITS_2026-12-11.md`). Run:
 *
 *   yarn soak --starting-kits [--seeds=400] [--bases=31337,1000003] [--floors=60] [--kits=seer,sapper] [--jobs=6] [--json=out.json]
 *
 * Plays the same seeds from the plain start and from each kit, per informed player (`INFORMED_SOAK_PLAYERS`, who remember
 * what they see and shop by a fixed plan), with the normal store, and prints the **paired per-seed difference** in floors
 * cleared (kit minus No kit) with a 95% bootstrap interval, per base and pooled. The owner's bar (2026-12-11): a kit ships
 * only if its pooled interval contains 0 or its mean difference is within +-0.5 floors, for both players; a kit that
 * misses it is retuned once, then dropped.
 *
 * The kit is drawn on nothing of the player's: its dice are seeded by the player's name alone, so a kit run and its plain
 * twin are paired seed by seed. `--kits` defaults to every shipped kit (`STARTING_KITS`); a kit taken off the sheet keeps its
 * code in `STARTING_KIT_ORDER` but can no longer be measured, because the rules refuse it.
 *
 * `--jobs=N` splits the runs over N child processes (`--shard=k/N`), each writing its share to a JSON file.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { INFORMED_SOAK_PLAYERS, soakRun } from '../src/shared/run-soak';
import { STARTING_KITS, type StartingKitId } from '../src/shared/starting-kit-rules';
import { bootstrapMean, fixed, mean, table } from './soak-store-ablation';

const SEED_STEP = 7_919;
/** The bar: a kit's pooled paired difference may sit this far from 0 in floors when its interval excludes 0. */
export const KIT_FLOORS_BAR = 0.5;

interface KitRun { player: string; kit: StartingKitId | 'none'; base: number; seedIndex: number; floorsCleared: number; violations: number; kitHeld: boolean }

const parseArgs = (argv: readonly string[]) => {
    const value = (name: string): string | undefined => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
    const count = (name: string, fallback: number): number => {
        const parsed = Number.parseInt(value(name) ?? '', 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };
    const shipped = STARTING_KITS.map((kit) => kit.id);
    const kits = (value('kits')?.split(',') ?? shipped) as StartingKitId[];
    for (const kit of kits) if (!shipped.includes(kit)) throw new Error(`--kits=${kit}: the shipped kits are ${shipped.join(', ')}`);
    const players = Object.fromEntries(Object.entries(INFORMED_SOAK_PLAYERS).filter(([name]) => !value('players') || value('players')!.split(',').includes(name)));
    const shard = value('shard')?.split('/').map((part) => Number.parseInt(part, 10));
    return {
        seeds: count('seeds', 400),
        bases: (value('bases') ?? '31337,1000003').split(',').map((base) => Number.parseInt(base, 10)),
        floors: count('floors', 60),
        jobs: count('jobs', 1),
        kits,
        players,
        shard: shard && shard.length === 2 ? { index: shard[0]!, of: shard[1]! } : null,
        out: value('out'),
        json: value('json')
    };
};

type Options = ReturnType<typeof parseArgs>;

const tasksOf = (options: Options) =>
    Object.keys(options.players).flatMap((player) => (['none', ...options.kits] as const).flatMap((kit) =>
        options.bases.flatMap((base) => Array.from({ length: options.seeds }, (_unused, seedIndex) => ({ player, kit, base, seedIndex })))));

const playTask = (options: Options, task: { player: string; kit: StartingKitId | 'none'; base: number; seedIndex: number }): KitRun => {
    const report = soakRun({
        seed: task.base + task.seedIndex * SEED_STEP,
        player: options.players[task.player]!,
        // The same name for every kit: it seeds the dice, so the kit runs are paired with the plain one seed by seed.
        playerName: task.player,
        maxFloors: options.floors,
        maxActions: options.floors * 400,
        startingKit: task.kit === 'none' ? null : task.kit
    });
    return { ...task, floorsCleared: report.floorsCleared, violations: report.violations.length, kitHeld: task.kit === 'none' ? !report.startingKit : report.startingKit === task.kit };
};

const runShards = async (options: Options, argv: readonly string[]): Promise<KitRun[]> => {
    const dir = mkdtempSync(join(tmpdir(), 'soak-kits-'));
    const passOn = argv.filter((arg) => !arg.startsWith('--jobs=') && !arg.startsWith('--json='));
    try {
        const files = await Promise.all(Array.from({ length: options.jobs }, (_unused, index) => {
            const out = join(dir, `shard-${index}.json`);
            return new Promise<string>((resolvePromise, reject) => {
                const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!, ...passOn, `--shard=${index}/${options.jobs}`, `--out=${out}`], { stdio: ['ignore', 'ignore', 'inherit'] });
                child.on('exit', (code) => (code === 0 ? resolvePromise(out) : reject(new Error(`shard ${index} exited ${code}`))));
            });
        }));
        return files.flatMap((file) => JSON.parse(readFileSync(file, 'utf8')) as KitRun[]);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
};

/** A kit's verdict on one player's paired differences: passes when the interval holds 0 or the mean is within the bar. */
export const kitVerdict = (diffs: readonly number[]): { mean: number; low: number; high: number; pass: boolean } => {
    const m = mean(diffs);
    const [low, high] = bootstrapMean(diffs);
    return { mean: m, low, high, pass: (low <= 0 && high >= 0) || Math.abs(m) <= KIT_FLOORS_BAR };
};

const report = (options: Options, runs: readonly KitRun[]): string[] => {
    const out: string[] = [];
    const key = (run: Pick<KitRun, 'player' | 'kit' | 'base' | 'seedIndex'>): string => `${run.player}|${run.kit}|${run.base}|${run.seedIndex}`;
    const byKey = new Map(runs.map((run) => [key(run), run]));
    for (const player of Object.keys(options.players)) {
        const rows: string[][] = [];
        const plain = (base: number) => Array.from({ length: options.seeds }, (_unused, seedIndex) => byKey.get(key({ player, kit: 'none', base, seedIndex }))!.floorsCleared);
        rows.push(['No kit', ...options.bases.map((base) => fixed(mean(plain(base)), 2)), fixed(mean(options.bases.flatMap(plain)), 2), '', '', '']);
        for (const kit of options.kits) {
            const diffsAt = (base: number) => Array.from({ length: options.seeds }, (_unused, seedIndex) =>
                byKey.get(key({ player, kit, base, seedIndex }))!.floorsCleared - byKey.get(key({ player, kit: 'none', base, seedIndex }))!.floorsCleared);
            const perBase = options.bases.map((base) => kitVerdict(diffsAt(base)));
            const pooled = kitVerdict(options.bases.flatMap(diffsAt));
            rows.push([kit, ...perBase.map((v) => `${v.mean >= 0 ? '+' : ''}${fixed(v.mean, 2)} [${fixed(v.low, 2)}, ${fixed(v.high, 2)}]`),
                `${pooled.mean >= 0 ? '+' : ''}${fixed(pooled.mean, 2)} [${fixed(pooled.low, 2)}, ${fixed(pooled.high, 2)}]`, pooled.pass ? 'pass' : 'FAIL',
                String(runs.filter((run) => run.player === player && run.kit === kit && !run.kitHeld).length),
                String(runs.filter((run) => run.player === player && run.kit === kit).reduce((sum, run) => sum + run.violations, 0))]);
        }
        out.push(`\n## ${player}: floors cleared, kit minus No kit, paired (${options.seeds} seeds a base, cap ${options.floors})`);
        out.push(table(['kit', ...options.bases.map((base) => `base ${base}`), 'pooled [95%]', 'bar', 'kit not held', 'violations'], rows));
    }
    return out;
};

export const runStartingKits = async (argv: readonly string[]): Promise<void> => {
    const options = parseArgs(argv);
    const tasks = tasksOf(options);
    if (options.shard) {
        const mine = tasks.filter((_task, index) => index % options.shard!.of === options.shard!.index);
        writeFileSync(options.out!, JSON.stringify(mine.map((task) => playTask(options, task))));
        return;
    }
    const started = Date.now();
    const runs = options.jobs > 1 ? await runShards(options, argv) : tasks.map((task) => playTask(options, task));
    if (options.json) writeFileSync(options.json, JSON.stringify(runs));
    process.stdout.write(`# Starting kits: ${options.seeds} seeds x bases ${options.bases.join('/')} x ${Object.keys(options.players).length} players x kits none/${options.kits.join('/')}, cap ${options.floors} floors (${((Date.now() - started) / 1000).toFixed(0)} s); bar: interval holds 0 or |mean| <= ${KIT_FLOORS_BAR}\n${report(options, runs).join('\n')}\n`);
    const violations = runs.reduce((sum, run) => sum + run.violations, 0);
    if (violations > 0) {
        process.stderr.write(`Starting kits: ${violations} invariant violations (replay with yarn soak)\n`);
        process.exitCode = 1;
    }
};

if (/soak-starting-kits\.ts$/u.test(process.argv[1] ?? '')) void runStartingKits(process.argv.slice(2));
