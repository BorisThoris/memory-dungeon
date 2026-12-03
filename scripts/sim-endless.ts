/**
 * REF-098: Fast, deterministic endless schedule sampler (mutator / floor-tag counts).
 * Run: yarn sim:endless [--floors=10000] [--seed=42]
 */
import { SPIRAL_DESCENT_FLOORS } from '../src/shared/spiral-rules';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    FLOOR_ARCHETYPE_IDS,
    GAME_RULES_VERSION,
    MUTATOR_IDS,
    type BoardState,
    type FindableKind,
    type FloorTag
} from '../src/shared/contracts';
import { BALANCE_SIMULATION_TILE_TRAIT_KINDS } from '../src/shared/balance-simulation';
import { getFindableSpawnWeightRows } from '../src/shared/findables';
import { DESCENT_ACTS, DESCENT_FLOOR_COUNT, pickFloorScheduleEntry } from '../src/shared/floor-mutator-schedule';

// And the Spiral's floors (DGE-021), which also stand past 36.
const ACT_BOSS_FLOORS = [...DESCENT_ACTS.flatMap((act) => (act.bossFloor ? [act.bossFloor] : [])), ...SPIRAL_DESCENT_FLOORS];
import { buildBoard } from '../src/shared/board-generation';
import { dealLayers } from '../src/shared/board-layers-rules';
import { inspectBoardFairness } from '../src/shared/board-inspection';
import { solveRunThroughGameplayCoreWithTrace } from '../src/shared/gameplay-core-playthrough-solver';
import { createGeneratedBoardSolverRun } from '../src/shared/softlock-generator-contract';
import {
    countTraitComboOpportunityPairs,
    getBoardTraitInteractionPreviewLines,
    hasTraitBoardPowerInteractionOpportunity,
    hasTraitRewardInteractionFloor,
    hasTraitSwapSetupOpportunity
} from '../src/shared/tile-trait-rules';
import { readFlooredNumericCliArg, readPositiveFlooredNumericCliArg } from './seed-sweep-options';
import { measureSharded, readShardMode } from './gate-shard';

export interface EndlessSimulationCsvInput {
    floors: number;
    runSeed: number;
    rulesVersion?: number;
    /** Deep floors built, inspected and played past `floors` (`DEEP_SAMPLE_FLOORS` from the CLI). */
    deepFloors?: readonly number[];
}

export interface EndlessSimulationCliOptions {
    floors: number;
    runSeed: number;
    summaryMode: boolean;
    checkMode: boolean;
    deepFloors: number[];
    out?: string;
}

export interface EndlessSimulationHealthReport {
    ok: boolean;
    issues: string[];
    metrics: {
        deadTraitFloors: number;
        fairnessIssueCodes: string[];
        fairnessIssueFloors: number;
        fairnessIssueTypes: number;
        findableTotal: number;
        playableCheckedFloors: number;
        coreReplayCheckedFloors: number;
        playableFailureDetails: string[];
        playableIssueFloors: number;
        playableIssueReasons: string[];
        mechanicsUnderPlayed: string[];
        mechanicTopUps: number;
        deepFloorsChecked: number;
        deepFloorFailures: string[];
        rewardKinds: number;
        traitBoardPowerInteractionFloorShare: number;
        traitMatchRouteFloorShare: number;
        routeKinds: number;
        traitFloorShare: number;
        traitInteractionLines: number;
        traitRewardFloorShare: number;
        traitSwapSetupFloorShare: number;
    };
}

type EndlessSimulationHealthMetrics = EndlessSimulationHealthReport['metrics'];

const emptyFindableKindCounts = (): Record<FindableKind, number> => ({
    score_glint: 0, meteor_shard: 0, curio: 0
});

/*
 * Which floors get played, not just inspected: every early floor, every boss floor and every third
 * floor after that, played through the command path. Late boards grow to thousands of pairs
 * (`LATE_PAIRS_MAX`, 2026-10-05) and playing one through the solver took minutes, so the
 * thousand-floor gate never finished; a board past `PLAYED_PAIRS_MAX` is inspected (every floor
 * still is) and played only on a boss floor. Past floor 250 a board is already at the cap and
 * building one is itself minutes of work, so the gates run this to floor 200 (package.json
 * `gate:sim-health`, 2026-10-08): every board shape the curve deals, at a depth that finishes.
 */
export const PLAYED_PAIRS_MAX = 512;
const shouldCheckPlayableBoard = (board: BoardState): boolean =>
    board.pairCount <= PLAYED_PAIRS_MAX && (board.level <= 24 || board.level % 3 === 0 || board.floorTag === 'boss');

/*
 * Every mechanic played at least twice (2026-10-08, the owner: "make sure we check every mechanic
 * at least 2 times ... maybe introduce seeding"). The run's own floors played half the mutators and
 * archetypes exactly twice, by luck of one seed's schedule. Now each mutator, archetype, floor tag,
 * card trait and pickup kind counts the floors it was played on, and one that falls short is topped
 * up from the next seeds: the first small floor of seed+1, seed+2, ... that deals it is built and
 * played. The top-ups are named in the report, and a mechanic no seed deals fails the check.
 */
