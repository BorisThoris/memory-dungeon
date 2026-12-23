/**
 * Every kind of run the game starts, on both cores: the TypeScript start plan (`runStartState.ts`) and md-platform's
 * `run_start.rs` each make the run from the same request, save and clock. Compared: the whole run, and the save when the
 * start spends a day's or a week's attempt. Then Play again from each, and a shared table's seats over a few turns.
 *
 * Usage: tsx rust/parity/start-dual.mts [--seeds=1-3] [--pkg=<wasm package>] [--red]
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { RunState, SaveData } from '../../src/shared/contracts';
import { arg, field, firstDifference, range } from './compare';
import { type Json, strip } from './soak-actions';

const here = dirname(fileURLToPath(import.meta.url));
const bundle = join(here, '..', 'target', 'start-dual', 'start.cjs');
await build({
    stdin: {
        contents: `export * from './src/renderer/store/runStartState';
            export * from './src/renderer/store/passAndPlayProjection';
            export * from './src/shared/run-settings-rules';
            export * from './src/shared/run-share-key';
            export * from './src/shared/daily-seed';
            export * from './src/shared/authored-challenges';
            export { createDefaultSaveData, normalizeSaveData } from './src/shared/save-data';
            export { finishMemorizePhase, flipTile } from './src/shared/game';
            export { resolveBoardTurnThroughGameplayCore } from './src/shared/gameplay-core-adapters';`,
        resolveDir: join(here, '..', '..'), loader: 'ts'
    },
    bundle: true, format: 'cjs', platform: 'node', outfile: bundle, logLevel: 'error', define: { 'import.meta.env': '{}' }
});
const ts = createRequire(import.meta.url)(bundle) as typeof import('../../src/renderer/store/runStartState') &
    typeof import('../../src/renderer/store/passAndPlayProjection') & typeof import('../../src/shared/run-settings-rules') &
    typeof import('../../src/shared/run-share-key') & typeof import('../../src/shared/daily-seed') &
    typeof import('../../src/shared/authored-challenges') & typeof import('../../src/shared/save-data') &
    typeof import('../../src/shared/game') & typeof import('../../src/shared/gameplay-core-adapters');

type MdWasm = { startRun(request: string, seed: number, save: string, now: number): string; creditTurn(run: string, events: string): string };
const md = createRequire(import.meta.url)(join(arg('pkg', join(here, '..', 'target', 'wasm', 'pkg')), 'md_wasm.js')) as MdWasm;
const plain = (value: unknown): Json => JSON.parse(JSON.stringify(value ?? null)) as Json;
const red = process.argv.includes('--red');
const seeds = range(arg('seeds', '1-3'));

const tally: Record<string, { same: number; differ: number; refused: number }> = {};
const differences = new Map<string, { count: number; example: string }>();
const judge = (kind: string, where: string, answer: { ok?: Json; refused?: string; error?: string }, expected: Json | null) => {
    const row = (tally[kind] ??= { same: 0, differ: 0, refused: 0 });
    // Both sides turning a key away is agreement.
    const found = expected === null ? (answer.ok ? 'only rust starts it' : null)
        : answer.ok ? firstDifference(answer.ok, expected, '') : `refused ${answer.refused ?? answer.error}`;
    if (!found) row.same += 1;
    else {
        row[found.startsWith('refused') ? 'refused' : 'differ'] += 1;
        const key = `${kind} ${field(found)}`;
        const entry = differences.get(key) ?? { count: 0, example: `${where}: ${found}` };
        entry.count += 1;
        differences.set(key, entry);
    }
};

/** What TypeScript draws when it is not given a seed. */
const withSeed = <T,>(seed: number, make: () => T): T => {
    const random = Math.random;
    Math.random = () => (seed + 0.5) / 0x7fffffff;
    try {
        return make();
    } finally {
        Math.random = random;
    }
};

