/**
 * What a run writes into the profile, on both cores (`docs/rust-rewrite/PLAN.md`, section 2.6): the soak plays, and after
 * every step the TypeScript controller the game uses (`runResolutionController.ts`, `applyResolvedRun`) and md-platform's
 * `record_step` each fold it into the same save. Compared: the save, the run (its summary at the end) and what unlocked.
 * One profile lives through all of a player's seeds, so unlocks, records and the history build up as a player's do.
 *
 * Besides the soak's own runs, each run's end is asked again dressed as the ones it seldom reaches: the Warden felled at a
 * Depth, Endless, a challenge, a practice run, a shared table, a test-pace run, an achievement-free one, and the counted
 * attempt of a day and of a week (spent first, then ended, then ended again).
 *
 * The gameplay journals reach the summary from the run (one end carries some, a damaged entry among them); the entry that
 * closing a debug reveal adds is left out, since md-app has no debug reveal.
 *
 * Usage: tsx rust/parity/progress-dual.mts [--players=careful,...] [--seeds=1-6] [--floors=1000] [--pkg=<wasm package>] [--red]
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { RunState, SaveData } from '../../src/shared/contracts';
import { SOAK_PLAYERS, soakRun } from '../../src/shared/run-soak';
import { dailyDateKeyUtc, recordDailyAttemptStart, weeklyWeekKeyUtc } from '../../src/shared/daily-seed';
import { createGameplayPeekCommand } from '../../src/shared/gameplay-core-contracts';
import { createPassAndPlayState } from '../../src/shared/pass-and-play-rules';
import { createDefaultSaveData, normalizeSaveData } from '../../src/shared/save-data';
import { arg, field, firstDifference, range } from './compare';
import { type Json, type State, strip } from './soak-actions';

const here = dirname(fileURLToPath(import.meta.url));
// The controller also plays sounds and logs; neither has anything to do here.
console.info = () => undefined;
const NOW = Date.UTC(2026, 11, 23, 10, 20, 30, 456);
let now = NOW;
Date.now = () => now;
const RealDate = Date;
globalThis.Date = class extends RealDate {
    constructor(...args: unknown[]) {
        super(...((args.length > 0 ? args : [now]) as [number]));
    }
} as DateConstructor;
globalThis.Date.now = () => now;

/*
 * The controller is renderer code: Vite globs and sounds come with it. It is bundled as it is, with only the sound module
 * replaced by functions that do nothing.
 */
const bundle = join(here, '..', 'target', 'progress-dual', 'controller.cjs');
await build({
    stdin: {
        contents: `export { createRunResolutionController } from './src/renderer/store/runResolutionController';
            export { replayRecordSessionId } from './src/renderer/store/replayRecordHooks';`,
        resolveDir: join(here, '..', '..'), loader: 'ts'
    },
    bundle: true, format: 'cjs', platform: 'node', outfile: bundle, logLevel: 'error', define: { 'import.meta.env': '{}' },
    plugins: [{
        name: 'silent',
        setup: (setup) => {
            setup.onResolve({ filter: /audio\/gameSfx$/ }, () => ({ path: 'silent', namespace: 'silent' }));
            setup.onLoad({ filter: /.*/, namespace: 'silent' }, () => ({
                contents: ['playDeepGameSfx', 'playFloorClearSfx', 'playMatchPayoffSfx', 'playResolveSfx', 'resumeAudioContext']
                    .map((name) => `export const ${name} = () => undefined;`).join('\n'),
                loader: 'js'
            }));
        }
    }]
});
const { createRunResolutionController, replayRecordSessionId } = createRequire(import.meta.url)(bundle) as
    typeof import('../../src/renderer/store/runResolutionController') & typeof import('../../src/renderer/store/replayRecordHooks');

type MdWasm = { recordStep(save: string, before: string | undefined, run: string, moment: string): string };
type Answer = { ok?: { save: Json; run: State; unlocked: Json }; refused?: string; error?: string };
const md = createRequire(import.meta.url)(join(arg('pkg', join(here, '..', 'target', 'wasm', 'pkg')), 'md_wasm.js')) as MdWasm;
const plain = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json;

const players = arg('players', Object.keys(SOAK_PLAYERS).join(',')).split(',') as Array<keyof typeof SOAK_PLAYERS>;
const seeds = range(arg('seeds', '1-6'));
const floors = Number(arg('floors', '1000'));
/** `--red`: md-platform is handed a run with one number changed, and the comparison must notice. */
const red = process.argv.includes('--red');
const tally = { runs: 0, steps: 0, ends: 0, matched: 0, differed: 0, refused: 0 };
const unlockedSeen = new Set<string>();
const differences = new Map<string, { count: number; example: string }>();

