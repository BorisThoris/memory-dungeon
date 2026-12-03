#!/usr/bin/env node
/**
 * Runs a gate's steps at once instead of one after another, and skips the ones already green on the
 * same inputs.
 *
 *   node scripts/gate-run.mjs gate:systems:serial            (what `yarn gate:systems` runs)
 *   node scripts/gate-run.mjs gate:systems:serial typecheck test   (several roots, merged)
 *   flags: --no-cache (or GATE_CACHE=0) runs everything; --list prints the plan and runs nothing;
 *          --jobs=N (or GATE_JOBS) caps the core budget.
 *
 * The step list stays declarative: each root is a package script whose `&&` chain is the gate. Nested
 * `yarn <script>` steps are expanded to the commands they run, duplicates run once, and every
 * `vitest run <files>` step is merged into one vitest run (dropped altogether when a root runs the
 * whole suite). The steps then run in parallel within a core budget: a vitest run is weighed at its
 * worker count, everything else at one core, the longest-known steps first. A sharded simulation
 * (`node scripts/gate-shards.mjs <n> ...`) runs as n one-core shard tasks and then its merge
 * (`gate-shard-tasks.mjs`).
 *
 * Exit code: 0 when every step passed or was green on the same inputs, 1 otherwise. Unlike the `&&`
 * chain, a failure does not stop the others, so one run names every failing step. Each step's output
 * goes to `.gate-cache/logs/<root>/`, and the summary prints the tail of every failing one.
 *
 * What a skip means is in `gate-cache.mjs`; a step is recorded green only if it exited 0 and the
 * checkout's content was the same when the whole gate finished as when it started.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    CACHE_DIR,
    cacheDisabled,
    isGreen,
    markGreen,
    readDurations,
    runnerHash,
    stepInputs,
    stepKey,
    treeFingerprint,
    writeDurations
} from './gate-cache.mjs';
import { mergeTaskFor, shardTasksFor } from './gate-shard-tasks.mjs';
import { parseShardedCommand } from './gate-shards.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const splitChain = (body) =>
    body
        .split('&&')
        .map((part) => part.trim())
        .filter((part) => part.length > 0);

/** The commands one step really runs, with nested package scripts expanded. */
export const expandStep = (scripts, command, stack = []) => {
    /* `yarn gate:systems` is itself this runner over gate:systems:serial: take its roots, not a nested runner. */
    const nested = /^node\s+scripts\/gate-run\.mjs((?:\s+[^\s-]\S*)+)$/u.exec(command);
    if (nested) {
        return nested[1]
            .trim()
            .split(/\s+/u)
            .flatMap((root) => expandStep(scripts, `yarn ${root}`, stack));
    }
    const match = /^yarn\s+(\S+)(?:\s+(.*))?$/su.exec(command);
    if (!match) {
        return [command];
    }
    const [, name, args] = match;
    if (!Object.hasOwn(scripts, name)) {
        /* `yarn vitest run ...`: a binary, which the runner reaches through node_modules/.bin. */
        return [args ? `${name} ${args}` : name];
    }
    if (stack.includes(name)) {
        throw new Error(`script cycle: ${[...stack, name].join(' -> ')}`);
    }
    const parts = splitChain(scripts[name]);
    if (parts.length > 1) {
        return args ? [command] : parts.flatMap((part) => expandStep(scripts, part, [...stack, name]));
    }
    return expandStep(scripts, args ? `${parts[0]} ${args}` : parts[0], [...stack, name]);
};

const VITEST_FILES = /^vitest run((?:\s+[\w@./-]+)*)$/u;

/** Leaves of every root, deduplicated, with the file-filtered vitest runs merged. */
export const planSteps = (scripts, roots) => {
    const leaves = [];
    for (const root of roots) {
        if (!Object.hasOwn(scripts, root)) {
            throw new Error(`no package script named ${root}`);
        }
        leaves.push(...expandStep(scripts, `yarn ${root}`));
    }
    const unique = [...new Set(leaves)];
    const vitestFiles = [];
    let wholeSuite = false;
    const others = [];
    for (const leaf of unique) {
        const vitest = VITEST_FILES.exec(leaf);
        if (!vitest) {
            others.push(leaf);
        } else if (vitest[1].trim() === '') {
            wholeSuite = true;
        } else {
            vitestFiles.push(...vitest[1].trim().split(/\s+/u));
        }
    }
    const steps = [];
    if (wholeSuite) {
        steps.push({ command: 'vitest run', vitest: true });
    } else if (vitestFiles.length > 0) {
        steps.push({ command: `vitest run ${[...new Set(vitestFiles)].sort().join(' ')}`, vitest: true });
    }
    steps.push(...others.map((command) => ({ command, vitest: false })));
    return steps;
};

export const defaultVitestWorkers = () =>
    process.platform === 'win32' ? 2 : Math.max(1, os.availableParallelism());

