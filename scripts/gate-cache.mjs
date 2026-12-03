/**
 * Input fingerprints for the gate runner (`gate-run.mjs`) and `regen.mjs`.
 *
 * A step is skipped only when it went green before on exactly the inputs it has now. Two tiers decide
 * what "its inputs" are, and the narrow one is used only where it can be shown:
 *
 * - **closure**: a `tsx`/`node` script whose whole local import closure is pure computation. The key is
 *   the content of every file in that closure, plus `package.json`, `yarn.lock` and the tsconfigs. A
 *   closure in which any file touches the file system, a child process, a glob, a non-literal dynamic
 *   import or a specifier we cannot resolve is not pure, and falls to the next tier.
 * - **tree**: the content of every file git would show (tracked plus untracked, not ignored). Anything
 *   at all changing in the checkout re-runs the step. This is the default.
 *
 * Every key also holds the exact command, the Node version, the platform, the env vars a closure reads
 * and the runner's own source, so a change to any of them re-runs everything. Content, not commits:
 * the same files committed or uncommitted give the same key.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CACHE_DIR = '.gate-cache';

/** Set `GATE_CACHE=0` (or pass `--no-cache`) to run every step whatever the cache says. */
export const cacheDisabled = (argv = process.argv) =>
    process.env.GATE_CACHE === '0' || process.env.GATE_CACHE === 'off' || argv.includes('--no-cache') || argv.includes('--force');

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** Git's own blob id, so a clean file's id can come straight from the index. */
const gitBlobId = (content) => createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');

const fileBlobId = (absolute) => {
    let stat;
    try {
        stat = fs.lstatSync(absolute);
    } catch {
        return null;
    }
    if (stat.isSymbolicLink()) {
        return gitBlobId(Buffer.from(fs.readlinkSync(absolute)));
    }
    if (!stat.isFile()) {
        return null;
    }
    return gitBlobId(fs.readFileSync(absolute));
};

/**
 * Path -> blob id for every file git would show: the index for clean files, the working copy for
 * anything `git status` names. Deleted files drop out; untracked ones join.
 */
export const treeFileIds = (root) => {
    const big = { cwd: root, maxBuffer: 1 << 28 };
    const ids = new Map();
    for (const entry of execFileSync('git', ['ls-files', '-s', '-z'], big).toString('utf8').split('\0')) {
        if (!entry) {
            continue;
        }
        const tab = entry.indexOf('\t');
        const [, id] = entry.slice(0, tab).split(' ');
        ids.set(entry.slice(tab + 1), id);
    }
    const status = execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], big)
        .toString('utf8')
        .split('\0');
    for (const entry of status) {
        if (entry.length < 4) {
            continue;
        }
        const file = entry.slice(3);
        const id = fileBlobId(path.join(root, file));
        if (id === null) {
            ids.delete(file);
        } else {
            ids.set(file, id);
        }
    }
    for (const file of [...ids.keys()]) {
        if (file === CACHE_DIR || file.startsWith(`${CACHE_DIR}/`)) {
            ids.delete(file);
        }
    }
    return ids;
};

export const fingerprintIds = (ids) =>
    sha256(
        [...ids.entries()]
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([file, id]) => `${file}\0${id}`)
            .join('\n')
    );

export const treeFingerprint = (root) => fingerprintIds(treeFileIds(root));

/* ---------------------------------------------------------------- import closure */

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.json'];

/** Specifiers that mean a module reads or runs something outside its own imports. */
const IMPURE_SPECIFIERS = new Set([
    'fs',
    'fs/promises',
    'child_process',
    'worker_threads',
    'module',
    'glob',
    'fast-glob',
    'globby',
    'tinyglobby',
    'chokidar',
    'http',
    'https',
    'net',
    'undici'
]);

const isImpureSpecifier = (specifier) => IMPURE_SPECIFIERS.has(specifier.replace(/^node:/u, ''));

/**
 * Files read by hand and found to use the file system only to write a report a flag asks for, never
 * to read. Each names the flag; a command that passes it is keyed by the whole tree instead. Keep this
 * short: an entry here is a promise someone has to keep true.
 */
export const WRITE_ONLY_FS = {
    'scripts/sim-endless.ts': '--out='
};