export const MIN_PLAYS_PER_MECHANIC = 2;
export const COVERAGE_TOP_UP_SEEDS = 64;
export const COVERAGE_TOP_UP_FLOORS = 36;
const FLOOR_TAGS: readonly FloorTag[] = ['normal', 'breather', 'boss'];

export const endlessMechanicKeys = (): string[] => [
    ...MUTATOR_IDS.map((id) => `mutator:${id}`),
    ...FLOOR_ARCHETYPE_IDS.map((id) => `archetype:${id}`),
    ...FLOOR_TAGS.map((tag) => `floorTag:${tag}`),
    ...BALANCE_SIMULATION_TILE_TRAIT_KINDS.map((kind) => `trait:${kind}`),
    ...getFindableSpawnWeightRows().map((row) => `findable:${row.id}`)
];

const boardMechanicKeys = (board: BoardState, mutators: readonly string[], floorArchetypeId: string | null | undefined): string[] => {
    const keys = new Set<string>([...mutators.map((id) => `mutator:${id}`), `floorTag:${board.floorTag ?? 'normal'}`]);
    if (floorArchetypeId) keys.add(`archetype:${floorArchetypeId}`);
    for (const tile of board.tiles) {
        if (tile.tileTraitKind) keys.add(`trait:${tile.tileTraitKind}`);
        if (tile.findableKind) keys.add(`findable:${tile.findableKind}`);
    }
    return [...keys];
};

/*
 * Cherry-picked deep floors (2026-10-08). Past floor 200 the pair curve reaches the 4096 cap, and a
 * thousand floors of it never finish. The deep sample instead builds one floor at each size the late
 * curve deals (768, 1086, 1536, 2438 and 4096 pairs at seed 42001) and inspects it for fairness.
 * A board up to `DEEP_FULL_CLEAR_PAIRS` is played to the clear; a larger one is played for
 * `DEEP_CAPPED_TURNS` turns through the same command path, which must reject nothing, break no
 * invariant, replay identically and lose no run: the rules that differ on a big board (streaming,
 * the cap, a meteor's reach) all act in the first turns, and a full clear of 4096 pairs is minutes.
 */
export const DEEP_SAMPLE_FLOORS: readonly number[] = [210, 225, 240, 260, 300];
export const DEEP_FULL_CLEAR_PAIRS = 1100;
export const DEEP_CAPPED_TURNS = 80;

interface PlayedFloorReport {
    ok: boolean;
    detail: string;
}

const playFloor = (board: BoardState, runSeed: number, rulesVersion: number, maxTurns: number, capped: boolean): PlayedFloorReport => {
    const trace = solveRunThroughGameplayCoreWithTrace(createGeneratedBoardSolverRun(board, runSeed, rulesVersion), maxTurns);
    const cleared = trace.run.status === 'levelComplete';
    const cappedClean = capped && trace.run.status === 'playing' && trace.stopReason === 'turn_guard';
    const ok =
        (cleared || cappedClean) &&
        trace.replayVerified &&
        trace.replayDeterministic &&
        trace.rejectedCommandIds.length === 0 &&
        trace.invariantViolations.length === 0;
    return {
        ok,
        detail: [
            `status=${trace.run.status}`,
            `reason=${trace.stopReason}`,
            `turns=${trace.turns}`,
            `matched=${trace.run.board?.matchedPairs ?? 0}`,
            `rejected=${trace.rejectedCommandIds.length}`,
            `invariants=${trace.invariantViolations.length}`,
            `replay=${trace.replayVerified && trace.replayDeterministic ? 'ok' : 'diverged'}`
        ].join('|')
    };
};

const buildScheduledBoard = (runSeed: number, rulesVersion: number, level: number) => {
    const entry = pickFloorScheduleEntry(runSeed, rulesVersion, level, 'endless');
    const board = buildBoard(level, {
        runSeed,
        runRulesVersion: rulesVersion,
        activeMutators: entry.mutators,
        floorTag: entry.floorTag,
        floorArchetypeId: entry.floorArchetypeId,
        featuredObjectiveId: entry.featuredObjectiveId,
        cycleFloor: entry.cycleFloor,
        gameMode: 'endless'
    });
    return { entry, board };
};

/**
 * What one scheduled floor of the run contributes to the report. Floors are independent of each
 * other (each is built from the seed and its level), so the gate measures them in shards
 * (`gate-shard.ts`) and `buildEndlessSimulationCsv` folds them back in floor order.
 */