const slug = (text) =>
    text
        .replace(/[^\w.-]+/gu, '-')
        .replace(/^-+|-+$/gu, '')
        .slice(0, 80);

const killTree = (child) => {
    if (child.exitCode !== null) {
        return;
    }
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
        try {
            process.kill(-child.pid, 'SIGTERM');
        } catch {
            /* already gone */
        }
    }
};

const runStep = (step, logFile, env) =>
    new Promise((resolve) => {
        const fd = fs.openSync(logFile, 'w');
        fs.writeSync(fd, `$ ${step.command}\n\n`);
        const started = Date.now();
        const child = spawn(step.command, {
            cwd: ROOT,
            shell: true,
            env,
            stdio: [step.input === undefined ? 'ignore' : 'pipe', fd, fd],
            detached: process.platform !== 'win32'
        });
        if (step.input !== undefined) {
            child.stdin.on('error', () => {});
            child.stdin.end(step.input);
        }
        step.child = child;
        child.on('error', (error) => {
            fs.writeSync(fd, `\n${String(error)}\n`);
        });
        child.on('close', (code, signal) => {
            fs.closeSync(fd);
            resolve({ code: code ?? (signal ? 1 : 0), ms: Date.now() - started });
        });
    });

const tail = (file, lines) => fs.readFileSync(file, 'utf8').split('\n').slice(-lines).join('\n');

const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

