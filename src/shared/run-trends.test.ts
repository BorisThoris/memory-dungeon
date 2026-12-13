import { describe, expect, it } from 'vitest';
import type { RunHistoryRecord } from './contracts';
import { createNewRun } from './run-creation-rules';
import { buildRunHistoryRecord, normalizeRunHistoryRecord } from './run-history-log';
import {
    compareRecentRuns,
    getRunTrends,
    isPracticeHistoryRecord,
    runMatchRate,
    RUN_TRENDS_METRICS,
    type RunTrendMetric
} from './run-trends';

/** Newest first, the way the save keeps it: index 0 is the run that ended last. */
const run = (index: number, over: Partial<RunHistoryRecord> = {}): RunHistoryRecord => ({
    endedAtIso: new Date(Date.UTC(2026, 10, 30 - index)).toISOString(),
    highestLevel: 10 + index,
    mode: 'Classic Dungeon',
    shareKey: `md1:classic:125:${1000 + index}`,
    totalScore: 1000 * (index + 1),
    matchesFound: 30,
    mismatches: 10,
    bestChain: 4,
    ...over
});

const history = (count: number, over: (index: number) => Partial<RunHistoryRecord> = () => ({})): RunHistoryRecord[] =>
    Array.from({ length: count }, (_, index) => run(index, over(index)));

const series = (records: readonly RunHistoryRecord[], metric: RunTrendMetric) =>
    getRunTrends(records).series.find((entry) => entry.metric === metric)!;

describe('getRunTrends', () => {
    it('reads the history oldest first, one point per run', () => {
        const floors = series(history(3), 'floor');
        // The newest run (index 0) reached 10, the oldest (index 2) 12.
        expect(floors.points).toEqual([12, 11, 10]);
        expect(floors.latest).toBe(10);
        expect(floors.best).toBe(12);
        expect(floors.average).toBe(11);
        expect(getRunTrends(history(3)).series.map((entry) => entry.metric)).toEqual([...RUN_TRENDS_METRICS]);
    });

    it('has nothing to say about an empty history', () => {
        const trends = getRunTrends([]);
        expect(trends.runs).toBe(0);
        for (const entry of trends.series) {
            expect(entry.points).toEqual([]);
            expect(entry.latest).toBeNull();
            expect(entry.average).toBeNull();
            expect(entry.best).toBeNull();
            expect(entry.comparison).toBeNull();
        }
    });

    it('leaves practice out by its share key, in any language the mode was saved in', () => {
        const records = history(4, (index) =>
            index === 1 ? { mode: 'Práctica', shareKey: 'md1:practice:125:77' } : {}
        );
        const trends = getRunTrends(records);
        expect(trends.runs).toBe(3);
        expect(trends.practiceExcluded).toBe(1);
        expect(series(records, 'floor').points).toEqual([13, 12, 10]);
        expect(isPracticeHistoryRecord(records[1]!)).toBe(true);
        expect(isPracticeHistoryRecord(run(0, { shareKey: null }))).toBe(false);
        expect(isPracticeHistoryRecord(run(0, { shareKey: 'md1:wild:125:5' }))).toBe(false);
    });

    it('keeps a metric an older row never recorded unknown, never zero', () => {
        const legacy = { matchesFound: undefined, mismatches: undefined, bestChain: undefined };
        const records = history(3, (index) => (index === 2 ? legacy : {}));
        const rate = series(records, 'matchRate');
        expect(rate.points).toEqual([null, 0.75, 0.75]);
        expect(rate.known).toBe(2);
        expect(rate.average).toBe(0.75);
        expect(series(records, 'bestChain').points).toEqual([null, 4, 4]);
        // A new row with no chain is a chain of zero: the record drops a zero chain.
        expect(series(history(1, () => ({ bestChain: undefined })), 'bestChain').points).toEqual([0]);
        const allLegacy = series(history(2, () => legacy), 'matchRate');
        expect(allLegacy.known).toBe(0);
        expect(allLegacy.latest).toBeNull();
    });

    it('rates a run by the share of its turns that matched', () => {
        expect(runMatchRate(run(0, { matchesFound: 6, mismatches: 2 }))).toBe(0.75);
        expect(runMatchRate(run(0, { matchesFound: 0, mismatches: 0 }))).toBeNull();
        expect(runMatchRate(run(0, { matchesFound: undefined }))).toBeNull();
    });
});

describe('compareRecentRuns', () => {
    const ramp = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

    it.each([
        [0, null],
        [1, null],
        [3, null],
        [4, 2],
        [9, 4],
        [10, 5],
        [11, 5],
        [19, 9],
        [20, 10],
        [25, 10]
    ])('with %i runs compares windows of %s', (count, size) => {
        const comparison = compareRecentRuns(ramp(count));
        expect(comparison?.size ?? null).toBe(size);
    });

    it('averages the newest runs against the ones just before them', () => {
        // 1..20: the last ten average 15.5, the ten before 5.5.
        expect(compareRecentRuns(ramp(20))).toEqual({ size: 10, recentAverage: 15.5, earlierAverage: 5.5 });
        // 1..7: halves of three, the oldest run left out: 6 against 3.
        expect(compareRecentRuns(ramp(7))).toEqual({ size: 3, recentAverage: 6, earlierAverage: 3 });
    });

    it('compares over the runs that recorded the metric', () => {
        const legacy = { matchesFound: undefined, mismatches: undefined };
        const records = history(8, (index) => (index >= 4 ? legacy : {}));
        expect(series(records, 'floor').comparison?.size).toBe(4);
        expect(series(records, 'matchRate').comparison?.size).toBe(2);
    });
});

describe('the run record carries the turn counts the match rate reads', () => {
    it('writes them from the run and reads them back, dropping junk', () => {
        const base = createNewRun(0, { runSeed: 17 });
        const record = buildRunHistoryRecord({ ...base, stats: { ...base.stats, matchesFound: 9, mismatches: 3 } }, '2026-12-13T00:00:00.000Z');
        expect(record.matchesFound).toBe(9);
        expect(record.mismatches).toBe(3);
        expect(normalizeRunHistoryRecord(record)).toMatchObject({ matchesFound: 9, mismatches: 3 });
        const junk = normalizeRunHistoryRecord({ ...record, matchesFound: 'nine', mismatches: Number.NaN });
        expect(junk?.matchesFound).toBeUndefined();
        expect(junk?.mismatches).toBeUndefined();
        expect(runMatchRate(record)).toBe(0.75);
    });
});