/** Text patterns that read the outside world without an import naming it. */
const IMPURE_TEXT = [
    [/import\.meta\.glob/u, 'import.meta.glob'],
    [/\bfetch\s*\(/u, 'fetch()'],
    [/\bprocess\.binding\b/u, 'process.binding'],
    [/\bcreateRequire\b/u, 'createRequire']
];

const resolveLocal = (root, fromFile, specifier) => {
    let base;
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
        base = path.resolve(path.dirname(fromFile), specifier);
    } else if (specifier.startsWith('/src/')) {
        base = path.join(root, specifier);
    } else if (specifier === '@cross-repo-libs/notifications') {
        return path.join(root, 'packages/notifications/src/index.ts');
    } else {
        return undefined;
    }
    const candidates = [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext)];
    if (/\.(?:m|c)?js$/u.test(base)) {
        const stem = base.replace(/\.(?:m|c)?js$/u, '');
        candidates.push(...['.ts', '.tsx', '.mts', '.cts'].map((ext) => stem + ext));
    }
    candidates.push(...SOURCE_EXTENSIONS.map((ext) => path.join(base, `index${ext}`)));
    return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) ?? null;
};

/** Every module specifier a source text names, and whether any import is non-literal. */
export const scanSpecifiers = (text) => {
    const specifiers = new Set();
    let nonLiteral = false;
    for (const match of text.matchAll(/\bfrom\s*['"]([^'"\n]+)['"]/gu)) {
        specifiers.add(match[1]);
    }
    for (const match of text.matchAll(/(?:^|[;\s])import\s*['"]([^'"\n]+)['"]/gu)) {
        specifiers.add(match[1]);
    }
    for (const match of text.matchAll(/\b(?:import|require)\s*\(\s*([^)]*?)\s*\)/gu)) {
        const literal = /^(['"`])([^'"`$]+)\1$/u.exec(match[1]);
        if (literal) {
            specifiers.add(literal[2]);
        } else if (match[1].length > 0) {
            nonLiteral = true;
        }
    }
    return { specifiers: [...specifiers], nonLiteral };
};

/**
 * The local import closure of `entries` (paths relative to `root`), and whether it is pure.
 * `trustedEntries` may import the file system themselves (a writer whose output joins the key);
 * every module they import must still be pure.
 */
export const importClosure = (root, entries, { trustedEntries = [], command = '' } = {}) => {
    const seen = new Set();
    const queue = entries.map((entry) => path.resolve(root, entry));
    const trusted = new Set(trustedEntries.map((entry) => path.resolve(root, entry)));
    const impure = [];
    const envNames = new Set();
    while (queue.length > 0) {
        const file = queue.shift();
        if (seen.has(file)) {
            continue;
        }
        seen.add(file);
        if (file.endsWith('.json')) {
            continue;
        }
        const text = fs.readFileSync(file, 'utf8');
        const relative = path.relative(root, file).split(path.sep).join('/');
        for (const match of text.matchAll(/process\.env(?:\.([A-Za-z_]\w*)|\[\s*['"]([^'"]+)['"]\s*\])/gu)) {
            envNames.add(match[1] ?? match[2]);
        }
        if (/process\.env(?![.[\w])/u.test(text) || /process\.env\[\s*[^'"\s]/u.test(text)) {
            impure.push(`${relative}: reads process.env as a whole`);
        }
        const { specifiers, nonLiteral } = scanSpecifiers(text);
        if (nonLiteral) {
            impure.push(`${relative}: non-literal dynamic import`);
        }
        if (!trusted.has(file)) {
            for (const [pattern, label] of IMPURE_TEXT) {
                if (pattern.test(text)) {
                    impure.push(`${relative}: ${label}`);
                }
            }
        }
        const writeOnlyFlag = WRITE_ONLY_FS[relative];
        const writesOnly =
            writeOnlyFlag !== undefined &&
            !command.includes(writeOnlyFlag) &&
            [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](?:node:)?fs['"]/gu)].every((match) =>
                match[1].split(',').every((name) => /^\s*(?:writeFileSync|mkdirSync)?\s*$/u.test(name))
            ) &&
            !/import\s+(?:\*\s+as\s+)?\w+\s+from\s*['"](?:node:)?fs['"]/u.test(text);
        for (const specifier of specifiers) {
            if (isImpureSpecifier(specifier)) {
                if (writesOnly && specifier.replace(/^node:/u, '') === 'fs') {
                    continue;
                }
                if (!trusted.has(file)) {
                    impure.push(`${relative}: imports ${specifier}`);
                }
                continue;
            }
            const resolved = resolveLocal(root, file, specifier);
            if (resolved === null) {
                impure.push(`${relative}: cannot resolve ${specifier}`);
            } else if (resolved !== undefined) {
                queue.push(resolved);
            }
        }
    }
    const files = [...seen].map((file) => path.relative(root, file).split(path.sep).join('/')).sort();
    return { files, pure: impure.length === 0, impure, envNames: [...envNames].sort() };
};

/** Content hash of named files (missing ones count as missing, not as empty). */
export const hashFiles = (root, files) =>
    sha256(
        [...files]
            .sort()
            .map((file) => `${file}\0${fileBlobId(path.join(root, file)) ?? 'missing'}`)
            .join('\n')
    );

/** Files whose change can alter any step's behaviour whatever it imports. */
export const ENVIRONMENT_FILES = [
    'package.json',
    'yarn.lock',
    'tsconfig.json',
    'tsconfig.shared.json',
    'tsconfig.e2e.json',
    /* What is installed, not only what the lockfile asks for: a worktree's node_modules is often a
       link to a shared checkout that another session reinstalls. Yarn rewrites this on every install. */
    'node_modules/.yarn-integrity'
];

const SHARDED_STEP = /^node\s+scripts\/gate-shards\.mjs\s+\d+\s+(.+)$/su;

const CLOSURE_ENTRY = /^(?:cross-env\s+(?:[A-Z_]+=\S*\s+)*)?(?:tsx|node)\s+(scripts\/[\w./-]+\.(?:ts|mts|mjs|js|cjs))(?:\s|$)/u;

/**
 * Which tier keys a command, and the hash of its inputs in that tier. `tree` returns the checkout's
 * fingerprint (computed once by the caller). Shared by gate-run and regen, so a check that regen
 * just ran green is skipped by the gate on the same content.
 */
export const stepInputs = (root, command, tree) => {
    /* `node scripts/gate-shards.mjs <n> <command>` runs `<command>` in shards and merges them over pipes
       (`gate-shard.ts`): its inputs are `<command>`'s. The driver itself is in `runnerHash`. */
    const sharded = SHARDED_STEP.exec(command)?.[1];
    if (sharded) {
        return stepInputs(root, sharded.trim(), tree);
    }
    const entry = CLOSURE_ENTRY.exec(command)?.[1];
    if (entry && fs.existsSync(path.join(root, entry))) {
        const closure = importClosure(root, [entry], { command });
        if (closure.pure) {
            return {
                tier: 'closure',
                files: closure.files.length,
                envNames: closure.envNames,
                inputsHash: hashFiles(root, [...closure.files, ...ENVIRONMENT_FILES])
            };
        }
        return { tier: 'tree', why: closure.impure[0], envNames: closure.envNames, inputsHash: tree() };
    }
    return { tier: 'tree', why: 'not a script whose imports can be read', envNames: [], inputsHash: tree() };
};

/** Env vars that change how any step behaves, added to every key. */
const ALWAYS_ENV = ['NODE_OPTIONS', 'CI', 'TZ', 'LANG', 'VITEST_MAX_WORKERS'];

export const stepKey = ({ command, inputsHash, envNames = [], runnerHash }) =>
    sha256(
        JSON.stringify({
            command,
            inputsHash,
            runnerHash,
            node: process.version,
            platform: `${process.platform}-${process.arch}`,
            env: [...new Set([...ALWAYS_ENV, ...envNames])].sort().map((name) => [name, process.env[name] ?? null])
        })
    );

/* ---------------------------------------------------------------- green records */

const greenDir = (root) => path.join(root, CACHE_DIR, 'green');

export const isGreen = (root, key) => fs.existsSync(path.join(greenDir(root), `${key}.json`));

export const markGreen = (root, key, meta) => {
    fs.mkdirSync(greenDir(root), { recursive: true });
    fs.writeFileSync(path.join(greenDir(root), `${key}.json`), `${JSON.stringify({ ...meta, at: new Date().toISOString() })}\n`);
};

const durationsPath = (root) => path.join(root, CACHE_DIR, 'durations.json');

export const readDurations = (root) => {
    try {
        return JSON.parse(fs.readFileSync(durationsPath(root), 'utf8'));
    } catch {
        return {};
    }
};

export const writeDurations = (root, updates) => {
    fs.mkdirSync(path.join(root, CACHE_DIR), { recursive: true });
    fs.writeFileSync(durationsPath(root), `${JSON.stringify({ ...readDurations(root), ...updates }, null, 1)}\n`);
};

/**
 * The runner's own source, the test config and what is installed join every key, whatever its tier:
 * a change to how steps run re-runs them all.
 */
export const runnerHash = (root) =>
    hashFiles(root, [
        'scripts/gate-cache.mjs',
        'scripts/gate-run.mjs',
        'scripts/gate-shards.mjs',
        'scripts/gate-shard-tasks.mjs',
        'scripts/regen.mjs',
        'scripts/typecheck.mjs',
        'vitest.config.mts',
        'vite.config.mts',
        'vitest.setup.ts',
        ...ENVIRONMENT_FILES
    ]);