const main = async () => {
    const argv = process.argv.slice(2);
    const roots = argv.filter((arg) => !arg.startsWith('--'));
    if (roots.length === 0) {
        process.stderr.write('usage: node scripts/gate-run.mjs <script> [<script>...] [--no-cache] [--list] [--jobs=N]\n');
        process.exit(2);
    }
    const listOnly = argv.includes('--list');
    const noCache = cacheDisabled(argv);
    const jobsArg = argv.find((arg) => arg.startsWith('--jobs='))?.slice('--jobs='.length) ?? process.env.GATE_JOBS;
    const budget = Math.max(1, Number.parseInt(jobsArg ?? '', 10) || os.availableParallelism());
    const scripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts;
    const steps = planSteps(scripts, roots);
    const label = slug(roots.join('+'));
    const gateStarted = Date.now();

    const treeAtStart = treeFingerprint(ROOT);
    const tree = () => treeAtStart;
    const runner = runnerHash(ROOT);
    const durations = readDurations(ROOT);
    const workerCap = Math.min(budget, Number.parseInt(process.env.VITEST_MAX_WORKERS ?? '', 10) || defaultVitestWorkers());
    /* The whole suite gets three quarters of the budget and a file subset half (and no more workers
       than files), so the single-threaded steps run beside it rather than after it. */
    const vitestWorkersFor = (step) =>
        step.command === 'vitest run'
            ? Math.max(1, Math.min(workerCap, Math.ceil(budget * 0.75)))
            : Math.max(1, Math.min(workerCap, Math.ceil(budget / 2), step.command.split(/\s+/u).length - 2));

    for (const step of steps) {
        Object.assign(step, stepInputs(ROOT, step.command, tree));
        step.key = stepKey({ command: step.command, inputsHash: step.inputsHash, envNames: step.envNames, runnerHash: runner });
        step.cached = !noCache && isGreen(ROOT, step.key);
        step.weight = step.vitest ? vitestWorkersFor(step) : 1;
        /* Unknown sharded steps are the old long sims: start them early, not behind the audits. */
        step.expectedMs =
            durations[step.command] ?? (step.vitest ? 600_000 : parseShardedCommand(step.command) ? 300_000 : 60_000);
        step.shardTasks = shardTasksFor(step);
    }

    process.stdout.write(
        `gate-run ${roots.join(' ')}: ${steps.length} steps, ${steps.filter((s) => s.cached).length} green on these inputs, ` +
            `core budget ${budget}${noCache ? ', cache off' : ''}\n`
    );
    if (listOnly) {
        for (const step of steps) {
            const why = step.tier === 'closure' ? `${step.files} files` : step.why;
            const weight = step.shardTasks ? `${step.shardTasks.length}x1` : `w${step.weight}`;
            process.stdout.write(`  ${step.cached ? 'cached' : 'run   '}  ${step.tier.padEnd(7)} ${weight}  ${step.command}   [${why}]\n`);
        }
        return;
    }

    const logDir = path.join(ROOT, CACHE_DIR, 'logs', label);
    fs.rmSync(logDir, { recursive: true, force: true });
    fs.mkdirSync(logDir, { recursive: true });
    const binDir = path.join(ROOT, 'node_modules', '.bin');
    const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
    const baseEnv = { ...process.env, [pathKey]: `${binDir}${path.delimiter}${process.env[pathKey] ?? ''}`, FORCE_COLOR: '0' };

    /* A sharded step joins the queue as its shard tasks, and its merge task joins once they are done
       (`gate-shard-tasks.mjs`); everything else is one task. */
    const pending = steps
        .filter((step) => !step.cached)
        .flatMap((step) => step.shardTasks ?? [step])
        .sort((a, b) => b.expectedMs - a.expectedMs);
    const running = new Set();
    let free = budget;
    const results = [];
    let interrupted = false;
    /* The steps run detached (their own process groups), so a signal to the runner does not reach
       them by itself: pass it on, or a timed-out caller leaves the sims running on a shared VM. */
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        process.on(signal, () => {
            interrupted = true;
            for (const step of running) {
                killTree(step.child);
            }
            process.exit(130);
        });
    }

    await new Promise((resolveAll) => {
        const launch = () => {
            if (interrupted) {
                return;
            }
            const finish = (step, code, ms) => {
                step.code = code;
                step.ms = ms;
                results.push(step);
                process.stdout.write(`${code === 0 ? 'ok  ' : 'FAIL'} ${seconds(ms).padStart(7)}  ${step.command}\n`);
            };
            /* A shard or merge task reports to its step: the step fails on the first failing shard (its
               log is that shard's) or ends with its merge, timed from its first shard's start. */
            const settle = (task, code) => {
                const step = task.parent;
                if (task.kind === 'merge') {
                    step.log = task.log;
                    finish(step, code, Date.now() - step.startedAt);
                    return;
                }
                step.shardsDone = (step.shardsDone ?? 0) + 1;
                if (code !== 0 && step.code === undefined) {
                    step.log = task.log;
                    finish(step, code, Date.now() - step.startedAt);
                }
                if (step.shardsDone === step.shardTasks.length && step.code === undefined) {
                    pending.unshift(mergeTaskFor(step, step.shardTasks));
                }
            };
            for (let index = 0; index < pending.length; ) {
                const step = pending[index];
                if (step.parent?.code !== undefined) {
                    /* A shard of a step that already failed: nothing left to learn from it. */
                    pending.splice(index, 1);
                    continue;
                }
                if (step.weight <= free || running.size === 0) {
                    pending.splice(index, 1);
                    free -= step.weight;
                    running.add(step);
                    const number = String(steps.indexOf(step.parent ?? step) + 1).padStart(2, '0');
                    const part = step.kind === 'shard' ? `s${step.index + 1}-` : '';
                    step.log = path.join(logDir, `${number}-${part}${slug(step.command)}.log`);
                    if (step.parent && step.parent.startedAt === undefined) {
                        step.parent.startedAt = Date.now();
                    }
                    const env = step.vitest ? { ...baseEnv, VITEST_MAX_WORKERS: String(step.weight) } : baseEnv;
                    runStep(step, step.log, env).then(({ code, ms }) => {
                        running.delete(step);
                        free += step.weight;
                        if (step.parent) {
                            settle(step, code);
                        } else {
                            finish(step, code, ms);
                        }
                        if (pending.length === 0 && running.size === 0) {
                            resolveAll();
                        } else {
                            launch();
                        }
                    });
                } else {
                    index += 1;
                }
            }
            if (pending.length === 0 && running.size === 0) {
                resolveAll();
            }
        };
        launch();
    });

    const failed = results.filter((step) => step.code !== 0);
    const treeMoved = treeFingerprint(ROOT) !== treeAtStart;
    if (!treeMoved) {
        for (const step of results.filter((s) => s.code === 0)) {
            markGreen(ROOT, step.key, { command: step.command, ms: step.ms, tier: step.tier });
        }
    }
    writeDurations(ROOT, Object.fromEntries(results.map((step) => [step.command, step.ms])));

    process.stdout.write(`\n---- gate-run ${roots.join(' ')} summary (${seconds(Date.now() - gateStarted)} wall) ----\n`);
    for (const step of steps) {
        const status = step.cached ? 'cached' : step.code === 0 ? 'ok' : 'FAIL';
        process.stdout.write(`${status.padEnd(6)} ${step.cached ? '       ' : seconds(step.ms).padStart(7)}  ${step.command}\n`);
    }
    if (treeMoved) {
        process.stdout.write(
            '\nThe checkout changed while the gate ran (a step or another process wrote a file), so nothing was recorded green.\n'
        );
    }
    for (const step of failed) {
        process.stdout.write(`\n==== FAILED: ${step.command} (exit ${step.code})\n==== log: ${step.log}\n${tail(step.log, 40)}\n`);
    }
    if (failed.length > 0) {
        process.stdout.write(`\n${failed.length} of ${steps.length} steps failed: ${failed.map((s) => s.command).join(' | ')}\n`);
        process.exitCode = 1;
    } else {
        process.stdout.write(`\nall ${steps.length} steps green\n`);
    }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        process.stderr.write(`${error?.stack ?? error}\n`);
        process.exit(1);
    });
}
