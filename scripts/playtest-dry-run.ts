/**
 * A dry run of the ST-8 playtest pipeline (`docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`), so the tally can be
 * exercised before any real tester has played. Run: yarn playtest:dry-run [--players=12] [--seed=1] [--out=<dir>]
 *
 * Each simulated tester plays two to four whole normal-pace runs with a soak player (`src/shared/run-soak.ts`:
 * careful, average or sloppy) on seeds of its own. Every run end is recorded the way the game records it
 * (`runResolutionController.ts`): the game-over summary, `runsFinished` counted, a replay-record end and the playtest
 * run record at one instant; every next run's start marks that end (`useAppStore.ts`, `recordReplayRunStart`). The
 * tester's report is `buildPlaytestReport` on that save, written as `<player>.report.txt` exactly as the game's Copy
 * button gives it. Beside it, `<player>.sheet.json` (`scripts/playtest-sheet.ts`) holds made-up answers drawn from
 * the same runs: R4 predictions at the first two stops, R6 answers after floors of the report's runs, R8 ratings per
 * relic held and usually an ST-8 answer. Every sheet says it is a dry run.
 *
 * Deterministic: the same `--seed` and `--players` write the same bytes.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { RelicId, RunState, SaveData } from '../src/shared/contracts';
import { buildPlaytestReport, buildPlaytestRunRecord, type PlaytestReport } from '../src/shared/playtest-report';
import { appendPlaytestRun } from '../src/shared/playtest-run-log';
import { recordReplayRunEnd, recordReplayRunStart } from '../src/shared/replay-record';
import { createMulberry32, hashStringToSeed, pickRngIndex } from '../src/shared/rng';
import { heldRelicIds } from '../src/shared/run-relic-rules';
import { SOAK_PLAYERS, soakRun, type SoakRunReport } from '../src/shared/run-soak';
import { createValidatedGameOverRunSummary } from '../src/shared/run-summary-rules';
import { createDefaultSaveData, mergeRunsFinished, normalizeSaveData } from '../src/shared/save-data';
import type { PlaytestSheet, PredictionScore } from './playtest-sheet';

export const DRY_RUN_NOTE = 'DRY RUN - simulated, not a real player';
export const DEFAULT_DRY_RUN_OUT = '.playtest-dry-run';
/** The sessions' clock starts here, so the reports' instants are the same on every machine. */
const DRY_RUN_EPOCH_MS = Date.UTC(2026, 11, 4, 9, 0, 0);
const SOAK_KINDS = ['careful', 'average', 'sloppy'] as const;
/** High enough that a run ends the way a player's does (out of misses, or past the Warden), not on a cap. */
const MAX_FLOORS = 90;
const MAX_ACTIONS = 200_000;

export interface DryRunOptions {
    players?: number;
    seed?: number;
    outDir?: string;
}

export interface DryRunPlayer {
    player: string;
    soakPlayer: (typeof SOAK_KINDS)[number];
    /** Soak runs that stopped on a cap before game over, so were not recorded and replaced by the next seed. */
    skippedRuns: number;
    report: PlaytestReport;
    sheet: PlaytestSheet;
}

type Roll = () => number;

const between = (roll: Roll, low: number, high: number): number => low + pickRngIndex(roll, high - low + 1);
const chance = (roll: Roll, p: number): boolean => roll() < p;
const pickOf = <T>(roll: Roll, items: readonly T[]): T => items[pickRngIndex(roll, items.length)]!;

/** The save with one more field set in `playerStats`, the way `replayRecordHooks.ts` writes it. */
const withStats = (save: SaveData, patch: Partial<NonNullable<SaveData['playerStats']>>): SaveData => ({
    ...save,
    playerStats: {
        bestFloorNoPowers: save.playerStats?.bestFloorNoPowers ?? 0,
        encorePairKeysLastRun: save.playerStats?.encorePairKeysLastRun ?? [],
        ...save.playerStats,
        ...patch
    }
});

/** One whole run by the soak player, and the run as it stood when it ended. */
const playWholeRun = (seed: number, kind: (typeof SOAK_KINDS)[number], playerName: string): { report: SoakRunReport; run: RunState } => {
    // Widened by hand: the callback assigns it, which control-flow narrowing does not see.
    let last = null as RunState | null;
    const report = soakRun({
        seed,
        player: SOAK_PLAYERS[kind],
        playerName,
        maxFloors: MAX_FLOORS,
        maxActions: MAX_ACTIONS,
        observe: (_before, next) => {
            last = next;
        }
    });
    if (last === null) throw new Error(`dry run: seed ${seed} took no action`);
    return { report, run: last };
};