const fresh = ts.createDefaultSaveData();
const veteran = ts.normalizeSaveData({
    ...fresh, onboardingDismissed: true, bestScore: 4321, relicBans: ['cinder_heart', 'glass_crown', 'flint'],
    playerStats: { ...fresh.playerStats!, runsFinished: 17, descent: { ...(fresh.playerStats?.descent as object), bestDepth: 1, wardenClears: 1 } },
    settings: { ...fresh.settings, weakerShuffleMode: 'rows_only', shuffleScoreTaxEnabled: true, resolveDelayMultiplier: 0.8, echoFeedbackEnabled: false, waitOnMiss: true }
} as SaveData);

const setup = (parts: object) => ({ chaos: false, focusMutators: [], pacing: 'standard', unrecorded: false, vows: [], ...parts });
const setups: Array<[string, object]> = [
    ['plain', {}], ['scholar', { vows: ['scholar'] }], ['pin vow', { vows: ['pin_vow'] }], ['both vows', { vows: ['scholar', 'pin_vow'] }],
    ['wild', { chaos: true }], ['calm', { pacing: 'calm' }], ['practice', { unrecorded: true }], ['camp', { campPreference: 'study' }],
    ['focus', { focusMutators: ['lantern_light'] }], ['everything', { chaos: true, vows: ['pin_vow'], pacing: 'calm', campPreference: 'evolve', depth: 5, kit: 'seer', focusMutators: ['glass_floor'] }],
    ...['seer', 'sapper', 'purse', 'gilded', 'spare'].map((kit): [string, object] => [`kit ${kit}`, { kit }]),
    ...Array.from({ length: 20 }, (_, at): [string, object] => [`depth ${at + 1}`, { depth: at + 1 }]),
    ['depth 3, spare', { depth: 3, kit: 'spare' }]
];
const RULES = [51, 54, 66, 84, 92, 99, 100, 102, 103, 106, 107, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 122, 123, 124, 126, 127];
const keysFor = (seed: number): string[] => [
    ...RULES.flatMap((rules) => ['classic', 'wild'].map((variant) => `md1:${variant}:${rules}:${seed}`)),
    // Bans, a Depth and a kit under every rules version that has them.
    ...RULES.flatMap((rules) => [`md1:classic:${rules}:b1:${seed}:survive:d7`, `md1:classic:${rules}:k1:${seed}:d16`]),
    ...['practice', 'scholar', 'pin_vow'].map((variant) => `md1:${variant}:127:${seed}`),
    `I got to floor 9! MD1:Classic:127:B1f0:K2:${seed}:Study:D5 beat that`, `md1:wild:127:k5:${seed}:survive`, `md1:classic:120:b1:${seed}:d20`,
    `md1:classic:51:${seed}:score`, `md1:classic:127:${seed}:nowhere:d3`, `md1:classic:127:${seed}:d0`, `md1:classic:127:${seed}:d99`,
    // Turned away.
    `md1:classic:127:k3:${seed}`, `md1:classic:122:k1:${seed}`, `md1:gauntlet:127:${seed}`, 'md1:classic:127:', 'hello', `md1:classic:127:bfffffffffffffffffff:${seed}`,
    'md1:classic:127:99999999999999999999', `md1:md1:classic:127:${seed}`
];

let clock = Date.UTC(2026, 11, 23, 10);
const compareStart = (kind: string, where: string, request: Parameters<typeof ts.createRunStartPlan>[0]['request'] | null, asked: object, seed: number, save: SaveData): RunState | null => {
    const plan = request && withSeed(seed, () => ts.createRunStartPlan({ request, saveData: save, settings: save.settings }));
    let spent: SaveData | null = null;
    if (plan && request?.kind === 'dailySeed' && request.counted) {
        spent = ts.normalizeSaveData(ts.recordDailyAttemptStart(save, request.dateKey, plan.run.runRulesVersion));
    }
    const answer = JSON.parse(md.startRun(JSON.stringify(asked), red ? seed + 1 : seed, JSON.stringify(save), clock)) as { ok?: Json };
    judge(kind, where, answer, plan ? plain({ run: strip(plan.run), save: spent }) : null);
    if (plan) {
        const again = withSeed(seed + 100, () => ts.applyRunSettings(ts.createRestartRun(plan.run, save), save.settings));
        judge('play again', where, JSON.parse(md.startRun(JSON.stringify({ kind: 'restart', previous: strip(plan.run) }), seed + 100, JSON.stringify(save), clock)) as { ok?: Json },
            plain({ run: strip(again), save: null }));
    }
    return plan?.run ?? null;
};

