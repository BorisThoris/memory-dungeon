import { describe, expect, it } from 'vitest';
import {
    createEmptyReplayRecord,
    normalizeReplayRecord,
    recordReplayRunEnd,
    recordReplayRunStart,
    REPLAY_RECORD_HISTORY_LIMIT,
    summarizeReplayRecord
} from './replay-record';
import { normalizeSaveData, createDefaultSaveData } from './save-data';

const S = 'session-a';

describe('replay record', () => {
    it('reads anything unreadable as an empty record', () => {
        expect(normalizeReplayRecord(undefined)).toEqual(createEmptyReplayRecord());
        expect(normalizeReplayRecord('nope')).toEqual(createEmptyReplayRecord());
        expect(summarizeReplayRecord(null)).toMatchObject({ runsEnded: 0, replays: 0, medianSecondsToNextRun: null, awaitingReplay: false });
    });

    it('marks the newest end once, with the gap, the results screen and the session', () => {
        const ended = recordReplayRunEnd(undefined, { nowMs: 1_000_000, sessionId: S });
        expect(summarizeReplayRecord(ended)).toMatchObject({ runsEnded: 1, replays: 0, awaitingReplay: true });

        const replayed = recordReplayRunStart(ended, { nowMs: 1_030_400, sessionId: S, fromResults: true });
        expect(replayed.recent[0]?.replay).toEqual({ afterSeconds: 30, fromResults: true, sameSession: true });
        expect(summarizeReplayRecord(replayed)).toMatchObject({
            runsEnded: 1,
            replays: 1,
            replaysSameSession: 1,
            replaysWithinTenMinutes: 1,
            replaysFromResults: 1,
            medianSecondsToNextRun: 30,
            awaitingReplay: false
        });

        // A second start (a restart mid-run, a run picked up again) follows no new end.
        const again = recordReplayRunStart(replayed, { nowMs: 1_100_000, sessionId: S, fromResults: false });
        expect(again).toEqual(replayed);
    });

    it('tells a later session and a long gap apart, and never counts a negative gap', () => {
        const ended = recordReplayRunEnd(undefined, { nowMs: 0, sessionId: S });
        const nextDay = recordReplayRunStart(ended, { nowMs: 86_400_000, sessionId: 'session-b', fromResults: false });
        expect(summarizeReplayRecord(nextDay)).toMatchObject({ replays: 1, replaysSameSession: 0, replaysWithinTenMinutes: 0, replaysFromResults: 0 });

        const skewed = recordReplayRunStart(recordReplayRunEnd(undefined, { nowMs: 50_000, sessionId: S }), {
            nowMs: 10_000,
            sessionId: S,
            fromResults: true
        });
        expect(skewed.recent[0]?.replay?.afterSeconds).toBe(0);
    });

    it('does nothing for a start with no end before it', () => {
        expect(recordReplayRunStart(undefined, { nowMs: 5, sessionId: S, fromResults: true })).toEqual(createEmptyReplayRecord());
    });

    it('keeps the last fifty ends and keeps counting past them', () => {
        let record = createEmptyReplayRecord();
        for (let i = 0; i < REPLAY_RECORD_HISTORY_LIMIT + 10; i += 1) {
            record = recordReplayRunEnd(record, { nowMs: i * 100_000, sessionId: S });
            record = recordReplayRunStart(record, { nowMs: i * 100_000 + (i + 1) * 1000, sessionId: S, fromResults: true });
        }
        expect(record.recent).toHaveLength(REPLAY_RECORD_HISTORY_LIMIT);
        const summary = summarizeReplayRecord(record);
        expect(summary.runsEnded).toBe(60);
        expect(summary.replays).toBe(60);
        // The median is over the kept history: gaps 11..60 seconds, median of an even count rounded.
        expect(summary.medianSecondsToNextRun).toBe(36);
    });

    it('drops a damaged entry and lifts a damaged total to what the history shows', () => {
        const record = normalizeReplayRecord({
            runsEnded: 'many',
            replays: -3,
            recent: [
                { endedAtMs: 10, sessionId: S, replay: { afterSeconds: 5, fromResults: true, sameSession: true } },
                { endedAtMs: 'yesterday' },
                { endedAtMs: 20, sessionId: S, replay: null }
            ]
        });
        expect(record.recent).toHaveLength(2);
        expect(record).toMatchObject({ runsEnded: 2, replays: 1, replaysFromResults: 1, replaysSameSession: 1, replaysWithinTenMinutes: 1 });
    });

    it('survives the save round trip, and an older save without it stays without it', () => {
        const ended = recordReplayRunEnd(undefined, { nowMs: 1_000, sessionId: S });
        const base = createDefaultSaveData();
        const save = normalizeSaveData(
            JSON.parse(JSON.stringify({ ...base, playerStats: { ...base.playerStats, replayRecord: ended } }))
        );
        expect(save.playerStats?.replayRecord).toEqual(ended);
        expect(normalizeSaveData(JSON.parse(JSON.stringify(base))).playerStats?.replayRecord).toBeUndefined();
    });
});