/**
 * A run the game would record: one that reached game over. A soak run stopped by its own cap never reached the
 * results screen, so it is not recorded (the game records nothing for it either); the tester plays the next seed.
 */
const playRecordedRun = (
    seedKey: string,
    kind: (typeof SOAK_KINDS)[number],
    playerName: string
): { report: SoakRunReport; run: RunState; skipped: number } => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
        const played = playWholeRun(hashStringToSeed(`${seedKey}:${attempt}`), kind, playerName);
        if (played.run.status === 'gameOver' && String(played.run.runEndReason) === played.report.ended) return { ...played, skipped: attempt };
    }
    throw new Error(`dry run: no run of ${seedKey} reached game over`);
};

/** R4's score for one prediction: most first readings right, as the bar hopes, with a player's own skew. */
const predictionScore = (roll: Roll, skill: number): PredictionScore => {
    const r = roll();
    return r < skill ? 'right' : r < skill + (1 - skill) * 0.6 ? 'half' : 'wrong';
};

const rating = (roll: Roll, centre: number): number => Math.min(5, Math.max(1, centre + between(roll, -1, 1)));

const simulatePlayer = (index: number, seed: number): DryRunPlayer => {
    const player = `P${String(index + 1).padStart(2, '0')}`;
    const roll = createMulberry32(hashStringToSeed(`playtest-dry-run:${seed}:${player}`));
    const soakPlayer = pickOf(roll, SOAK_KINDS);
    const runCount = between(roll, 2, 4);
    let session = 1;
    const sessionId = (): string => `dry-${seed}-${player}-s${session}`;
    let nowMs = DRY_RUN_EPOCH_MS + index * 3 * 60 * 60 * 1000;
    let save: SaveData = createDefaultSaveData();
    const runs: { report: SoakRunReport; run: RunState }[] = [];
    let skippedRuns = 0;

    for (let r = 0; r < runCount; r += 1) {
        const played = playRecordedRun(`playtest-dry-run-run:${seed}:${player}:${r}`, soakPlayer, player);
        skippedRuns += played.skipped;
        runs.push(played);
        // How long the run took at the table: a few seconds a turn and a breath between floors.
        nowMs += (played.report.turns * between(roll, 3, 6) + played.report.floorsCleared * between(roll, 10, 25)) * 1000;
        // The game's run end (`runResolutionController.ts`): the validated summary, then the counted records at one instant.
        const ended = createValidatedGameOverRunSummary(played.run, []);
        save = mergeRunsFinished(save);
        const endedAtMs = nowMs;
        save = withStats(save, { replayRecord: recordReplayRunEnd(save.playerStats?.replayRecord, { nowMs: endedAtMs, sessionId: sessionId() }) });
        save = withStats(save, { playtestRuns: appendPlaytestRun(save.playerStats?.playtestRuns, buildPlaytestRunRecord(ended, endedAtMs)) });

        // Does another run start? Between two played runs it always does; after the last, sometimes (one not finished).
        const isLast = r === runCount - 1;
        if (isLast && !chance(roll, 0.5)) break;
        const mode = isLast ? 'results' : pickOf(roll, ['results', 'results', 'results', 'menu', 'later'] as const);
        if (mode === 'results') nowMs += between(roll, 4, 110) * 1000;
        else if (mode === 'menu') nowMs += between(roll, 30, 540) * 1000;
        else {
            nowMs += between(roll, 2, 30) * 60 * 60 * 1000;
            session += 1;
        }
        save = withStats(save, {
            replayRecord: recordReplayRunStart(save.playerStats?.replayRecord, { nowMs, sessionId: sessionId(), fromResults: mode === 'results' })
        });
    }

    // The facilitator copies the report from the save as a reload would read it.
    const report = buildPlaytestReport(normalizeSaveData(save), { nowMs: nowMs + 5 * 60 * 1000 });
    return { player, soakPlayer, skippedRuns, report, sheet: buildSheet(player, roll, runs, report) };
};

