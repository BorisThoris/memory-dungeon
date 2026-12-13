import type { RunHistoryRecord } from './contracts';
import { parseRunShareKey } from './run-share-key';

/**
 * Your runs over time: the Profile's trend tab, read off the saved run history (`run-history-log.ts`).
 *
 * Derived, never stored, the way `mode-records.ts` is: a trend is a fact about the runs already
 * kept. It describes the player's runs and nothing else (SR-E4: no claim about memory or skill).
 *
 * Which runs count is the record's own rule. Test-pace and shared-table runs never reach the
 * history (`runResolutionController.ts`, `unrecorded`). Practice does reach it, so it is left out
 * here by its share key's variant: the key is written for every recorded practice run, in any
 * language, where the mode label is translated at the moment it was saved.
 *
 * A row from before a metric was recorded has that metric unknown, never zero: the match rate needs
 * `matchesFound` and `mismatches` (2026-12-13), and a missing best chain is zero only on a row new
 * enough to have them (older rows dropped a zero chain and a missing one alike).
 */

export const RUN_TRENDS_METRICS = ['floor', 'score', 'matchRate', 'bestChain'] as const;

export type RunTrendMetric = (typeof RUN_TRENDS_METRICS)[number];

/** The most runs on each side of the recent-against-earlier comparison. */
export const RUN_TRENDS_WINDOW = 10;

/** Fewer known values than this on a side and the comparison is not drawn. */
export const RUN_TRENDS_MIN_WINDOW = 2;

export interface RunTrendComparison {
    /** How many runs each side averages: the recent side is the newest `size`, the earlier side the `size` before. */
    readonly size: number;
    readonly recentAverage: number;
    readonly earlierAverage: number;
}

export interface RunTrendSeries {
    readonly metric: RunTrendMetric;
    /** One point per counted run, oldest first; null where this run did not record the metric. */
    readonly points: readonly (number | null)[];
    /** How many runs recorded it. */
    readonly known: number;
    readonly latest: number | null;
    readonly average: number | null;
    readonly best: number | null;
    readonly comparison: RunTrendComparison | null;
}

export interface RunTrends {
    /** Runs the trends read, after practice is left out. */
    readonly runs: number;
    /** Practice runs in the history that were left out, so the panel can say so. */
    readonly practiceExcluded: number;
    readonly series: readonly RunTrendSeries[];
}

export const isPracticeHistoryRecord = (record: RunHistoryRecord): boolean =>
    record.shareKey !== null && parseRunShareKey(record.shareKey)?.variant === 'practice';

const hasTurnCounts = (record: RunHistoryRecord): boolean =>
    record.matchesFound !== undefined && record.mismatches !== undefined;

/** The share of a run's turns that matched, 0 to 1; null when the row has no counts or no turns. */
export const runMatchRate = (record: RunHistoryRecord): number | null => {
    if (!hasTurnCounts(record)) {
        return null;
    }
    const turns = (record.matchesFound ?? 0) + (record.mismatches ?? 0);
    return turns > 0 ? (record.matchesFound ?? 0) / turns : null;
};

const valueOf = (record: RunHistoryRecord, metric: RunTrendMetric): number | null => {
    switch (metric) {
        case 'floor':
            return record.highestLevel;
        case 'score':
            return record.totalScore;
        case 'matchRate':
            return runMatchRate(record);
        case 'bestChain':
            return record.bestChain ?? (hasTurnCounts(record) ? 0 : null);
    }
};

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * The newest runs against the ones before them, over the runs that recorded the metric. With twenty
 * known that is the last ten against the ten before; with fewer it is halves (seven against the
 * seven before), so a short history still compares like with like. Under two a side, nothing.
 */
export const compareRecentRuns = (knownOldestFirst: readonly number[]): RunTrendComparison | null => {
    const size = Math.min(RUN_TRENDS_WINDOW, Math.floor(knownOldestFirst.length / 2));
    if (size < RUN_TRENDS_MIN_WINDOW) {
        return null;
    }
    const end = knownOldestFirst.length;
    return {
        size,
        recentAverage: mean(knownOldestFirst.slice(end - size)),
        earlierAverage: mean(knownOldestFirst.slice(end - 2 * size, end - size))
    };
};

const buildSeries = (oldestFirst: readonly RunHistoryRecord[], metric: RunTrendMetric): RunTrendSeries => {
    const points = oldestFirst.map((record) => valueOf(record, metric));
    const known = points.filter((value): value is number => value !== null);
    return {
        metric,
        points,
        known: known.length,
        latest: known.length > 0 ? (known[known.length - 1] ?? null) : null,
        average: known.length > 0 ? mean(known) : null,
        best: known.length > 0 ? Math.max(...known) : null,
        comparison: compareRecentRuns(known)
    };
};

/** The history as stored is newest first; the trends read it oldest first, practice left out. */
export const getRunTrends = (history: readonly RunHistoryRecord[]): RunTrends => {
    const counted = history.filter((record) => !isPracticeHistoryRecord(record));
    const oldestFirst = [...counted].reverse();
    return {
        runs: counted.length,
        practiceExcluded: history.length - counted.length,
        series: RUN_TRENDS_METRICS.map((metric) => buildSeries(oldestFirst, metric))
    };
};
