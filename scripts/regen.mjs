#!/usr/bin/env node
/**
 * `yarn regen`: refresh every generated file a change can leave stale, skip the generators whose
 * inputs did not change, and print which files changed.
 *
 * The chain CLAUDE.md asked for by hand, in this order:
 *   1. docs:system-diagrams                        keyed by the whole tree (it walks git ls-files)
 *   2. docs:mechanics-appendix                     keyed by the builder's import closure + its output
 *   3. the appendix snapshot, `vitest run ... -u`  keyed by the test's import closure + the snapshot
 *   4. ai:model                                    keyed by the whole tree, and run last
 *   5. ai:model:check and docs:system-diagrams:check, the proof the files agree with each other
 *
 * The hand chain ran ai:model twice, once after the diagrams and again after the appendix. Neither the
 * diagrams nor the appendix read the model, so one run after every other writer produces the same
 * file. If the closing diagram check finds that a later writer moved the diagrams' inputs, the
 * diagrams and the model are regenerated again (at most twice) before giving up.
 *
 * The appendix stamps the time it was written, so running it with nothing changed is a diff nobody
 * wanted; skipping it is the point. A generator is skipped only when it last succeeded on exactly
 * these inputs, its outputs included, so a hand-edited generated file is regenerated. `--no-cache`
 * (or GATE_CACHE=0) runs everything.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    CACHE_DIR,
    ENVIRONMENT_FILES,
    cacheDisabled,
    fingerprintIds,
    hashFiles,
    importClosure,
    isGreen,
    markGreen,
    runnerHash,
    stepInputs,
    stepKey,
    treeFileIds
} from './gate-cache.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts;

const APPENDIX_TEST = 'src/shared/mechanics-catalog-appendix-builder.test.ts';

const GENERATORS = [
    { id: 'docs:system-diagrams', command: scripts['docs:system-diagrams'] },
    {
        id: 'docs:mechanics-appendix',
        command: scripts['docs:mechanics-appendix'],
        closure: ['scripts/run-mechanics-appendix.ts'],
        /* Read by hand: it imports the file system only to write its one output. */
        trusted: ['scripts/run-mechanics-appendix.ts'],
        outputs: ['docs/gameplay/GAMEPLAY_MECHANICS_CATALOG.auto-appendix.md']
    },
    {
        id: 'appendix snapshot',
        command: `vitest run ${APPENDIX_TEST} -u`,
        closure: [APPENDIX_TEST],
        outputs: ['src/shared/__snapshots__/mechanics-catalog-appendix-builder.test.ts.snap']
    },
    { id: 'ai:model', command: scripts['ai:model'] }
];

const CHECKS = [
    { id: 'ai:model:check', command: scripts['ai:model:check'] },
    { id: 'docs:system-diagrams:check', command: scripts['docs:system-diagrams:check'] }
];

const noCache = cacheDisabled();
const runner = runnerHash(ROOT);
const logDir = path.join(ROOT, CACHE_DIR, 'logs', 'regen');
fs.rmSync(logDir, { recursive: true, force: true });
fs.mkdirSync(logDir, { recursive: true });
const binDir = path.join(ROOT, 'node_modules', '.bin');
const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
const env = { ...process.env, [pathKey]: `${binDir}${path.delimiter}${process.env[pathKey] ?? ''}`, FORCE_COLOR: '0' };

/** The key of a generator's inputs as the checkout stands now. */
const keyOf = (step) => {
    let inputsHash;
    let envNames = [];
    if (step.closure) {
        const closure = importClosure(ROOT, step.closure, { trustedEntries: step.trusted ?? [], command: step.command });
        envNames = closure.envNames;
        if (closure.pure) {
            inputsHash = `closure:${hashFiles(ROOT, [...closure.files, ...ENVIRONMENT_FILES, ...(step.outputs ?? [])])}`;
        } else {
            step.why = closure.impure[0];
        }
    }
    inputsHash ??= `tree:${fingerprintIds(treeFileIds(ROOT))}`;
    return stepKey({ command: step.command, inputsHash, envNames, runnerHash: runner });
};

const run = (step) => {
    const log = path.join(logDir, `${step.id.replace(/[^\w.-]+/gu, '-')}.log`);
    const started = Date.now();
    const result = spawnSync(step.command, { cwd: ROOT, shell: true, env, encoding: 'utf8', maxBuffer: 1 << 28 });
    fs.writeFileSync(log, `$ ${step.command}\n\n${result.stdout ?? ''}${result.stderr ?? ''}`);
    const ms = Date.now() - started;
    return { ok: result.status === 0, ms, log };
};

