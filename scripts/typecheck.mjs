#!/usr/bin/env node
/**
 * `yarn typecheck`: the TypeScript native compiler (`tsgo`, @typescript/native-preview) when it is
 * installed, `tsc` otherwise. Arguments pass through (`-p tsconfig.e2e.json`); `--noEmit` is added.
 *
 * tsgo reported exactly the errors tsc does on this repo's three tsconfigs, clean and with planted
 * errors of several kinds (2026-12-02), in a fraction of the time. A checkout whose node_modules
 * predates the dependency falls back to tsc rather than failing; `TYPECHECK_TSC=1` (or
 * `yarn typecheck:tsc`) forces tsc when a tsgo result looks wrong.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (name) => path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);
const args = process.argv.slice(2);
const useTsgo = process.env.TYPECHECK_TSC !== '1' && fs.existsSync(bin('tsgo'));
const compiler = useTsgo ? 'tsgo' : 'tsc';
if (!useTsgo && process.env.TYPECHECK_TSC !== '1') {
    process.stderr.write('typecheck: tsgo is not installed in node_modules (run yarn install); using tsc\n');
}
const result = spawnSync(bin(compiler), [...args, '--noEmit'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