export interface EndlessFloorRecord {
    floorTag: string;
    floorArchetypeId: string | null;
    mutators: string[];
    fairnessIssueCodes: string[];
    playable: {
        replayIssue: boolean;
        rejectedCommands: boolean;
        invariantViolations: boolean;
        mechanicKeys: string[];
        failure: { reason: string; detail: string } | null;
    } | null;
    findableKinds: Partial<Record<FindableKind, number>>;
    trait: {
        interactionLines: number;
        matchRoute: boolean;
        swapSetup: boolean;
        reward: boolean;
        boardPower: boolean;
    } | null;
}

/** A scheduled floor (`floor`) or a cherry-picked deep floor's report row (`deep`). */
export type EndlessMeasuredItem = { floor: EndlessFloorRecord } | { deep: string };

const normalizeEndlessInput = ({ floors, runSeed, rulesVersion = GAME_RULES_VERSION, deepFloors = [] }: EndlessSimulationCsvInput) => ({
    safeFloors: Math.max(1, Math.floor(floors)),
    safeRunSeed: Math.floor(runSeed),
    rulesVersion,
    deepFloors
});

const measureEndlessFloor = (safeRunSeed: number, rulesVersion: number, level: number): EndlessFloorRecord => {
    const { mutators, floorTag, floorArchetypeId, featuredObjectiveId, cycleFloor } = pickFloorScheduleEntry(
        safeRunSeed,
        rulesVersion,
        level,
        'endless'
    );
    const board = buildBoard(level, {
        runSeed: safeRunSeed,
        runRulesVersion: rulesVersion,
        activeMutators: mutators,
        floorTag,
        floorArchetypeId,
        featuredObjectiveId,
        cycleFloor,
        gameMode: 'endless'
    });
    const record: EndlessFloorRecord = {
        floorTag,
        floorArchetypeId: floorArchetypeId ?? null,
        mutators: [...mutators],
        fairnessIssueCodes: [...new Set(inspectBoardFairness(board).issues.map((issue) => issue.code))],
        playable: null,
        findableKinds: {},
        trait: null
    };
    if (shouldCheckPlayableBoard(board)) {
        // Solved through the command path rather than direct transitions, so the
        // endless gate exercises the same reducer the game runs and can report
        // whether the command journal replays deterministically.
        // The solver's default of 160 turns was a ceiling for the old pair curve; late boards now
        // hold hundreds of pairs, and a clean clear of n pairs takes about n turns.
        const trace = solveRunThroughGameplayCoreWithTrace(
            createGeneratedBoardSolverRun(board, safeRunSeed, rulesVersion),
            Math.max(160, board.pairCount * 3)
        );
        record.playable = {
            replayIssue: !trace.replayVerified || !trace.replayDeterministic,
            rejectedCommands: trace.rejectedCommandIds.length > 0,
            invariantViolations: trace.invariantViolations.length > 0,
            mechanicKeys: boardMechanicKeys(board, mutators, floorArchetypeId),
            failure:
                trace.run.status === 'levelComplete'
                    ? null
                    : {
                          reason: trace.stopReason,
                          detail: [
                              `floor=${level}`,
                              `reason=${trace.stopReason}`,
                              `status=${trace.run.status}`,
                              `turns=${trace.turns}`,
                              `lastPair=${trace.lastPairKey ?? 'none'}`,
                              `lastTiles=${trace.lastTileIds.join('+') || 'none'}`,
                              `archetype=${floorArchetypeId ?? 'none'}`
                          ].join('|')
                      }
        };
    }
    const seenFindablePairs = new Set<string>();
    const traitPairKeys = new Set<string>();
    for (const tile of board.tiles) {
        if (tile.tileTraitKind) {
            traitPairKeys.add(tile.pairKey);
        }
        if (tile.findableKind && !seenFindablePairs.has(tile.pairKey)) {
            seenFindablePairs.add(tile.pairKey);
            record.findableKinds[tile.findableKind] = (record.findableKinds[tile.findableKind] ?? 0) + 1;
        }
    }
    const traitInteractionLines = getBoardTraitInteractionPreviewLines(board).length;
    const traitComboOpportunityPairs = countTraitComboOpportunityPairs(board);
    const hasSwapSetup = hasTraitSwapSetupOpportunity(board);
    if (traitPairKeys.size > 0) {
        record.trait = {
            interactionLines: traitInteractionLines,
            matchRoute: traitComboOpportunityPairs > 0,
            swapSetup: hasSwapSetup,
            reward: hasTraitRewardInteractionFloor(board),
            boardPower: hasTraitBoardPowerInteractionOpportunity(board, hasSwapSetup)
        };
    }
    return record;
};

