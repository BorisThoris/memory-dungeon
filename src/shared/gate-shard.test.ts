import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    assembleShardItems,
    formatShardPartial,
    parseShardPartials,
    readShardMode,
    SHARD_PARTIAL_PREFIX,
    shardIndexes,
    type ShardItem
} from '../../scripts/gate-shard';
import {
    buildEndlessSimulationCsv,
    endlessSimulationDealOrder,
    endlessSimulationItemCount,
    measureEndlessSimulationItem
} from '../../scripts/sim-endless';
import { foldCurveSeeds, playCurveSeed, simulateDifficultyCurve } from '../../scripts/sim-difficulty-curve';
import { simulateSurvival, simulateSurvivalRun, summarizeSurvivalRuns } from '../../scripts/sim-survival';
import { foldRunOccupancyTallies, playRunOccupancySeed, simulateRunOccupancy } from './system-occupancy-simulation';

type GateShardsModule = {
    SHARD_PARTIAL_PREFIX: string;
    parseShardedCommand: (command: string) => { count: number; command: string } | null;
};

type GateCacheModule = {
    stepInputs: (root: string, command: string, tree: () => string) => { tier: string; inputsHash: string; why?: string };
};

const loadGateShards = async (): Promise<GateShardsModule> => {
    // @ts-expect-error scripts are runtime ESM modules without generated TypeScript declarations.
    return (await import('../../scripts/gate-shards.mjs')) as GateShardsModule;
};

const loadGateCache = async (): Promise<GateCacheModule> => {
    // @ts-expect-error scripts are runtime ESM modules without generated TypeScript declarations.
    return (await import('../../scripts/gate-cache.mjs')) as GateCacheModule;
};

/** What the driver does to a sharded run: every shard's items through its partial line, then the merge. */
const throughShards = <T>(total: number, count: number, measure: (index: number) => T, dealOrder?: readonly number[]): T[] => {
    const text = Array.from({ length: count }, (_unused, shard) =>
        formatShardPartial(
            shardIndexes(total, { kind: 'shard', index: shard + 1, count }, dealOrder).map((index) => ({ index, value: measure(index) }))
        )
    ).join('a stray log line\n');
    return assembleShardItems(total, parseShardPartials<T>(text));
};

