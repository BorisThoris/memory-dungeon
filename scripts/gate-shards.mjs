#!/usr/bin/env node
/**
 * Runs one of the gate's long simulations as shards at once, then merges and checks them.
 *
 *   node scripts/gate-shards.mjs <n> <command...>
 *
 * Runs `<command> --shard=i/n` for i = 1..n (at most GATE_SHARD_JOBS at a time, default n), then
 * `<command> --merge` with every shard's partial line on its stdin. The merge prints the same report
 * and applies the same check as `<command>` run whole (`gate-shard.ts` says how), and its exit code is
 * this one's. A shard that fails fails the step before any merge, with its output.
 *
 * This driver is what the serial chain (`yarn gate:systems:serial`) and a bare `yarn <gate>` run. The
 * gate runner (`gate-run.mjs`) does not call it: it queues the same shard and merge commands as its
 * own one-core tasks (`gate-shard-tasks.mjs`). `gate-cache.mjs` keys the step by `<command>`'s own
 * inputs (the closure tier) and the whole command line.
 * GATE_SHARD_JOBS caps how many shards run at once by hand (for a busy machine); the output does
 * not depend on it, nor on n.
 */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const SHARD_PARTIAL_PREFIX = '@@gate-shard-partial ';

/** `node scripts/gate-shards.mjs <n> <command>` -> { count, command }, or null. */
export const parseShardedCommand = (command) => {
    const match = /^node\s+scripts\/gate-shards\.mjs\s+(\d+)\s+(.+)$/su.exec(command.trim());
    return match ? { count: Number(match[1]), command: match[2].trim() } : null;
};

/*
 * A shard's output is captured. The merge writes straight to this process's own stdout and stderr,
 * as the unsharded command did: a script that calls process.exit() right after writing would lose
 * the tail of its report into a pipe, but not into the file or terminal the gate gives it.
 */
const run = (command, { input, inherit = false } = {}) =>
    new Promise((resolve) => {
        const started = Date.now();
        const child = spawn(command, {
            shell: true,
            stdio: [input === undefined ? 'ignore' : 'pipe', inherit ? 'inherit' : 'pipe', inherit ? 'inherit' : 'pipe']
        });
        children.add(child);
        const out = [];
        const err = [];
        child.stdout?.on('data', (chunk) => out.push(chunk));
        child.stderr?.on('data', (chunk) => err.push(chunk));
        if (input !== undefined) {
            child.stdin.on('error', () => {});
            child.stdin.end(input);
        }
        child.on('error', (error) => err.push(Buffer.from(`${String(error)}\n`)));
        child.on('close', (code, signal) => {
            children.delete(child);
            resolve({
                code: code ?? (signal ? 1 : 0),
                stdout: Buffer.concat(out).toString('utf8'),
                stderr: Buffer.concat(err).toString('utf8'),
                ms: Date.now() - started
            });
        });
    });

const children = new Set();

const killAll = () => {
    for (const child of children) {
        if (child.exitCode !== null) continue;
        if (process.platform === 'win32') {
            spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        } else {
            child.kill('SIGTERM');
        }
    }
};

const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

const main = async () => {
    const [countArg, ...rest] = process.argv.slice(2);
    const count = Number.parseInt(countArg ?? '', 10);
    if (!Number.isInteger(count) || count < 1 || rest.length === 0) {
        process.stderr.write('usage: node scripts/gate-shards.mjs <n> <command...>\n');
        process.exit(2);
    }
    const command = rest.join(' ');
    const jobs = Math.max(1, Math.min(count, Number.parseInt(process.env.GATE_SHARD_JOBS ?? '', 10) || count));
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        process.on(signal, () => {
            killAll();
            process.exit(130);
        });
    }

    const results = new Array(count);
    let next = 0;
    const worker = async () => {
        while (next < count) {
            const index = next;
            next += 1;
            results[index] = await run(`${command} --shard=${index + 1}/${count}`);
        }
    };
    await Promise.all(Array.from({ length: jobs }, worker));

    const failed = results.map((result, index) => ({ result, index })).filter(({ result }) => result.code !== 0);
    for (const { result, index } of failed) {
        process.stderr.write(`\n==== shard ${index + 1}/${count} failed (exit ${result.code})\n${result.stdout}${result.stderr}\n`);
    }
    process.stderr.write(
        `gate-shards: ${count} shards, ${jobs} at a time: ${results.map((result) => seconds(result.ms)).join(' ')}\n`
    );
    if (failed.length > 0) {
        process.exitCode = 1;
        return;
    }
    /* A shard's own words (a warning, a stray log) are kept, but not mixed into the merged report. */
    for (const [index, result] of results.entries()) {
        const extra = result.stdout
            .split('\n')
            .filter((line) => line.length > 0 && !line.startsWith(SHARD_PARTIAL_PREFIX))
            .join('\n');
        if (extra || result.stderr) {
            process.stderr.write(`---- shard ${index + 1}/${count} said:\n${extra}${extra ? '\n' : ''}${result.stderr}`);
        }
    }

    const partials = results
        .flatMap((result) => result.stdout.split('\n').filter((line) => line.startsWith(SHARD_PARTIAL_PREFIX)))
        .join('\n');
    const merged = await run(`${command} --merge`, { input: `${partials}\n`, inherit: true });
    process.stderr.write(`gate-shards: merge ${seconds(merged.ms)}\n`);
    process.exitCode = merged.code;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        killAll();
        process.stderr.write(`${error?.stack ?? error}\n`);
        process.exit(1);
    });
}