const measureDeepFloor = (safeRunSeed: number, rulesVersion: number, level: number): string => {
    const built = buildScheduledBoard(safeRunSeed, rulesVersion, level).board;
    // The lower deck is dealt in the floor transition, not by the schedule: deal it here too, so a
    // Deep floor among the samples (260) plays Layers on a late board (DGE-017).
    const board = dealLayers(built, { runSeed: safeRunSeed, rulesVersion });
    const fairness = inspectBoardFairness(board).issues.map((issue) => issue.code);
    const capped = board.pairCount > DEEP_FULL_CLEAR_PAIRS;
    const played = playFloor(board, safeRunSeed, rulesVersion, capped ? DEEP_CAPPED_TURNS : board.pairCount * 3, capped);
    const ok = played.ok && fairness.length === 0;
    return `deepFloor,floor=${level}|pairs=${board.pairCount}|layers=${board.beneath?.some(Boolean) ? 'yes' : 'no'}|mode=${capped ? `capped${DEEP_CAPPED_TURNS}` : 'clear'}|${played.detail}|fairness=${fairness.join('+') || 'ok'}|${ok ? 'ok' : 'FAIL'},1`;
};

/** How many independently measured items the run has: its floors, then its deep floors. */
export const endlessSimulationItemCount = (input: EndlessSimulationCsvInput): number => {
    const { safeFloors, deepFloors } = normalizeEndlessInput(input);
    return safeFloors + deepFloors.length;
};

/**
 * The order shards deal the items in, costliest first: the deep floors deepest first (a floor-300
 * board is most of a shard on its own), then the floors deepest first, since boards grow with depth.
 */
export const endlessSimulationDealOrder = (input: EndlessSimulationCsvInput): number[] => {
    const { safeFloors, deepFloors } = normalizeEndlessInput(input);
    const deep = deepFloors.map((level, offset) => ({ level, index: safeFloors + offset })).sort((a, b) => b.level - a.level || a.index - b.index);
    return [...deep.map((item) => item.index), ...Array.from({ length: safeFloors }, (_unused, offset) => safeFloors - 1 - offset)];
};

/** Item `index` of the run: floor `index + 1`, or past the floors the deep floors in order. */
export const measureEndlessSimulationItem = (input: EndlessSimulationCsvInput, index: number): EndlessMeasuredItem => {
    const { safeFloors, safeRunSeed, rulesVersion, deepFloors } = normalizeEndlessInput(input);
    return index < safeFloors
        ? { floor: measureEndlessFloor(safeRunSeed, rulesVersion, index + 1) }
        : { deep: measureDeepFloor(safeRunSeed, rulesVersion, deepFloors[index - safeFloors]!) };
};

const measureEndlessSimulation = (input: EndlessSimulationCsvInput): EndlessMeasuredItem[] =>
    Array.from({ length: endlessSimulationItemCount(input) }, (_unused, index) => measureEndlessSimulationItem(input, index));