const buildSheet = (player: string, roll: Roll, runs: readonly { report: SoakRunReport; run: RunState }[], report: PlaytestReport): PlaytestSheet => {
    const skill = 0.55 + roll() * 0.4;
    const noticeRate = 0.5 + roll() * 0.45;
    const sheet: PlaytestSheet = {
        player,
        roguelite: pickOf(roll, ['none', 'some', 'some', 'lots'] as const),
        build: pickOf(roll, ['web', 'web', 'desktop'] as const),
        notes: DRY_RUN_NOTE
    };

    // R4: every relic on the shelf at the session's first two stops, asked once each.
    const r4: NonNullable<PlaytestSheet['r4']> = [];
    const asked = new Set<RelicId>();
    let stopNumber = 0;
    for (const { report: soak } of runs) {
        for (const stop of soak.stops) {
            if (stopNumber >= 2) break;
            stopNumber += 1;
            for (const relic of stop.shelf) {
                if (asked.has(relic)) continue;
                asked.add(relic);
                r4.push({ stop: stopNumber, relic, score: predictionScore(roll, skill) });
            }
        }
    }
    if (r4.length > 0) sheet.r4 = r4;

    // R6: after floors of the report's runs on which a held relic fired (and now and then a quiet one), what was named.
    const r6: NonNullable<PlaytestSheet['r6']> = [];
    for (const run of report.data.runs) {
        const held = run.relics.map((relic) => relic.id);
        const triggerFloors = [...new Set(run.triggers.map((row) => row.floor))].sort((a, b) => a - b);
        // Up to five of them, drawn across the whole run rather than the first five.
        const candidates = triggerFloors.filter(() => chance(roll, 0.6));
        const asks: number[] = [];
        while (asks.length < 5 && candidates.length > 0) asks.push(candidates.splice(pickRngIndex(roll, candidates.length), 1)[0]!);
        const quiet = Array.from({ length: run.floorsReached }, (_unused, i) => i + 1).filter((floor) => !triggerFloors.includes(floor));
        if (quiet.length > 0 && held.length > 0 && chance(roll, 0.4)) asks.push(pickOf(roll, quiet));
        for (const floor of asks.sort((a, b) => a - b)) {
            const fired = [...new Set(run.triggers.filter((row) => row.floor === floor).map((row) => row.id))];
            const named = fired.filter(() => chance(roll, noticeRate));
            const silent = held.filter((id) => !fired.includes(id));
            if (silent.length > 0 && chance(roll, 0.12)) named.push(pickOf(roll, silent));
            r6.push({ run: run.n, floor, named });
        }
    }
    if (r6.length > 0) sheet.r6 = r6;

    // R8: each relic held in any run, rated once.
    const heldEver = [...new Set(runs.flatMap(({ run }) => heldRelicIds(run)))];
    if (heldEver.length > 0) {
        sheet.r8 = heldEver.map((relic) => {
            const centre = between(roll, 2, 4);
            return { relic, fun: rating(roll, centre), power: rating(roll, between(roll, 2, 4)) };
        });
    }

    // ST-8: most players name a relic they built around; a few name none.
    if (chance(roll, 0.85)) {
        sheet.st8 = heldEver.length > 0 && chance(roll, 0.85) ? { relic: pickOf(roll, heldEver), why: 'simulated answer' } : { relic: null, why: 'simulated answer' };
    }
    return sheet;
};

/** Writes the folder and returns what it wrote. */
export const generatePlaytestDryRun = ({ players = 12, seed = 1, outDir = DEFAULT_DRY_RUN_OUT }: DryRunOptions = {}): DryRunPlayer[] => {
    mkdirSync(outDir, { recursive: true });
    const result = Array.from({ length: players }, (_unused, index) => simulatePlayer(index, seed));
    for (const entry of result) {
        writeFileSync(join(outDir, `${entry.player}.report.txt`), entry.report.text);
        writeFileSync(join(outDir, `${entry.player}.sheet.json`), `${JSON.stringify(entry.sheet, null, 2)}\n`);
    }
    return result;
};

const main = (): void => {
    const argv = process.argv.slice(2);
    const arg = (name: string): string | undefined => argv.find((entry) => entry.startsWith(`--${name}=`))?.slice(name.length + 3);
    const intArg = (name: string, fallback: number): number => {
        const value = Number.parseInt(arg(name) ?? '', 10);
        return Number.isFinite(value) && value > 0 ? value : fallback;
    };
    const outDir = arg('out') ?? DEFAULT_DRY_RUN_OUT;
    const written = generatePlaytestDryRun({ players: intArg('players', 12), seed: intArg('seed', 1), outDir });
    for (const entry of written) {
        const data = entry.report.data;
        process.stdout.write(
            `${entry.player} (${entry.soakPlayer}): ${data.runsInReport} runs, floors ${data.runs.map((run) => run.floorsReached).join('/')}, ` +
                `${data.runs.reduce((sum, run) => sum + run.triggers.length, 0)} trigger rows, replays ${data.replay.runsStartedAgain} of ${data.replay.runsEnded}` +
                `${entry.skippedRuns > 0 ? `, ${entry.skippedRuns} capped soak runs replaced` : ''}\n`
        );
    }
    process.stdout.write(`Wrote ${written.length * 2} files to ${resolve(outDir)} (${DRY_RUN_NOTE}).\n`);
};

if (process.argv[1] && resolve(process.argv[1]).endsWith(resolve('scripts/playtest-dry-run.ts'))) {
    main();
}
