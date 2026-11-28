/**
 * Voluntary replay, kept on the device (research rule R13, `docs/product/PLAYER_RESEARCH_2026-11-27.md`):
 * "measure success by voluntary replay, then depth". The game sends nothing anywhere, so the
 * headline number of a playtest - did the player start another run? - is read from the save.
 *
 * Every counted run end is written down; the next run started (Play again, Rematch, or a new run
 * from the menu) marks that end as replayed, with how long it took and whether the player went
 * straight from the results screen. Only the newest end can be replayed and only once, so a
 * restart in the middle of a run, or a run put down and picked up again, counts nothing.
 *
 * Pure: the caller hands in the clock and the session (one id per boot of the game).
 */
import type { ReplayEndEntryPersisted, ReplayRecordPersisted } from './contracts';

/** Run ends kept in the history; the totals keep counting past it. */
export const REPLAY_RECORD_HISTORY_LIMIT = 50;
/** "Came back soon": the window the within-ten-minutes total counts. */
export const REPLAY_QUICK_WINDOW_SECONDS = 600;
/** Longest gap kept as a number, about a year: anything longer is a clock that jumped. */
const MAX_GAP_SECONDS = 366 * 24 * 60 * 60;

export const createEmptyReplayRecord = (): ReplayRecordPersisted => ({
    runsEnded: 0,
    replays: 0,
    replaysSameSession: 0,
    replaysWithinTenMinutes: 0,
    replaysFromResults: 0,
    recent: []
});

const count = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

const normalizeEntry = (input: unknown): ReplayEndEntryPersisted | null => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const entry = input as Record<string, unknown>;
    const endedAtMs = entry.endedAtMs;
    if (typeof endedAtMs !== 'number' || !Number.isFinite(endedAtMs) || endedAtMs < 0) return null;
    const sessionId = typeof entry.sessionId === 'string' ? entry.sessionId.slice(0, 64) : '';
    const replay = entry.replay;
    if (replay === null || replay === undefined) return { endedAtMs, sessionId, replay: null };
    if (typeof replay !== 'object' || Array.isArray(replay)) return null;
    const fields = replay as Record<string, unknown>;
    return {
        endedAtMs,
        sessionId,
        replay: {
            afterSeconds: Math.min(count(fields.afterSeconds), MAX_GAP_SECONDS),
            fromResults: fields.fromResults === true,
            sameSession: fields.sameSession === true
        }
    };
};

/**
 * A stored record read back whole: a damaged entry is dropped, a damaged total reads as zero, and
 * the totals never read below what the history they summarise holds.
 */
export const normalizeReplayRecord = (input: unknown): ReplayRecordPersisted => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return createEmptyReplayRecord();
    const source = input as Record<string, unknown>;
    const recent = (Array.isArray(source.recent) ? source.recent : [])
        .map(normalizeEntry)
        .filter((entry): entry is ReplayEndEntryPersisted => entry !== null)
        .slice(-REPLAY_RECORD_HISTORY_LIMIT);
    const replayed = recent.filter((entry) => entry.replay !== null);
    const replays = Math.max(count(source.replays), replayed.length);
    return {
        runsEnded: Math.max(count(source.runsEnded), recent.length, replays),
        replays,
        replaysSameSession: Math.max(count(source.replaysSameSession), replayed.filter((e) => e.replay?.sameSession).length),
        replaysWithinTenMinutes: Math.max(
            count(source.replaysWithinTenMinutes),
            replayed.filter((e) => (e.replay?.afterSeconds ?? Infinity) <= REPLAY_QUICK_WINDOW_SECONDS).length
        ),
        replaysFromResults: Math.max(count(source.replaysFromResults), replayed.filter((e) => e.replay?.fromResults).length),
        recent
    };
};

/** A counted run ended: one more end, waiting to see whether another run follows it. */
export const recordReplayRunEnd = (
    input: unknown,
    { nowMs, sessionId }: { nowMs: number; sessionId: string }
): ReplayRecordPersisted => {
    const record = normalizeReplayRecord(input);
    const entry: ReplayEndEntryPersisted = { endedAtMs: Math.max(0, nowMs), sessionId, replay: null };
    return {
        ...record,
        runsEnded: record.runsEnded + 1,
        recent: [...record.recent, entry].slice(-REPLAY_RECORD_HISTORY_LIMIT)
    };
};

/**
 * A run started. When the newest end has not been followed yet, it is now: the gap, whether the
 * player came straight from the results screen, and whether it is the same boot of the game.
 * Returns the record unchanged (the same object) when there is nothing to mark.
 */
export const recordReplayRunStart = (
    input: unknown,
    { nowMs, sessionId, fromResults }: { nowMs: number; sessionId: string; fromResults: boolean }
): ReplayRecordPersisted => {
    const record = normalizeReplayRecord(input);
    const last = record.recent[record.recent.length - 1];
    if (!last || last.replay !== null) return record;
    const afterSeconds = Math.min(Math.max(0, Math.round((nowMs - last.endedAtMs) / 1000)), MAX_GAP_SECONDS);
    const sameSession = last.sessionId !== '' && last.sessionId === sessionId;
    return {
        ...record,
        replays: record.replays + 1,
        replaysSameSession: record.replaysSameSession + (sameSession ? 1 : 0),
        replaysWithinTenMinutes: record.replaysWithinTenMinutes + (afterSeconds <= REPLAY_QUICK_WINDOW_SECONDS ? 1 : 0),
        replaysFromResults: record.replaysFromResults + (fromResults ? 1 : 0),
        recent: [...record.recent.slice(0, -1), { ...last, replay: { afterSeconds, fromResults, sameSession } }]
    };
};

export interface ReplayRecordSummary {
    runsEnded: number;
    replays: number;
    replaysSameSession: number;
    replaysWithinTenMinutes: number;
    replaysFromResults: number;
    /** Median gap from a run's end to the next run, over the kept history; null before any replay. */
    medianSecondsToNextRun: number | null;
    /** True while the newest end has not been followed by another run. */
    awaitingReplay: boolean;
}

/** The numbers a playtest reads: totals over every counted end, the median over the kept history. */
export const summarizeReplayRecord = (input: unknown): ReplayRecordSummary => {
    const record = normalizeReplayRecord(input);
    const gaps = record.recent
        .map((entry) => entry.replay?.afterSeconds)
        .filter((gap): gap is number => gap !== undefined)
        .sort((a, b) => a - b);
    const mid = Math.floor(gaps.length / 2);
    const median = gaps.length === 0 ? null : gaps.length % 2 === 1 ? gaps[mid]! : Math.round((gaps[mid - 1]! + gaps[mid]!) / 2);
    const last = record.recent[record.recent.length - 1];
    return {
        runsEnded: record.runsEnded,
        replays: record.replays,
        replaysSameSession: record.replaysSameSession,
        replaysWithinTenMinutes: record.replaysWithinTenMinutes,
        replaysFromResults: record.replaysFromResults,
        medianSecondsToNextRun: median,
        awaitingReplay: last !== undefined && last.replay === null
    };
};
