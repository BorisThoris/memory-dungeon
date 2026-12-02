import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type PlannedStep = { command: string; vitest: boolean };

type GateRunModule = {
    expandStep: (scripts: Record<string, string>, command: string) => string[];
    planSteps: (scripts: Record<string, string>, roots: string[]) => PlannedStep[];
};

type Closure = { files: string[]; pure: boolean; impure: string[]; envNames: string[] };

type GateCacheModule = {
    importClosure: (root: string, entries: string[], options?: { trustedEntries?: string[]; command?: string }) => Closure;
    treeFingerprint: (root: string) => string;
    scanSpecifiers: (text: string) => { specifiers: string[]; nonLiteral: boolean };
};

const loadGateRun = async (): Promise<GateRunModule> => {
    // @ts-expect-error scripts are runtime ESM modules without generated TypeScript declarations.
    return (await import('../../scripts/gate-run.mjs')) as GateRunModule;
};

const loadGateCache = async (): Promise<GateCacheModule> => {
    // @ts-expect-error scripts are runtime ESM modules without generated TypeScript declarations.
    return (await import('../../scripts/gate-cache.mjs')) as GateCacheModule;
};

const packageScripts = (
    JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as { scripts: Record<string, string> }
).scripts;

const scratch = (files: Record<string, string>): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'gate-run-'));
    for (const [file, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        writeFileSync(path.join(root, file), text);
    }
    return root;
};

/**
 * `yarn gate:systems` runs the steps of `gate:systems:serial` at once and skips the ones green on the
 * same inputs. What must never happen is a step dropped from the plan, or skipped when its inputs moved.
 */
describe('the parallel gate runner', () => {
    it('expands nested scripts to the commands they run, passing arguments on', async () => {
        const { expandStep } = await loadGateRun();
        const scripts = {
            outer: 'yarn inner && yarn sim --seed=1 && yarn vitest run a.test.ts',
            inner: 'tsc --noEmit && yarn leaf',
            leaf: 'tsx scripts/leaf.ts',
            sim: 'tsx scripts/sim.ts',
            chain: 'echo a && echo b'
        };

        expect(expandStep(scripts, 'yarn outer')).toEqual([
            'tsc --noEmit',
            'tsx scripts/leaf.ts',
            'tsx scripts/sim.ts --seed=1',
            'vitest run a.test.ts'
        ]);
        /* Arguments cannot be appended to a chain, so that step stays a yarn call. */
        expect(expandStep(scripts, 'yarn chain --x')).toEqual(['yarn chain --x']);
    });

    it('runs each command once and merges the vitest file lists into one run', async () => {
        const { planSteps } = await loadGateRun();
        const scripts = {
            a: 'yarn typecheck && yarn vitest run x.test.ts y.test.ts',
            b: 'yarn typecheck && yarn vitest run y.test.ts z.test.ts && tsx scripts/b.ts',
            typecheck: 'tsc --noEmit',
            test: 'vitest run'
        };

        expect(planSteps(scripts, ['a', 'b'])).toEqual([
            { command: 'vitest run x.test.ts y.test.ts z.test.ts', vitest: true },
            { command: 'tsc --noEmit', vitest: false },
            { command: 'tsx scripts/b.ts', vitest: false }
        ]);
        /* The whole suite already runs every file a gate picks. */
        expect(planSteps(scripts, ['a', 'test']).filter((step) => step.vitest)).toEqual([{ command: 'vitest run', vitest: true }]);
    });

    it('keeps every step of gate:systems:serial in the plan', async () => {
        const { expandStep, planSteps } = await loadGateRun();
        const planned = planSteps(packageScripts, ['gate:systems:serial']);
        const commands = new Set(planned.map((step) => step.command));
        const vitestFiles = new Set(planned.filter((step) => step.vitest).flatMap((step) => step.command.split(/\s+/u).slice(2)));

        for (const leaf of expandStep(packageScripts, 'yarn gate:systems:serial')) {
            const files = /^vitest run((?:\s+[\w@./-]+)*)$/u.exec(leaf);
            if (files) {
                for (const file of files[1].trim().split(/\s+/u)) {
                    expect(vitestFiles.has(file), file).toBe(true);
                }
            } else {
                expect(commands.has(leaf), leaf).toBe(true);
            }
        }
        expect(packageScripts['gate:systems']).toBe('node scripts/gate-run.mjs gate:systems:serial');
    });
});