for (const [profile, save] of [['fresh', fresh], ['veteran', veteran]] as const) {
    for (const seed of seeds) {
        const at = `${profile} seed ${seed}`;
        for (const [name, parts] of setups) {
            const chosen = setup(parts);
            compareStart('endless', `${at} ${name}`, { kind: 'endless', setup: chosen as never }, { kind: 'endless', setup: chosen }, seed, save);
        }
        for (const seats of [1, 2, 3, 4, 9]) compareStart('table', `${at} ${seats} seats`, { kind: 'passAndPlay', seats }, { kind: 'passAndPlay', seats }, seed, save);
        for (const { id } of ts.AUTHORED_CHALLENGES) compareStart('challenge', `${at} ${id}`, { kind: 'challenge', challengeId: id }, { kind: 'challenge', challengeId: id }, seed, save);
        for (const text of keysFor(seed)) {
            const key = ts.parseRunShareKey(text);
            compareStart('shared', `${at} ${text}`, key && { kind: 'shared', key }, { kind: 'shared', text }, seed, save);
        }
        // Days before and after the modifiers began, and the weeks around a new year; each once fresh and once already played.
        for (let day = 0; day < 24; day += 1) {
            clock = Date.UTC(2026, 11, 12 + day, 5 * seed);
            for (const [kind, dateKey] of [['daily', ts.dailyDateKeyUtc(clock)], ['weekly', ts.weeklyWeekKeyUtc(clock)]] as const) {
                const played = ts.normalizeSaveData(ts.recordDailyAttemptStart(save, dateKey, 127));
                for (const profileNow of [save, played]) {
                    const counted = !ts.dailyAttemptUsed(profileNow, dateKey);
                    compareStart(kind, `${at} ${dateKey}`, { kind: 'dailySeed', dateKey, counted }, { kind }, seed, profileNow);
                }
            }
        }
    }
}

// A table's seats: a few matches and misses, credited by both.
for (const seed of seeds) {
    let run = withSeed(seed, () => ts.createRunStartPlan({ request: { kind: 'passAndPlay', seats: 3 }, saveData: fresh, settings: fresh.settings }))!.run;
    run = ts.finishMemorizePhase(run);
    for (let turn = 0; turn < 6 && run.status === 'playing'; turn += 1) {
        const hidden = run.board!.tiles.filter((tile) => tile.state === 'hidden');
        const first = hidden[0]!;
        const wantsMatch = turn % 3 !== 1;
        const second = hidden.find((tile) => tile.id !== first.id && (tile.pairKey === first.pairKey) === wantsMatch);
        if (!second) break;
        run = ts.flipTile(ts.flipTile(run, first.id), second.id);
        if (run.status !== 'resolving') break;
        const resolution = ts.resolveBoardTurnThroughGameplayCore(run, []);
        const event = [...resolution.events].reverse().find((item) => item.type === 'board.turn_resolved') ?? null;
        const next = { ...resolution.run, passAndPlay: ts.projectPassAndPlayTurn(run.passAndPlay, event as never) };
        judge('seats', `seed ${seed} turn ${turn}`, JSON.parse(md.creditTurn(JSON.stringify(strip(resolution.run)), JSON.stringify(resolution.events))) as { ok?: Json }, strip(next));
        run = next;
    }
}

console.log(JSON.stringify({ seeds: seeds.length, tally, differences: Object.fromEntries(differences) }, null, 1));
process.exitCode = red === (differences.size === 0) ? 1 : 0;