/** The CSV report; `measured` is every item in order (measured here when not given). */
export const buildEndlessSimulationCsv = (
    input: EndlessSimulationCsvInput,
    measured: readonly EndlessMeasuredItem[] = measureEndlessSimulation(input)
): string => {
    const { safeFloors, safeRunSeed, rulesVersion } = normalizeEndlessInput(input);
    if (measured.length !== endlessSimulationItemCount(input)) {
        throw new Error(`expected ${endlessSimulationItemCount(input)} measured items, got ${measured.length}`);
    }
    const mutatorCounts: Record<string, number> = {};
    const floorTagCounts: Record<string, number> = {};
    const floorArchetypeCounts: Record<string, number> = {};
    const fairnessIssueCounts: Record<string, number> = {};
    const playableIssueCounts: Record<string, number> = {};
    const playableFailureDetails: string[] = [];
    let playableCheckedFloors = 0;
    let coreReplayCheckedFloors = 0;
    let coreReplayIssueFloors = 0;
    let coreReplayRejectedCommandFloors = 0;
    let coreReplayInvariantViolationFloors = 0;
    const traitMetricCounts: Record<string, number> = {
        traitFloors: 0,
        traitInteractionLines: 0,
        traitMatchRouteFloors: 0,
        traitSwapSetupFloors: 0,
        traitRewardFloors: 0,
        traitBoardPowerInteractionFloors: 0,
        deadTraitFloors: 0
    };
    const findableKindCounts = emptyFindableKindCounts();
    const mechanicPlays: Record<string, number> = Object.fromEntries(endlessMechanicKeys().map((key) => [key, 0]));
    const countPlayed = (keys: readonly string[]) => {
        for (const key of keys) mechanicPlays[key] = (mechanicPlays[key] ?? 0) + 1;
    };
    const topUps: string[] = [];
    const deepRows: string[] = [];

    for (let level = 1; level <= safeFloors; level++) {
        const item = measured[level - 1]!;
        if (!('floor' in item)) {
            throw new Error(`measured item ${level - 1} is not floor ${level}`);
        }
        const record = item.floor;
        floorTagCounts[record.floorTag] = (floorTagCounts[record.floorTag] ?? 0) + 1;
        floorArchetypeCounts[record.floorArchetypeId ?? 'none'] = (floorArchetypeCounts[record.floorArchetypeId ?? 'none'] ?? 0) + 1;
        for (const m of record.mutators) {
            mutatorCounts[m] = (mutatorCounts[m] ?? 0) + 1;
        }
        if (record.fairnessIssueCodes.length > 0) {
            fairnessIssueCounts.floorWithIssue = (fairnessIssueCounts.floorWithIssue ?? 0) + 1;
            for (const code of record.fairnessIssueCodes) {
                fairnessIssueCounts[code] = (fairnessIssueCounts[code] ?? 0) + 1;
            }
        }
        if (record.playable) {
            playableCheckedFloors += 1;
            coreReplayCheckedFloors += 1;
            if (record.playable.replayIssue) {
                coreReplayIssueFloors += 1;
            }
            if (record.playable.rejectedCommands) {
                coreReplayRejectedCommandFloors += 1;
            }
            if (record.playable.invariantViolations) {
                coreReplayInvariantViolationFloors += 1;
            }
            countPlayed(record.playable.mechanicKeys);
            if (record.playable.failure) {
                const { reason, detail } = record.playable.failure;
                playableIssueCounts.floorWithIssue = (playableIssueCounts.floorWithIssue ?? 0) + 1;
                playableIssueCounts[reason] = (playableIssueCounts[reason] ?? 0) + 1;
                playableFailureDetails.push(detail);
            }
        }
        for (const [kind, count] of Object.entries(record.findableKinds) as Array<[FindableKind, number]>) {
            findableKindCounts[kind] += count;
        }
        if (record.trait) {
            traitMetricCounts.traitFloors += 1;
            traitMetricCounts.traitInteractionLines += record.trait.interactionLines;
            traitMetricCounts.traitMatchRouteFloors += record.trait.matchRoute ? 1 : 0;
            traitMetricCounts.traitSwapSetupFloors += record.trait.swapSetup ? 1 : 0;
            traitMetricCounts.traitRewardFloors += record.trait.reward ? 1 : 0;
            traitMetricCounts.traitBoardPowerInteractionFloors += record.trait.boardPower ? 1 : 0;
            if (record.trait.interactionLines === 0) {
                traitMetricCounts.deadTraitFloors += 1;
            }
        }
    }

    // Seeded top-up: a mechanic played fewer than twice is dealt again from the next seeds.
    for (const key of Object.keys(mechanicPlays)) {
        for (let offset = 1; offset <= COVERAGE_TOP_UP_SEEDS && (mechanicPlays[key] ?? 0) < MIN_PLAYS_PER_MECHANIC; offset++) {
            const seed = safeRunSeed + offset;
            // The first floors of each seed, and every act boss's floor past them: the Cartographer stands on 40 only
            // (DGE-018), the Warden on 60 (DGE-005).
            for (const level of [...new Set([...Array.from({ length: COVERAGE_TOP_UP_FLOORS }, (_, index) => index + 1), ...ACT_BOSS_FLOORS, DESCENT_FLOOR_COUNT])]) {
                const entry = pickFloorScheduleEntry(seed, rulesVersion, level, 'endless');
                const scheduleKeys = [...entry.mutators.map((id) => `mutator:${id}`), `archetype:${entry.floorArchetypeId}`, `floorTag:${entry.floorTag}`];
                if (!key.startsWith('trait:') && !key.startsWith('findable:') && !scheduleKeys.includes(key)) continue;
                const { board } = buildScheduledBoard(seed, rulesVersion, level);
                if (board.pairCount > PLAYED_PAIRS_MAX) break;
                const keys = boardMechanicKeys(board, entry.mutators, entry.floorArchetypeId);
                if (!keys.includes(key)) continue;
                const played = playFloor(board, seed, rulesVersion, Math.max(160, board.pairCount * 3), false);
                playableCheckedFloors += 1;
                coreReplayCheckedFloors += 1;
                if (!played.ok) {
                    playableIssueCounts.floorWithIssue = (playableIssueCounts.floorWithIssue ?? 0) + 1;
                    playableIssueCounts.topUp = (playableIssueCounts.topUp ?? 0) + 1;
                    playableFailureDetails.push(`seed=${seed}|floor=${level}|${played.detail}|for=${key}`);
                }
                countPlayed(keys);
                topUps.push(`${key}@${seed}:${level}`);
                break;
            }
        }
    }

    // Cherry-picked deep floors, one per late board size, measured after the floors.
    for (const item of measured.slice(safeFloors)) {
        if (!('deep' in item)) {
            throw new Error('a measured item past the floors is not a deep floor');
        }
        deepRows.push(item.deep);
    }

    const lines = [
        'kind,key,count',
        ...Object.entries(floorTagCounts).map(([k, v]) => `floorTag,${k},${v}`),
        ...Object.entries(floorArchetypeCounts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `floorArchetype,${k},${v}`),
        ...Object.entries(mutatorCounts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `mutator,${k},${v}`),
        ...Object.entries(findableKindCounts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `findableKind,${k},${v}`),
        ...Object.entries(traitMetricCounts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `traitMetric,${k},${v}`),
        ...getFindableSpawnWeightRows()
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((row) => `findableTargetWeight,${row.id},${row.weight}`),
        ...Object.entries(fairnessIssueCounts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `fairnessIssue,${k},${v}`),
        `playableMetric,checkedFloors,${playableCheckedFloors}`,
        `coreReplayMetric,checkedFloors,${coreReplayCheckedFloors}`,
        `coreReplayMetric,issueFloors,${coreReplayIssueFloors}`,
        `coreReplayMetric,rejectedCommandFloors,${coreReplayRejectedCommandFloors}`,
        `coreReplayMetric,invariantViolationFloors,${coreReplayInvariantViolationFloors}`,
        ...Object.entries(playableIssueCounts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `playableIssue,${k},${v}`),
        ...playableFailureDetails
            .sort((a, b) => a.localeCompare(b))
            .map((detail) => `playableFailure,${detail},1`),
        ...Object.entries(mechanicPlays)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `mechanicPlayed,${k},${v}`),
        ...topUps.map((topUp) => `mechanicTopUp,${topUp},1`),
        ...deepRows
    ];

    return lines.join('\n') + '\n';
};