describe('the gate shards', () => {
    it('reads the mode off the command line', () => {
        expect(readShardMode(['--check'])).toEqual({ kind: 'whole' });
        expect(readShardMode(['--check', '--shard=2/4'])).toEqual({ kind: 'shard', index: 2, count: 4 });
        expect(readShardMode(['--merge', '--check'])).toEqual({ kind: 'merge' });
        for (const bad of ['--shard=0/4', '--shard=5/4', '--shard=1/0', '--shard=x']) {
            expect(() => readShardMode([bad]), bad).toThrow();
        }
    });

    it('splits the items into disjoint shards whose union is every item', () => {
        for (const [total, count] of [
            [16, 4],
            [200, 6],
            [5, 8],
            [1, 1]
        ] as const) {
            const all = Array.from({ length: count }, (_unused, shard) => shardIndexes(total, { kind: 'shard', index: shard + 1, count })).flat();
            expect(all.sort((a, b) => a - b)).toEqual(Array.from({ length: total }, (_unused, index) => index));
        }
        expect(shardIndexes(3, { kind: 'whole' })).toEqual([0, 1, 2]);
        // A deal order spreads the listed-first items over the shards, and still covers each item once.
        const order = [9, 8, 0, 1, 2, 3, 4, 5, 6, 7];
        const dealt = [1, 2, 3].map((index) => shardIndexes(10, { kind: 'shard', index, count: 3 }, order));
        expect(dealt).toEqual([
            [1, 4, 7, 9],
            [2, 5, 8],
            [0, 3, 6]
        ]);
        expect(() => shardIndexes(3, { kind: 'shard', index: 1, count: 2 }, [0, 0, 1])).toThrow(/once/u);
    });

    it('refuses a merge with an item missing, doubled or out of range', () => {
        const items: ShardItem<string>[] = [
            { index: 1, value: 'b' },
            { index: 0, value: 'a' }
        ];
        expect(assembleShardItems(2, items)).toEqual(['a', 'b']);
        expect(() => assembleShardItems(3, items)).toThrow(/missing/u);
        expect(() => assembleShardItems(2, [...items, { index: 0, value: 'again' }])).toThrow(/two shards/u);
        expect(() => assembleShardItems(2, [...items, { index: 2, value: 'past' }])).toThrow(/outside/u);
    });

    it('has the driver and the scripts agree on the partial line and the command form', async () => {
        const shards = await loadGateShards();
        expect(shards.SHARD_PARTIAL_PREFIX).toBe(SHARD_PARTIAL_PREFIX);
        expect(shards.parseShardedCommand('node scripts/gate-shards.mjs 4 tsx scripts/sim-run-occupancy.ts --check')).toEqual({
            count: 4,
            command: 'tsx scripts/sim-run-occupancy.ts --check'
        });
        expect(shards.parseShardedCommand('tsx scripts/sim-run-occupancy.ts --check')).toBeNull();
    });

    it('queues a sharded step in the gate runner as one-core shard tasks, then a merge fed their partials', async () => {
        // @ts-expect-error scripts are runtime ESM modules without generated TypeScript declarations.
        const { mergeTaskFor, shardTasksFor } = (await import('../../scripts/gate-shard-tasks.mjs')) as {
            shardTasksFor: (step: { command: string; expectedMs: number }) => Array<{ command: string; weight: number; log?: string }> | null;
            mergeTaskFor: (step: { command: string }, shards: Array<{ log?: string }>) => { command: string; input: string };
        };
        const step = { command: 'node scripts/gate-shards.mjs 2 tsx scripts/sim-run-occupancy.ts --check', expectedMs: 1 };
        expect(shardTasksFor({ command: 'tsx scripts/sim-run-occupancy.ts --check', expectedMs: 1 })).toBeNull();
        const shards = shardTasksFor(step)!;
        expect(shards.map((shard) => [shard.command, shard.weight])).toEqual([
            ['tsx scripts/sim-run-occupancy.ts --check --shard=1/2', 1],
            ['tsx scripts/sim-run-occupancy.ts --check --shard=2/2', 1]
        ]);
        const dir = mkdtempSync(path.join(tmpdir(), 'gate-shard-'));
        try {
            shards.forEach((shard, index) => {
                shard.log = path.join(dir, `${index}.log`);
                writeFileSync(shard.log, `$ ${shard.command}\n\nnoise\n${formatShardPartial([{ index, value: index * 10 }])}`);
            });
            const merge = mergeTaskFor(step, shards);
            expect(merge.command).toBe('tsx scripts/sim-run-occupancy.ts --check --merge');
            expect(assembleShardItems(2, parseShardPartials<number>(merge.input))).toEqual([0, 10]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('keys a sharded step by the import closure of the command it shards, which stays pure', async () => {
        const { stepInputs } = await loadGateCache();
        const { parseShardedCommand } = await loadGateShards();
        const root = process.cwd();
        const tree = () => 'whole-tree';
        const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
        const scripts = Object.values(packageJson.scripts)
            .flatMap((body) => body.split('&&').map((part) => part.trim()))
            .filter((part) => parseShardedCommand(part) !== null);
        expect(scripts.length).toBeGreaterThan(0);
        for (const command of scripts) {
            const inner = parseShardedCommand(command)!.command;
            const outer = stepInputs(root, command, tree);
            expect(outer, command).toEqual(stepInputs(root, inner, tree));
            expect(outer.tier, `${command}: ${outer.why ?? ''}`).toBe('closure');
        }
    });
});

describe('a sharded simulation reports exactly what the whole one does', () => {
    it('sim-endless: the CSV from shards (floors and a deep floor) matches the whole run', () => {
        const input = { floors: 8, runSeed: 42_001, deepFloors: [30] };
        const total = endlessSimulationItemCount(input);
        expect(total).toBe(9);
        const merged = throughShards(total, 3, (index) => measureEndlessSimulationItem(input, index), endlessSimulationDealOrder(input));
        expect(buildEndlessSimulationCsv(input, merged)).toBe(buildEndlessSimulationCsv(input));
    });

    it('the difficulty curve, the survival table and the run census fold their shards back to the whole', () => {
        const seeds = [11, 202, 3003];
        const curveOptions = { floors: 4 };
        expect(foldCurveSeeds(throughShards(seeds.length, 2, (index) => playCurveSeed(seeds[index]!, curveOptions)))).toEqual(
            simulateDifficultyCurve({ seeds, ...curveOptions })
        );

        const rates = [0.1, 0.15];
        const runs = throughShards(rates.length * seeds.length, 2, (index) =>
            simulateSurvivalRun(seeds[index % seeds.length]!, rates[Math.floor(index / seeds.length)]!, 3)
        );
        expect(rates.map((rate, r) => summarizeSurvivalRuns(rate, runs.slice(r * seeds.length, (r + 1) * seeds.length)))).toEqual(
            simulateSurvival({ rates, seeds, floorCap: 3 })
        );

        const occupancy = { floors: 2 };
        expect(foldRunOccupancyTallies(throughShards(seeds.length, 2, (index) => playRunOccupancySeed(seeds[index]!, index, occupancy)))).toEqual(
            simulateRunOccupancy({ seeds, ...occupancy })
        );
    });
});