/** Both cores record one step; answers the save TypeScript came to. */
const step = (save: SaveData, before: RunState | null, played: RunState, where: string): SaveData => {
    const after = played;
    let patch: { run?: RunState | null; saveData?: SaveData; newlyUnlockedAchievements?: string[] } = {};
    createRunResolutionController({
        getSfxGain: () => 0,
        getState: () => ({ run: before, runStartSaveData: null, saveData: save }),
        persistSaveData: async (data) => data,
        persistSaveDataThenUnlockAchievements: async () => ({ failures: [] }),
        runSurfaceReset: {},
        setState: (next) => {
            patch = { ...patch, ...next };
        }
    }).applyResolvedRun(after);
    tally.steps += 1;
    if (after.status === 'gameOver') tally.ends += 1;
    patch.newlyUnlockedAchievements?.forEach((id) => unlockedSeen.add(id));
    const moment = { nowMs: now, nowIso: new Date(now).toISOString(), session: replayRecordSessionId(), assisted: false };
    const answer = JSON.parse(md.recordStep(JSON.stringify(save), before?.status, JSON.stringify(red ? { ...after, biggestChunkPairs: 77 } : after), JSON.stringify(moment))) as Answer;
    const note = (key: string, example: string) => {
        const entry = differences.get(key) ?? { count: 0, example };
        entry.count += 1;
        differences.set(key, entry);
    };
    if (!answer.ok) {
        tally.refused += 1;
        note(`refused ${answer.refused ?? answer.error}`, where);
    } else {
        const ts = { save: plain(patch.saveData) as State, run: strip(patch.run!) as State, unlocked: plain(patch.newlyUnlockedAchievements ?? []) };
        // Closing a debug reveal adds to the journal on the TypeScript side.
        if (after.debugPeekActive) for (const summary of [ts.save.lastRunSummary, ts.run.lastRunSummary, (answer.ok.save as State).lastRunSummary, answer.ok.run.lastRunSummary] as Array<State | null | undefined>) {
            delete summary?.gameplayCommandJournal;
            delete summary?.gameplayEventJournal;
        }
        answer.ok.run = strip(answer.ok.run as unknown as RunState);
        const found = firstDifference(answer.ok as unknown as Json, ts as unknown as Json, '');
        if (found) {
            tally.differed += 1;
            note(field(found), `${where}: ${found}`);
        } else tally.matched += 1;
    }
    return patch.saveData!;
};

/** A run's end dressed as others. */
const dressed = (run: RunState, day: string, week: string): Array<[string, RunState]> => {
    const won = { ...run, status: 'gameOver', runEndReason: 'warden_cleared', wardenOutcome: 'cleared' } as RunState;
    return [
        ['won', won],
        ['won at Depth 7', { ...won, depth: 7 } as RunState],
        ['won in Endless, a floor cleared', { ...won, status: 'levelComplete', endless: true, depth: 20 } as RunState],
        ['won, a challenge', { ...won, challengeId: 'last_reserve', depth: 3, startingKit: 'spare' } as RunState],
        ['won, a kit', { ...won, startingKit: 'sapper' } as RunState],
        ['practice', { ...run, practiceMode: true } as RunState],
        ['no achievements', { ...run, achievementsEnabled: false } as RunState],
        ['test pace', { ...won, descentPace: 'fast' } as RunState],
        ['scholar vow', { ...run, activeContract: { noShuffle: true, maxMismatches: null } } as unknown as RunState],
        ['a debug reveal on', { ...run, debugPeekActive: true } as RunState],
        ['quit', { ...run, runEndReason: null } as unknown as RunState],
        ['with journals', {
            ...run,
            gameplayCommandJournal: [createGameplayPeekCommand('one', 'a'), { commandId: 'no type' }, createGameplayPeekCommand('two', 'b')],
            gameplayEventJournal: [{
                schemaVersion: 1, eventId: 'one:0', commandId: 'one', sequence: 0, source: { kind: 'system', id: 'journal-test' },
                type: 'feedback.requested', cue: 'journal.test', message: 'Event', tone: 'information'
            }, { nonsense: true }]
        } as unknown as RunState],
        ['a shared table', { ...won, passAndPlay: createPassAndPlayState(3), runEndReason: 'pass_and_play_final_floor' } as RunState],
        ['a day played again', { ...run, dailySeed: { dateKey: day, counted: false } } as RunState],
        ['the week, a floor cleared', { ...run, status: 'levelComplete', dailySeed: { dateKey: week, counted: true } } as RunState],
        ['the day, a floor cleared', { ...run, status: 'levelComplete', dailySeed: { dateKey: day, counted: true } } as RunState],
        ['the day', { ...run, dailySeed: { dateKey: day, counted: true } } as RunState],
        ['the day, ended twice', { ...won, dailySeed: { dateKey: day, counted: true } } as RunState],
        ['the week, won at Depth 9', { ...won, depth: 9, dailySeed: { dateKey: week, counted: true } } as RunState]
    ];
};

for (const player of players) {
    let save = createDefaultSaveData();
    for (const seed of seeds) {
        let last: RunState | null = null;
        let at = 0;
        soakRun({
            seed, player: SOAK_PLAYERS[player], playerName: player, maxFloors: floors,
            observe: (before, after, label) => {
                now += 1777;
                save = step(save, before, after, `${player}-${seed} step ${at++} (${label})`);
                last = after;
            }
        });
        tally.runs += 1;
        if (!last) continue;
        const end = { ...(last as RunState), status: 'gameOver' } as RunState;
        if ((last as RunState).status !== 'gameOver') save = step(save, last, end, `${player}-${seed} end`);
        // Another day and another week for every seed.
        const later = NOW + seed * 7 * 86_400_000;
        const [day, week] = [dailyDateKeyUtc(later), weeklyWeekKeyUtc(later)];
        for (const key of [day, week]) save = normalizeSaveData(recordDailyAttemptStart(save, key, end.runRulesVersion));
        for (const [name, run] of dressed(end, day, week)) save = step(save, last, run, `${player}-${seed} ${name}`);
    }
}

console.log(JSON.stringify({ players, seeds: seeds.length, ...tally, achievementsSeen: unlockedSeen.size, dailyAchievements: [...unlockedSeen].filter((id) => id.startsWith('ACH_DAILY')), differences: Object.fromEntries(differences) }, null, 1));
const same = tally.steps > 0 && tally.differed + tally.refused === 0;
process.exitCode = red === same ? 1 : 0;