const parseCsvCounts = (csv: string): Record<string, Record<string, number>> => {
    const counts: Record<string, Record<string, number>> = {};
    for (const line of csv.trim().split('\n').slice(1)) {
        const [kind, key, count] = line.split(',');
        counts[kind] ??= {};
        counts[kind][key] = Number(count);
    }
    return counts;
};

const sumCounts = (counts: Record<string, number> | undefined): number =>
    Object.values(counts ?? {}).reduce((sum, value) => sum + value, 0);

const readEndlessSimulationMetrics = (
    input: EndlessSimulationCsvInput,
    measured?: readonly EndlessMeasuredItem[]
): EndlessSimulationHealthMetrics => {
    const csv = buildEndlessSimulationCsv(input, measured);
    const counts = parseCsvCounts(csv);
    const floors = Math.max(1, Math.floor(input.floors));
    const routeKinds = Object.keys(counts.floorArchetype ?? {}).filter((key) => key !== 'none').length;
    const fairnessIssueCodes = Object.keys(counts.fairnessIssue ?? {})
        .filter((key) => key !== 'floorWithIssue')
        .sort((a, b) => a.localeCompare(b));
    const fairnessIssueTypes = fairnessIssueCodes.length;
    const findableTotal = sumCounts(counts.findableKind);
    const playableIssueReasons = Object.keys(counts.playableIssue ?? {})
        .filter((key) => key !== 'floorWithIssue')
        .sort((a, b) => a.localeCompare(b));
    const playableFailureDetails = Object.keys(counts.playableFailure ?? {}).sort((a, b) => a.localeCompare(b));
    const mechanicsUnderPlayed = Object.entries(counts.mechanicPlayed ?? {})
        .filter(([, plays]) => plays < MIN_PLAYS_PER_MECHANIC)
        .map(([key, plays]) => `${key} (${plays})`)
        .sort((a, b) => a.localeCompare(b));
    const deepKeys = Object.keys(counts.deepFloor ?? {});
    const rewardKinds = Object.keys(counts.findableKind ?? {}).filter((key) => (counts.findableKind?.[key] ?? 0) > 0).length;
    const traitFloors = counts.traitMetric?.traitFloors ?? 0;
    const deadTraitFloors = counts.traitMetric?.deadTraitFloors ?? 0;
    const traitInteractionLines = counts.traitMetric?.traitInteractionLines ?? 0;
    const traitDenominator = Math.max(1, traitFloors);
    return {
        deadTraitFloors,
        fairnessIssueCodes,
        fairnessIssueFloors: counts.fairnessIssue?.floorWithIssue ?? 0,
        fairnessIssueTypes,
        findableTotal,
        playableCheckedFloors: counts.playableMetric?.checkedFloors ?? 0,
        coreReplayCheckedFloors: counts.coreReplayMetric?.checkedFloors ?? 0,
        playableFailureDetails,
        playableIssueFloors: counts.playableIssue?.floorWithIssue ?? 0,
        playableIssueReasons,
        mechanicsUnderPlayed,
        mechanicTopUps: Object.keys(counts.mechanicTopUp ?? {}).length,
        deepFloorsChecked: deepKeys.length,
        deepFloorFailures: deepKeys.filter((key) => key.endsWith('|FAIL')).sort((a, b) => a.localeCompare(b)),
        rewardKinds,
        traitBoardPowerInteractionFloorShare:
            (counts.traitMetric?.traitBoardPowerInteractionFloors ?? 0) / traitDenominator,
        traitMatchRouteFloorShare: (counts.traitMetric?.traitMatchRouteFloors ?? 0) / traitDenominator,
        routeKinds,
        traitFloorShare: traitFloors / floors,
        traitInteractionLines,
        traitRewardFloorShare: (counts.traitMetric?.traitRewardFloors ?? 0) / traitDenominator,
        traitSwapSetupFloorShare: (counts.traitMetric?.traitSwapSetupFloors ?? 0) / traitDenominator
    };
};