describe('what a step is keyed by', () => {
    it('follows relative imports and calls a closure without the file system pure', async () => {
        const { importClosure } = await loadGateCache();
        const root = scratch({
            'scripts/entry.ts': "import { b } from '../src/b';\nimport data from '../src/data.json';\nconsole.log(b, data);\n",
            'src/b.ts': "export { c as b } from './c';\n",
            'src/c.ts': 'export const c = process.env.SEED_SCALE ?? 1;\n',
            'src/data.json': '{}'
        });
        try {
            const closure = importClosure(root, ['scripts/entry.ts']);
            expect(closure.pure).toBe(true);
            expect(closure.files).toEqual(['scripts/entry.ts', 'src/b.ts', 'src/c.ts', 'src/data.json']);
            expect(closure.envNames).toEqual(['SEED_SCALE']);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it('falls back to the whole tree for anything that reads outside its imports', async () => {
        const { importClosure } = await loadGateCache();
        const root = scratch({
            'reads.ts': "import { helper } from './helper';\nhelper();\n",
            'helper.ts': "import { readFileSync } from 'node:fs';\nexport const helper = () => readFileSync('x');\n",
            'dynamic.ts': 'const name = "x";\nawait import(`./${name}`);\n',
            'missing.ts': "import { gone } from './gone';\n",
            'spawns.ts': "import { execSync } from 'child_process';\n",
            'whole-env.ts': 'const all = { ...process.env };\n'
        });
        try {
            for (const entry of ['reads.ts', 'dynamic.ts', 'missing.ts', 'spawns.ts', 'whole-env.ts']) {
                expect(importClosure(root, [entry]).pure, entry).toBe(false);
            }
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it('lets sim-endless write its report only when no --out asks for one', async () => {
        const { importClosure } = await loadGateCache();
        const root = process.cwd();
        expect(importClosure(root, ['scripts/sim-endless.ts'], { command: 'tsx scripts/sim-endless.ts --check' }).pure).toBe(true);
        expect(importClosure(root, ['scripts/sim-endless.ts'], { command: 'tsx scripts/sim-endless.ts --out=x.json' }).pure).toBe(false);
    });

    it('sees a non-literal import even beside literal ones', async () => {
        const { scanSpecifiers } = await loadGateCache();
        expect(scanSpecifiers("import a from './a';\nconst m = await import(path);\n")).toEqual({
            specifiers: ['./a'],
            nonLiteral: true
        });
    });

    it('fingerprints content, the same committed or not, and moves with any edit', async () => {
        const { treeFingerprint } = await loadGateCache();
        const root = scratch({ 'a.txt': 'one\n', 'b.txt': 'two\n' });
        try {
            execFileSync('git', ['init', '--quiet'], { cwd: root });
            const untracked = treeFingerprint(root);
            execFileSync('git', ['add', '.'], { cwd: root });
            execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'x'], { cwd: root });
            expect(treeFingerprint(root)).toBe(untracked);

            writeFileSync(path.join(root, 'a.txt'), 'one!\n');
            const edited = treeFingerprint(root);
            expect(edited).not.toBe(untracked);

            writeFileSync(path.join(root, 'a.txt'), 'one\n');
            expect(treeFingerprint(root)).toBe(untracked);

            writeFileSync(path.join(root, 'c.txt'), 'new\n');
            expect(treeFingerprint(root)).not.toBe(untracked);
            rmSync(path.join(root, 'c.txt'));
            rmSync(path.join(root, 'b.txt'));
            expect(treeFingerprint(root)).not.toBe(untracked);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
