/**
 * The soak on both cores at once (`docs/rust-rewrite/PLAN.md`, Phase 2): `soakRun` plays the TypeScript rules as it
 * always does, and every step is played again on md-core (the wasm build, `md-wasm`) from the same state, the TS run
 * beside it as the oracle. Nothing is written to disk: a run is checked while it is played, so whole runs of every
 * player at any number of seeds cost one soak's time, split over processes with `--shard=i/n`.
 *
 * Checked per run: md-core creates the run the soak created (`create`), and each step from TS's state before it lands
 * on TS's state after it (step-wise, as md-parity does). Numbers compare as JS numbers; the journals are ignored.
 *
 * Usage: tsx rust/parity/soak-dual.ts [--players=careful,...] [--seeds=1-200] [--floors=1000] [--shard=0/4] [--json=out.json]
 * Needs the wasm build: `rust/parity/build-wasm.sh` (writes `rust/target/wasm/pkg`).
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOAK_PLAYERS, soakRun } from '../../src/shared/run-soak';
import { type Json, type State, soakAction, soakCreateOptions, strip } from './soak-actions';

type MdWasm = { createRun(options: string): string; apply(run: string, action: string): string; rulesVersion(): number };
const require = createRequire(import.meta.url);
const md = require(join(dirname(fileURLToPath(import.meta.url)), '..', 'target', 'wasm', 'pkg', 'md_wasm.js')) as MdWasm;

type Answer = { ok?: State; refused?: string; error?: string };

const arg = (name: string, fallback: string): string =>
    process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const range = (spec: string): number[] => {
    const [from, to] = spec.split('-').map(Number);
    return Array.from({ length: (to ?? from!) - from! + 1 }, (_, index) => from! + index);
};

/** The first path where two JSON values differ, or null (objects by key, regardless of order). */
const firstDifference = (a: Json | undefined, b: Json | undefined, path: string): string | null => {
    if (a === b) return null;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) {
        return `${path}: rust ${JSON.stringify(a)?.slice(0, 80)} ts ${JSON.stringify(b)?.slice(0, 80)}`;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return `${path}: length rust ${a.length} ts ${b.length}`;
        for (let i = 0; i < a.length; i++) {
            const found = firstDifference(a[i], b[i], `${path}[${i}]`);
            if (found) return found;
        }
        return null;
    }
    const x = a as Record<string, Json>;
    const y = b as Record<string, Json>;
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
        if (!(key in x)) return `${path}.${key}: only in ts`;
        if (!(key in y)) return `${path}.${key}: only in rust`;
        const found = firstDifference(x[key], y[key], `${path}.${key}`);
        if (found) return found;
    }
    return null;
};

const players = arg('players', Object.keys(SOAK_PLAYERS).join(',')).split(',').filter(Boolean) as Array<keyof typeof SOAK_PLAYERS>;
const floors = Number(arg('floors', '1000'));
const [shard, shards] = arg('shard', '0/1').split('/').map(Number) as [number, number];
const seeds = range(arg('seeds', '1-200')).filter((_, index) => index % shards === shard);

const tally = { runs: 0, actions: 0, matched: 0, differed: 0, refused: 0, createMatched: 0, createDiffered: 0, createRefused: 0 };
const refusals = new Map<string, number>();
const differences = new Map<string, { count: number; example: string }>();
const started = Date.now();

const field = (path: string): string => path.split(':')[0]!.replace(/\[\d+\]/g, '[]');
const noteDifference = (key: string, example: string) => {
    const entry = differences.get(key) ?? { count: 0, example };
    entry.count += 1;
    differences.set(key, entry);
};

for (const player of players) {
    for (const seed of seeds) {
        const name = `soak-${player}-${seed}`;
        const options = soakCreateOptions(player, seed);
        let step = 0;
        let created = false;
        soakRun({
            seed,
            player: SOAK_PLAYERS[player],
            playerName: player,
            maxFloors: floors,
            observe: (before, after, label) => {
                const tsBefore = strip(before);
                if (!created) {
                    created = true;
                    const { comboCashIn, ...createOptions } = options;
                    // As `soakRun` calls createNewRun: endless, no echo feedback.
                    const answer = JSON.parse(md.createRun(JSON.stringify({ gameMode: 'endless', echoFeedbackEnabled: false, ...createOptions }))) as Answer;
                    if (answer.ok) {
                        if (comboCashIn) answer.ok.comboCashIn = true;
                        const found = firstDifference(answer.ok, tsBefore, '');
                        if (found) {
                            tally.createDiffered += 1;
                            noteDifference(`create ${field(found)}`, `${name}: ${found}`);
                        } else tally.createMatched += 1;
                    } else {
                        tally.createRefused += 1;
                        refusals.set(`create ${answer.refused ?? answer.error}`, (refusals.get(`create ${answer.refused ?? answer.error}`) ?? 0) + 1);
                    }
                }
                const action = soakAction(label, before, after);
                const answer = JSON.parse(md.apply(JSON.stringify(tsBefore), JSON.stringify(action))) as Answer;
                tally.actions += 1;
                if (answer.ok) {
                    const found = firstDifference(answer.ok, strip(after), '');
                    if (found) {
                        tally.differed += 1;
                        noteDifference(`${action.do} ${field(found)}`, `${name} step ${step} (${label}): ${found}`);
                    } else tally.matched += 1;
                } else {
                    tally.refused += 1;
                    const feature = answer.refused ?? `error ${answer.error}`;
                    refusals.set(feature, (refusals.get(feature) ?? 0) + 1);
                }
                step += 1;
            }
        });
        tally.runs += 1;
    }
}

const report = {
    rulesVersion: md.rulesVersion(),
    players,
    seeds: seeds.length,
    shard: `${shard}/${shards}`,
    seconds: Math.round((Date.now() - started) / 1000),
    ...tally,
    refusals: Object.fromEntries([...refusals].sort((a, b) => b[1] - a[1])),
    differences: Object.fromEntries([...differences].sort((a, b) => b[1].count - a[1].count))
};
const out = arg('json', '');
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
process.exitCode = tally.differed + tally.refused + tally.createDiffered + tally.createRefused === 0 ? 0 : 1;