export const evaluateEndlessSimulationHealth = (
    metrics: EndlessSimulationHealthMetrics,
    floors: number,
    expectedRewardKinds = getFindableSpawnWeightRows().length
): EndlessSimulationHealthReport => {
    const safeFloors = Math.max(1, Math.floor(floors));
    const issues = [
        metrics.routeKinds < 8 ? `Expected at least 8 floor archetypes, saw ${metrics.routeKinds}.` : null,
        metrics.fairnessIssueFloors > 0 || metrics.fairnessIssueTypes > 0
            ? `Expected generated boards to pass fairness inspection, saw ${metrics.fairnessIssueFloors} floor(s) with ${metrics.fairnessIssueTypes} issue type(s): ${metrics.fairnessIssueCodes.join(', ') || 'unknown'}.`
            : null,
        metrics.playableCheckedFloors <= 0
            ? 'Expected executable playable solver sampling to inspect at least one floor.'
            : null,
        metrics.playableIssueFloors > 0
            ? `Expected playable solver sample to clear every checked floor, saw ${metrics.playableIssueFloors} issue floor(s): ${metrics.playableIssueReasons.join(', ') || 'unknown'}. Details: ${metrics.playableFailureDetails.slice(0, 5).join('; ') || 'none'}.`
            : null,
        metrics.mechanicsUnderPlayed.length > 0
            ? `Expected every mechanic played at least ${MIN_PLAYS_PER_MECHANIC} times across seeds, short: ${metrics.mechanicsUnderPlayed.join(', ')}.`
            : null,
        metrics.deepFloorFailures.length > 0
            ? `Expected every cherry-picked deep floor to pass, failed: ${metrics.deepFloorFailures.join('; ')}.`
            : null,
        metrics.rewardKinds < expectedRewardKinds
            ? `Expected all ${expectedRewardKinds} findable reward kinds, saw ${metrics.rewardKinds}.`
            : null,
        metrics.findableTotal < Math.floor(safeFloors * 0.5)
            ? `Expected at least one findable reward per two floors, saw ${metrics.findableTotal} across ${safeFloors} floors.`
            : null,
        metrics.traitFloorShare < 0.8
            ? `Expected trait floors on at least 80.0% of floors, saw ${(metrics.traitFloorShare * 100).toFixed(1)}%.`
            : null,
        metrics.traitMatchRouteFloorShare < 0.95
            ? `Expected match-triggerable trait routes on at least 95.0% of trait floors, saw ${(metrics.traitMatchRouteFloorShare * 100).toFixed(1)}%.`
            : null,
        metrics.traitRewardFloorShare < 0.8
            ? `Expected reward-producing trait interactions on at least 80.0% of trait floors, saw ${(metrics.traitRewardFloorShare * 100).toFixed(1)}%.`
            : null,
        metrics.traitBoardPowerInteractionFloorShare < 0.7
            ? `Expected board-power trait interactions on at least 70.0% of trait floors, saw ${(metrics.traitBoardPowerInteractionFloorShare * 100).toFixed(1)}%.`
            : null,
        metrics.traitSwapSetupFloorShare < 0.1
            ? `Expected one-swap trait setup opportunities on at least 10.0% of trait floors, saw ${(metrics.traitSwapSetupFloorShare * 100).toFixed(1)}%.`
            : null,
        metrics.deadTraitFloors > 0 ? `Expected 0 dead trait floors, saw ${metrics.deadTraitFloors}.` : null,
        metrics.traitInteractionLines < safeFloors
            ? `Expected at least ${safeFloors} trait interaction preview lines, saw ${metrics.traitInteractionLines}.`
            : null
    ].filter((issue): issue is string => issue != null);

    return { ok: issues.length === 0, issues, metrics };
};

export const analyzeEndlessSimulationHealth = (
    input: EndlessSimulationCsvInput,
    measured?: readonly EndlessMeasuredItem[]
): EndlessSimulationHealthReport => {
    const metrics = readEndlessSimulationMetrics(input, measured);
    const floors = Math.max(1, Math.floor(input.floors));
    return evaluateEndlessSimulationHealth(metrics, floors);
};