const runAsync = (step) =>
    new Promise((resolve) => {
        const log = path.join(logDir, `${step.id.replace(/[^\w.-]+/gu, '-')}.log`);
        const started = Date.now();
        const fd = fs.openSync(log, 'w');
        fs.writeSync(fd, `$ ${step.command}\n\n`);
        const child = spawn(step.command, { cwd: ROOT, shell: true, env, stdio: ['ignore', fd, fd] });
        child.on('close', (code) => {
            fs.closeSync(fd);
            resolve({ ok: code === 0, ms: Date.now() - started, log });
        });
    });

const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;
const before = treeFileIds(ROOT);
const report = [];
let failed = false;

const runGenerator = (step) => {
    const key = keyOf(step);
    if (!noCache && isGreen(ROOT, key)) {
        report.push(`skip   ${''.padStart(7)}  ${step.id} (inputs unchanged since its last run)`);
        return true;
    }
    const { ok, ms, log } = run(step);
    report.push(`${ok ? 'ran ' : 'FAIL'}   ${seconds(ms).padStart(7)}  ${step.id}${step.why ? ` [whole-tree key: ${step.why}]` : ''}`);
    if (!ok) {
        failed = true;
        process.stdout.write(`\n==== ${step.id} failed; log: ${log}\n${fs.readFileSync(log, 'utf8').split('\n').slice(-40).join('\n')}\n`);
        return false;
    }
    markGreen(ROOT, keyOf(step), { command: step.command, ms });
    return true;
};

for (let pass = 1; pass <= 3 && !failed; pass += 1) {
    for (const step of GENERATORS) {
        if (!runGenerator(step)) {
            break;
        }
    }
    if (failed) {
        break;
    }
    /* The checks are cheap next to a wrong commit, and they prove the generators agree. Both only
       read, so they run at once. */
    let stale = false;
    const checks = CHECKS.map((check) => {
        /* Keyed exactly as gate-run keys the same command, so the gate skips a check regen just passed. */
        const tree = fingerprintIds(treeFileIds(ROOT));
        const inputs = stepInputs(ROOT, check.command, () => tree);
        const key = stepKey({ command: check.command, inputsHash: inputs.inputsHash, envNames: inputs.envNames, runnerHash: runner });
        return { check, key, cached: !noCache && isGreen(ROOT, key) };
    });
    const outcomes = await Promise.all(checks.map(({ check, cached }) => (cached ? null : runAsync(check))));
    for (const [index, { check, key, cached }] of checks.entries()) {
        if (cached) {
            report.push(`skip   ${''.padStart(7)}  ${check.id} (green on these inputs)`);
            continue;
        }
        const { ok, ms, log } = outcomes[index];
        report.push(`${ok ? 'ok  ' : 'FAIL'}   ${seconds(ms).padStart(7)}  ${check.id}`);
        if (ok) {
            markGreen(ROOT, key, { command: check.command, ms });
        } else if (check.id === 'docs:system-diagrams:check' && pass < 3) {
            stale = true;
            report.push(`       a later generator moved the diagrams' inputs; regenerating again (pass ${pass + 1})`);
        } else {
            failed = true;
            process.stdout.write(`\n==== ${check.id} failed; log: ${log}\n${fs.readFileSync(log, 'utf8').split('\n').slice(-40).join('\n')}\n`);
        }
    }
    if (!stale) {
        break;
    }
}

if (!failed) {
    /* Both checks just passed on this tree, so every generator's output is current for it: the next
       regen on the same content skips them all. */
    for (const step of GENERATORS) {
        markGreen(ROOT, keyOf(step), { command: step.command, verifiedBy: 'closing checks' });
    }
}

const after = treeFileIds(ROOT);
const changed = [...new Set([...before.keys(), ...after.keys()])]
    .filter((file) => before.get(file) !== after.get(file))
    .sort()
    .map((file) => `${!before.has(file) ? 'added  ' : !after.has(file) ? 'removed' : 'changed'} ${file}`);

process.stdout.write(`regen\n${report.map((line) => `  ${line}`).join('\n')}\n`);
process.stdout.write(changed.length > 0 ? `files regen changed:\n${changed.map((line) => `  ${line}`).join('\n')}\n` : 'no generated file changed\n');
if (failed) {
    process.exitCode = 1;
}
