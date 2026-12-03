import { fileURLToPath } from 'node:url';

import {
    analyzeEndlessSimulationHealth,
    type EndlessSimulationHealthReport
} from './sim-endless';
import { GAME_RULES_VERSION } from '../src/shared/contracts';
import { readFlooredNumericCliArg, resolveSeedSweep } from './seed-sweep-options';
import { measureSharded, readShardMode } from './gate-shard';

const formatFailure = (seed: number, report: EndlessSimulationHealthReport): string =>
    [
        `seed=${seed}`,
        ...report.issues.map((issue) => `  - ${issue}`)
    ].join('\n');

export const SOFTLOCK_GATE_FLOORS = 150;

// Sixteen seeds to floor 150 (2026-10-08): breadth across seeds, each with every mechanic played
// twice (`MIN_PLAYS_PER_MECHANIC`). A thousand floors per seed reached boards of 4096 pairs and
// never finished; the late sizes are the endless gate's cherry-picked deep floors.
export const SOFTLOCK_GATE_SEEDS: readonly number[] = [
    42_001,
    42_002,
    42_077,
    77_707,
    130_011,
    172_707,
    182_009,
    192_012,
    210_008,
    240_017,
    310_021,
    420_113,
    530_017,
    610_019,
    720_031,
    880_037
];

interface SoftlockSeedResult {
    line: string;
    failure: string | null;
}

interface SoftlockGatePlan {
    floors: number;
    rulesVersion: number;
    seeds: number[];
}

const planSoftlockSeedGate = (argv: readonly string[]): SoftlockGatePlan => ({
    floors: Math.max(1, readFlooredNumericCliArg(argv, 'floors', SOFTLOCK_GATE_FLOORS)),
    rulesVersion: Math.max(1, readFlooredNumericCliArg(argv, 'rulesVersion', GAME_RULES_VERSION)),
    seeds: resolveSeedSweep(argv, SOFTLOCK_GATE_SEEDS)
});

const measureSoftlockSeed = ({ floors, rulesVersion }: SoftlockGatePlan, seed: number): SoftlockSeedResult => {
    const report = analyzeEndlessSimulationHealth({ floors, runSeed: seed, rulesVersion });
    const metric = report.metrics;
    return {
        line:
            [
                `seed=${seed}`,
                `playable=${metric.playableCheckedFloors - metric.playableIssueFloors}/${metric.playableCheckedFloors}`,
                `playableIssues=${metric.playableIssueReasons.join('+') || 'none'}`,
                `fairnessIssues=${metric.fairnessIssueFloors}`,
                `traitDead=${metric.deadTraitFloors}`,
                report.ok ? 'ok' : 'failed'
            ].join(',') + '\n',
        failure: report.ok ? null : formatFailure(seed, report)
    };
};

/** Prints the gate's report, seed by seed in the plan's order, and returns its exit code. */
const reportSoftlockSeedGate = (plan: SoftlockGatePlan, resultFor: (index: number) => SoftlockSeedResult): number => {
    const failures: string[] = [];

    process.stdout.write(`# Softlock seed gate\n\n`);
    process.stdout.write(`- Floors per seed: ${plan.floors}\n`);
    process.stdout.write(`- Rules version: ${plan.rulesVersion}\n`);
    process.stdout.write(`- Seeds: ${plan.seeds.join(', ')}\n\n`);

    for (const index of plan.seeds.keys()) {
        const result = resultFor(index);
        process.stdout.write(result.line);
        if (result.failure !== null) {
            failures.push(result.failure);
        }
    }

    if (failures.length > 0) {
        process.stderr.write(`\nSoftlock seed gate failed:\n${failures.join('\n')}\n`);
        return 1;
    }

    process.stdout.write('\nSoftlock seed gate passed\n');
    return 0;
};

/** The whole gate in one process. `--shard`/`--merge` go through `runSoftlockSeedGateSharded`. */
export const runSoftlockSeedGate = (argv: readonly string[]): number => {
    const plan = planSoftlockSeedGate(argv);
    return reportSoftlockSeedGate(plan, (index) => measureSoftlockSeed(plan, plan.seeds[index]!));
};

/**
 * One shard of the seeds (`--shard=i/n`, prints its partial), or the merge of every shard's seeds
 * (`--merge`, reports and judges them as the whole gate does): `gate-shard.ts`, `gate-shards.mjs`.
 */
export const runSoftlockSeedGateSharded = async (argv: readonly string[]): Promise<number> => {
    const plan = planSoftlockSeedGate(argv);
    const results = await measureSharded(readShardMode(argv), plan.seeds.length, (index) =>
        measureSoftlockSeed(plan, plan.seeds[index]!)
    );
    return results === null ? 0 : reportSoftlockSeedGate(plan, (index) => results[index]!);
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const argv = process.argv.slice(2);
    if (readShardMode(argv).kind === 'whole') {
        process.exitCode = runSoftlockSeedGate(argv);
    } else {
        void runSoftlockSeedGateSharded(argv).then((code) => {
            process.exitCode = code;
        });
    }
}