const formatEndlessSimulationSummary = (
    input: EndlessSimulationCsvInput,
    metrics: EndlessSimulationHealthMetrics
): string => {
    const floors = Math.max(1, Math.floor(input.floors));
    const pct = (value: number) => `${((value / floors) * 100).toFixed(1)}%`;

    return [
        '# Endless Simulation Gate Summary',
        '',
        `- Floors sampled: ${floors}`,
        `- Seed: ${Math.floor(input.runSeed)}`,
        `- Rules version: ${input.rulesVersion ?? GAME_RULES_VERSION}`,
        `- Route gates: ${metrics.routeKinds} floor archetypes.`,
        `- Fairness gates: ${metrics.fairnessIssueFloors} issue floors across ${metrics.fairnessIssueTypes} issue types (${metrics.fairnessIssueCodes.join(', ') || 'none'}).`,
        `- Playable gates: ${metrics.playableCheckedFloors} sampled floors, ${metrics.playableIssueFloors} issue floors (${metrics.playableIssueReasons.join(', ') || 'none'}).`,
        `- Mechanic coverage: every mechanic played at least ${MIN_PLAYS_PER_MECHANIC} times, ${metrics.mechanicTopUps} topped up from later seeds${metrics.mechanicsUnderPlayed.length ? `; short: ${metrics.mechanicsUnderPlayed.join(', ')}` : ''}.`,
        `- Deep floors: ${metrics.deepFloorsChecked} cherry-picked, ${metrics.deepFloorFailures.length} failed${metrics.deepFloorFailures.length ? ` (${metrics.deepFloorFailures.join('; ')})` : ''}.`,
        `- Reward gates: ${metrics.findableTotal} findable rewards across ${metrics.rewardKinds} active reward kinds.`,
        `- Trait gates: ${Math.round(metrics.traitFloorShare * floors)} trait floors (${pct(metrics.traitFloorShare * floors)}), ${metrics.traitInteractionLines} interaction lines, ${metrics.deadTraitFloors} dead trait floors.`,
        `- Trait mechanic gates: ${(metrics.traitMatchRouteFloorShare * 100).toFixed(1)}% match-route floors, ${(metrics.traitRewardFloorShare * 100).toFixed(1)}% reward floors, ${(metrics.traitBoardPowerInteractionFloorShare * 100).toFixed(1)}% board-power floors, ${(metrics.traitSwapSetupFloorShare * 100).toFixed(1)}% one-swap setup floors.`,
        ''
    ].join('\n');
};

export const buildEndlessSimulationSummary = (input: EndlessSimulationCsvInput, measured?: readonly EndlessMeasuredItem[]): string =>
    formatEndlessSimulationSummary(input, readEndlessSimulationMetrics(input, measured));

const readDeepFloors = (argv: readonly string[]): number[] => {
    const raw = argv.find((arg) => arg.startsWith('--deep-floors='))?.slice('--deep-floors='.length);
    if (raw === undefined) return [...DEEP_SAMPLE_FLOORS];
    return raw
        .split(',')
        .map((value) => Math.floor(Number(value)))
        .filter((value) => Number.isFinite(value) && value > 0);
};

export const parseEndlessSimulationCliOptions = (argv: readonly string[]): EndlessSimulationCliOptions => {
    const outPrefix = '--out=';
    const out = argv.find((arg) => arg.startsWith(outPrefix))?.slice(outPrefix.length);

    return {
        floors: Math.max(1, readFlooredNumericCliArg(argv, 'floors', 10_000)),
        runSeed: readPositiveFlooredNumericCliArg(argv, 'seed', 42_001),
        summaryMode: argv.includes('--summary'),
        checkMode: argv.includes('--check'),
        deepFloors: readDeepFloors(argv),
        ...(out ? { out } : {})
    };
};

/*
 * `--shard=i/n` measures every n-th item (floors, then deep floors) and prints them; `--merge` takes
 * every shard's items in order and reports exactly as a whole run does: the fold, the coverage top-ups
 * and the check all run in the merge (`gate-shard.ts`, `gate-shards.mjs`).
 */
const runCli = async (argv: readonly string[]): Promise<void> => {
    const { floors, runSeed, summaryMode, checkMode, deepFloors, out } = parseEndlessSimulationCliOptions(argv);
    const input = { floors, runSeed, deepFloors };
    const measured = await measureSharded(
        readShardMode(argv),
        endlessSimulationItemCount(input),
        (index) => measureEndlessSimulationItem(input, index),
        endlessSimulationDealOrder(input)
    );
    if (measured === null) {
        return;
    }
    const health = checkMode ? analyzeEndlessSimulationHealth(input, measured) : null;
    const output = health
        ? formatEndlessSimulationSummary(input, health.metrics)
        : summaryMode
          ? buildEndlessSimulationSummary(input, measured)
          : buildEndlessSimulationCsv(input, measured);
    process.stdout.write(output);
    if (health) {
        if (health.ok) {
            process.stdout.write('Endless simulation health check passed\n');
        } else {
            process.stderr.write(`Endless simulation health check failed:\n${health.issues.map((issue) => `- ${issue}`).join('\n')}\n`);
            process.exitCode = 1;
        }
    }

    if (out) {
        writeFileSync(out, output, 'utf8');
    }
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    void runCli(process.argv.slice(2));
}
